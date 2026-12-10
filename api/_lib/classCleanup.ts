/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Empty-class clean-up (migration 159).
 *  - runClassCleanup(): called by the daily cron. Sends warning e-mails, then runs the
 *    purge. The SQL decides what is safe; with deletion disabled it only reports.
 *  - handleClassCleanup(): founder-facing status + one-time extension. Identity comes
 *    from the signed session token only.
 */
import { sendEmail, emailLayout, isEmailConfigured } from './email.js'
import { verifyMember } from './auth.js'
import { verifyMemberToken } from './jwt.js'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string))

export async function runClassCleanup(supabase: any) {
  const out: Record<string, unknown> = {}
  try {
    const { data: warnings } = await supabase.rpc('cleanup_send_warnings')
    let emailed = 0
    if (Array.isArray(warnings) && isEmailConfigured()) {
      const base = process.env.APP_URL || 'https://payvexo.ng'
      for (const w of warnings) {
        if (!w.email) continue
        const days = Number(w.days_left)
        const html = emailLayout({
          preheader: `Nobody has joined ${w.group_name} yet.`,
          bodyContent: `<p style="font-size:15px;line-height:1.6">Hi ${esc(w.name || 'there')},</p>
            <p style="font-size:15px;line-height:1.6">Nobody has joined <strong>${esc(w.group_name)}</strong> yet. To keep the platform tidy, empty classes are removed automatically. Yours will be removed in <strong>${days} day${days === 1 ? '' : 's'}</strong> unless someone joins.</p>
            <p style="font-size:15px;line-height:1.6">Share your class link in your class group, or open your dashboard to extend the time once.</p>
            <p style="margin:24px 0"><a href="${base}/${esc(w.org_slug)}/overview" style="background:#FF6803;color:#fff;padding:12px 22px;border-radius:10px;text-decoration:none;font-weight:700">Open my class</a></p>`,
        })
        if (await sendEmail(String(w.email), days <= 2 ? 'Your Payvexo class will be removed soon' : 'Nobody has joined your class yet', html)) emailed++
      }
    }
    out.warned = Array.isArray(warnings) ? warnings.length : 0
    out.emailed = emailed
    const { data: summary, error } = await supabase.rpc('run_class_cleanup', { p_force_dry: false })
    if (error) out.error = 'cleanup failed'
    else out.summary = summary
  } catch (err: any) {
    out.error = err?.message || 'cleanup failed'
  }
  return out
}

function bearer(req: any): string {
  const h = String(req.headers?.authorization || req.headers?.Authorization || '')
  return h.toLowerCase().startsWith('bearer ') ? h.slice(7).trim() : ''
}

export async function handleClassCleanup(supabase: any, req: any, res: any) {
  const fail = (status: number, error: string) => res.status(status).json({ ok: false, error })
  const secret = process.env.SUPABASE_JWT_SECRET
  if (!secret) return fail(500, 'Server configuration error')
  const claims = verifyMemberToken(bearer(req), secret)
  if (!claims?.sub) return fail(401, 'Session expired. Please sign in again.')
  const auth = await verifyMember(supabase, claims.sub)
  if (!auth.valid || !auth.data) return fail(auth.status || 401, auth.error || 'Unauthorized')

  const b = req.body || {}
  if (typeof b.groupId !== 'string' || !UUID.test(b.groupId)) return fail(400, 'Missing class')
  const fn = b.op === 'extend' ? 'extend_class_cleanup' : 'class_cleanup_status'
  const { data, error } = await supabase.rpc(fn, { p_caller_id: auth.data.id, p_group_id: b.groupId })
  if (error) return fail(500, 'Could not check the class')
  if (!data?.ok) return fail(403, data?.error || 'Not allowed')
  return res.status(200).json(data)
}
