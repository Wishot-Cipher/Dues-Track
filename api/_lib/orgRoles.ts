/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Role grant / revoke. Lives in _lib/ so it is not a separate Vercel function;
 * api/notifications.ts dispatches action 'org-roles' here.
 *
 * Identity comes ONLY from the signed session token. All permission rules live in
 * the set_member_role SQL function (migration 157).
 */
import { verifyMember } from './auth.js'
import { verifyMemberToken } from './jwt.js'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID.test(v)

function bearer(req: any): string {
  const h = String(req.headers?.authorization || req.headers?.Authorization || '')
  return h.toLowerCase().startsWith('bearer ') ? h.slice(7).trim() : ''
}

export async function handleOrgRoles(supabase: any, req: any, res: any) {
  const fail = (status: number, error: string) => res.status(status).json({ ok: false, error })
  const secret = process.env.SUPABASE_JWT_SECRET
  if (!secret) return fail(500, 'Server configuration error')
  const claims = verifyMemberToken(bearer(req), secret)
  if (!claims?.sub) return fail(401, 'Session expired. Please sign in again.')
  const auth = await verifyMember(supabase, claims.sub)
  if (!auth.valid || !auth.data) return fail(auth.status || 401, auth.error || 'Unauthorized')

  const b = req.body || {}
  if (!isUuid(b.targetId)) return fail(400, 'Missing member')
  if (!['admin', 'finsec', 'class_rep'].includes(b.role)) return fail(400, 'Unknown role')
  if (b.role !== 'admin' && !isUuid(b.groupId)) return fail(400, 'Missing class')

  const { data, error } = await supabase.rpc('set_member_role', {
    p_caller_id: auth.data.id,
    p_target_id: b.targetId,
    p_role: b.role,
    p_group_id: b.role === 'admin' ? null : b.groupId,
    p_grant: b.grant !== false,
  })
  if (error) return fail(500, 'Could not update the role')
  if (!data?.ok) return fail(403, data?.error || 'Not allowed')
  return res.status(200).json(data)
}
