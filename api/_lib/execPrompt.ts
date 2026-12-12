/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * "Are you an exec?" prompt state. Lives in _lib/ so it is not a separate Vercel
 * function; api/notifications.ts dispatches action 'exec-prompt' here.
 *
 * Identity comes ONLY from the signed session token, so a member can only read
 * or change their own answer. Needs migration 162.
 */
import { verifyMember } from './auth.js'
import { verifyMemberToken } from './jwt.js'

function bearer(req: any): string {
  const h = String(req.headers?.authorization || req.headers?.Authorization || '')
  return h.toLowerCase().startsWith('bearer ') ? h.slice(7).trim() : ''
}

export async function handleExecPrompt(supabase: any, req: any, res: any) {
  const fail = (status: number, error: string) => res.status(status).json({ ok: false, error })
  const secret = process.env.SUPABASE_JWT_SECRET
  if (!secret) return fail(500, 'Server configuration error')
  const claims = verifyMemberToken(bearer(req), secret)
  if (!claims?.sub) return fail(401, 'Session expired. Please sign in again.')
  const auth = await verifyMember(supabase, claims.sub)
  if (!auth.valid || !auth.data) return fail(auth.status || 401, auth.error || 'Unauthorized')

  const op = req.body?.op
  if (op === 'get') {
    const { data, error } = await supabase
      .from('organization_members')
      .select('exec_prompt_dismissed_at')
      .eq('id', auth.data.id)
      .maybeSingle()
    if (error) return fail(500, 'Could not load')
    return res.status(200).json({ ok: true, dismissed: !!data?.exec_prompt_dismissed_at })
  }
  if (op === 'dismiss') {
    const { error } = await supabase
      .from('organization_members')
      .update({ exec_prompt_dismissed_at: new Date().toISOString() })
      .eq('id', auth.data.id)
    if (error) return fail(500, 'Could not save')
    return res.status(200).json({ ok: true, dismissed: true })
  }
  return fail(400, 'Unknown operation')
}
