/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Results Vault server logic. Lives in _lib/ so it is NOT a separate Vercel
 * function (Hobby plan: 12 max). api/notifications.ts dispatches to handleResults().
 *
 * Identity: the member id comes ONLY from the signed session token
 * (Authorization: Bearer <token>, minted by /api/auth/login). A member id sent in
 * the request body is ignored, so nobody can act as a classmate by knowing their UUID.
 *
 * Ops (body.op):
 *   context            -> get_results_context
 *   list               -> list_result_sheets
 *   sign-upload        -> authorize_result_upload + signed PUT link
 *   register           -> checks the file in R2, then register_result_sheet
 *   sign-download      -> get_result_file_for_access + signed GET link (view | download)
 *   delete             -> delete_result_sheet (soft delete; file purged later)
 *   sign-replacement / update-sheet -> replace a sheet file or edit its metadata
 *   report / list-reports / resolve-report -> report handling for class and org admins
 *   grant-uploader / revoke-uploader / list-uploaders
 *   purge              -> cron only (Authorization: Bearer CRON_SECRET)
 */

import { verifyMember } from './auth.js'
import { verifyMemberToken } from './jwt.js'
import { presignPut, presignGet, inspectObject, deleteObject } from './r2.js'
import { randomUUID } from 'node:crypto'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID.test(v)
const MAX_BYTES = 10 * 1024 * 1024

const fail = (res: any, status: number, error: string) => res.status(status).json({ ok: false, error })

function bearer(req: any): string {
  const h = String(req.headers?.authorization || req.headers?.Authorization || '')
  return h.toLowerCase().startsWith('bearer ') ? h.slice(7).trim() : ''
}

export async function handleResults(supabase: any, req: any, res: any) {
  const op = String(req.body?.op || '')

  // ── Cron: no member, secret only ───────────────────────────
  if (op === 'purge') {
    const secret = process.env.CRON_SECRET
    if (!secret || bearer(req) !== secret) return fail(res, 401, 'Unauthorized')
    return purge(supabase, res)
  }

  // ── Everyone else: verified session token ─────────────────
  const jwtSecret = process.env.SUPABASE_JWT_SECRET
  if (!jwtSecret) return fail(res, 500, 'Server configuration error')
  const claims = verifyMemberToken(bearer(req), jwtSecret)
  if (!claims?.sub) return fail(res, 401, 'Session expired. Please sign in again.')

  const auth = await verifyMember(supabase, claims.sub)     // still active and not suspended?
  if (!auth.valid || !auth.data) return fail(res, auth.status || 401, auth.error || 'Unauthorized')
  const me = auth.data.id
  const b = req.body || {}

  try {
    switch (op) {
      case 'context': {
        if (!isUuid(b.groupId)) return fail(res, 400, 'Missing class')
        return respond(res, await supabase.rpc('get_results_context', { p_member_id: me, p_group_id: b.groupId }))
      }

      case 'list': {
        if (!isUuid(b.groupId)) return fail(res, 400, 'Missing class')
        return respond(res, await supabase.rpc('list_result_sheets', {
          p_member_id: me, p_group_id: b.groupId,
          p_level: b.level ?? null, p_semester: b.semester ?? null, p_session: b.session ?? null,
          p_limit: Math.min(Number(b.limit) || 200, 200),
          p_archived: b.archived === 'archived' || b.archived === 'all' ? b.archived : 'active',
        }))
      }

      case 'archive': {
        if (!isUuid(b.sheetId)) return fail(res, 400, 'Missing sheet')
        return respond(res, await supabase.rpc('archive_result_sheet', {
          p_member_id: me, p_sheet_id: b.sheetId, p_archive: b.archive !== false,
        }))
      }

      case 'archive-session': {
        if (!isUuid(b.groupId)) return fail(res, 400, 'Missing class')
        if (typeof b.session !== 'string' || !/^\d{4}\/\d{4}$/.test(b.session)) return fail(res, 400, 'Choose a session such as 2024/2025')
        return respond(res, await supabase.rpc('archive_result_sheets_for_session', {
          p_member_id: me, p_group_id: b.groupId, p_session: b.session, p_archive: b.archive !== false,
        }))
      }

      case 'sign-upload': {
        if (!isUuid(b.groupId)) return fail(res, 400, 'Missing class')
        const size = Number(b.sizeBytes)
        if (!Number.isInteger(size) || size < 1 || size > MAX_BYTES) return fail(res, 400, 'File size is not allowed')
        const { data, error } = await supabase.rpc('authorize_result_upload', {
          p_member_id: me, p_group_id: b.groupId, p_level: b.level, p_semester: Number(b.semester),
          p_session: b.session, p_size_bytes: size,
        })
        if (error) return fail(res, 500, 'Could not start the upload')
        if (!data?.ok) return res.status(200).json(data)
        const put = presignPut(data.object_key)
        return res.status(200).json({
          ok: true, sheetId: data.sheet_id, objectKey: data.object_key,
          uploadUrl: put.url, uploadHeaders: put.headers, expiresInSeconds: 600,
        })
      }

      case 'register': {
        if (!isUuid(b.groupId) || !isUuid(b.sheetId) || typeof b.objectKey !== 'string') {
          return fail(res, 400, 'Missing upload reference')
        }
        // Trust R2, not the browser: real size, and it must really be a PDF.
        const obj = await inspectObject(b.objectKey)
        if (!obj.exists) return fail(res, 400, 'The file did not arrive. Please try the upload again.')
        if (!obj.isPdf || !obj.sizeBytes || obj.sizeBytes > MAX_BYTES) {
          await deleteObject(b.objectKey)
          return fail(res, 400, 'That file is not a valid PDF within the size limit.')
        }
        const { data, error } = await supabase.rpc('register_result_sheet', {
          p_member_id: me, p_group_id: b.groupId, p_sheet_id: b.sheetId, p_object_key: b.objectKey,
          p_title: b.title, p_course_code: b.courseCode ?? null, p_level: b.level,
          p_semester: Number(b.semester), p_session_label: b.session, p_result_type: b.resultType ?? 'exam',
          p_size_bytes: obj.sizeBytes, p_original_size_bytes: Number(b.originalSizeBytes) || null,
          p_page_count: Number(b.pageCount) || null, p_content_hash: b.contentHash ?? null,
          p_note: b.note ?? null, p_storage_provider: 'r2',
        })
        if (error) { await deleteObject(b.objectKey); return fail(res, 500, 'Could not save the result') }
        if (!data?.ok) await deleteObject(b.objectKey)          // rejected (duplicate, rules): don't leave an orphan file
        return res.status(200).json(data)
      }

      case 'sign-download': {
        if (!isUuid(b.sheetId)) return fail(res, 400, 'Missing sheet')
        const action = b.accessAction === 'download' ? 'download' : 'view'
        const { data, error } = await supabase.rpc('get_result_file_for_access', {
          p_member_id: me, p_sheet_id: b.sheetId, p_action: action,
        })
        if (error) return fail(res, 500, 'Could not open the result')
        if (!data?.ok) return res.status(200).json(data)
        if (data.storage_provider !== 'r2') return fail(res, 500, 'Unsupported storage')
        const name = `${data.title} ${data.level} ${data.session_label}`.replace(/\//g, '-')
        const url = presignGet(data.object_key, { filename: name, attachment: action === 'download', expiresSeconds: 300 })
        return res.status(200).json({
          ok: true, url, expiresInSeconds: 300,
          title: data.title, level: data.level, semester: data.semester, session: data.session_label,
          watermark: { name: data.viewer_name, reg: data.viewer_reg },
        })
      }

      case 'delete': {
        if (!isUuid(b.sheetId)) return fail(res, 400, 'Missing sheet')
        return respond(res, await supabase.rpc('delete_result_sheet', { p_member_id: me, p_sheet_id: b.sheetId }))
      }

      case 'sign-replacement': {
        if (!isUuid(b.sheetId)) return fail(res, 400, 'Missing sheet')
        const uploadId = randomUUID()
        const { data, error } = await supabase.rpc('authorize_result_sheet_replacement', {
          p_member_id: me, p_sheet_id: b.sheetId, p_upload_id: uploadId,
        })
        if (error) return fail(res, 500, 'Could not start the replacement upload')
        if (!data?.ok) return res.status(200).json(data)
        const put = presignPut(data.object_key)
        return res.status(200).json({
          ok: true, uploadId, objectKey: data.object_key,
          uploadUrl: put.url, uploadHeaders: put.headers, expiresInSeconds: 600,
        })
      }

      case 'discard-replacement': {
        if (!isUuid(b.sheetId) || !isUuid(b.uploadId)) return fail(res, 400, 'Missing replacement upload reference')
        const { data, error } = await supabase.rpc('discard_result_sheet_replacement', {
          p_member_id: me, p_sheet_id: b.sheetId, p_upload_id: b.uploadId,
        })
        if (error) return fail(res, 500, 'Could not verify the replacement upload')
        if (!data?.ok) return res.status(200).json(data)
        if (!(await deleteObject(data.object_key))) return fail(res, 500, 'Could not clean up the temporary replacement file')
        const completed = await supabase.rpc('complete_result_sheet_replacement_discard', {
          p_member_id: me, p_sheet_id: b.sheetId, p_upload_id: b.uploadId,
        })
        if (completed.error || !completed.data?.ok) return fail(res, 500, 'Could not finish cleaning up the replacement upload')
        return res.status(200).json({ ok: true })
      }

      case 'update-sheet': {
        if (!isUuid(b.sheetId)) return fail(res, 400, 'Missing sheet')
        const uploadId = b.uploadId == null ? null : isUuid(b.uploadId) ? b.uploadId : undefined
        if (uploadId === undefined) return fail(res, 400, 'Invalid replacement upload reference')
        let objectKey: string | null = null
        let sizeBytes: number | null = null
        if (uploadId) {
          const authorization = await supabase.rpc('get_result_sheet_replacement', {
            p_member_id: me, p_sheet_id: b.sheetId, p_upload_id: uploadId,
          })
          if (authorization.error) return fail(res, 500, 'Could not verify the replacement upload')
          if (!authorization.data?.ok) return res.status(200).json(authorization.data)
          objectKey = authorization.data.object_key
          let obj
          try {
            obj = await inspectObject(objectKey)
          } catch (inspectionError) {
            await cleanupReplacement(supabase, me, b.sheetId, uploadId)
            throw inspectionError
          }
          if (!obj.exists) {
            await cleanupReplacement(supabase, me, b.sheetId, uploadId)
            return fail(res, 400, 'The replacement file did not arrive. Please try the upload again.')
          }
          if (!obj.isPdf || !obj.sizeBytes || obj.sizeBytes > MAX_BYTES) {
            await cleanupReplacement(supabase, me, b.sheetId, uploadId)
            return fail(res, 400, 'The replacement is not a valid PDF within the size limit.')
          }
          sizeBytes = obj.sizeBytes
        }

        const { data, error } = await supabase.rpc('update_result_sheet', {
          p_member_id: me,
          p_sheet_id: b.sheetId,
          p_title: b.title,
          p_course_code: b.courseCode ?? null,
          p_level: b.level,
          p_semester: Number(b.semester),
          p_session_label: b.session,
          p_result_type: b.resultType,
          p_note: b.note ?? null,
          p_upload_id: uploadId,
          p_size_bytes: sizeBytes,
          p_original_size_bytes: uploadId ? Number(b.originalSizeBytes) : null,
          p_page_count: uploadId ? Number(b.pageCount) : null,
          p_content_hash: uploadId ? b.contentHash : null,
        })
        if (error) {
          if (uploadId) await cleanupReplacement(supabase, me, b.sheetId, uploadId)
          console.error('[results/update-sheet]', error)
          return fail(res, 500, 'Could not save the result changes')
        }
        if (!data?.ok) {
          if (uploadId) await cleanupReplacement(supabase, me, b.sheetId, uploadId)
          return res.status(200).json(data)
        }
        let cleanupPending = false
        if (typeof data.old_object_key === 'string') {
          try {
            cleanupPending = !(await deleteObject(data.old_object_key))
          } catch (cleanupError) {
            console.error('[results/update-sheet] Old file cleanup failed', cleanupError)
            cleanupPending = true
          }
        }
        return res.status(200).json({ ok: true, cleanupPending })
      }

      case 'report': {
        if (!isUuid(b.sheetId)) return fail(res, 400, 'Missing sheet')
        return respond(res, await supabase.rpc('create_result_sheet_report', {
          p_member_id: me, p_sheet_id: b.sheetId, p_category: b.category,
          p_details: typeof b.details === 'string' ? b.details : '',
        }))
      }

      case 'list-reports': {
        if (!isUuid(b.groupId)) return fail(res, 400, 'Missing class')
        return respond(res, await supabase.rpc('list_result_sheet_reports', {
          p_member_id: me, p_group_id: b.groupId,
        }))
      }

      case 'resolve-report': {
        if (!isUuid(b.reportId)) return fail(res, 400, 'Missing report')
        return respond(res, await supabase.rpc('resolve_result_sheet_report', {
          p_member_id: me, p_report_id: b.reportId, p_resolution: b.resolution,
        }))
      }

      case 'grant-uploader':
      case 'revoke-uploader': {
        if (!isUuid(b.groupId) || !isUuid(b.targetMemberId)) return fail(res, 400, 'Missing details')
        const fn = op === 'grant-uploader' ? 'grant_results_uploader' : 'revoke_results_uploader'
        return respond(res, await supabase.rpc(fn, {
          p_caller_member_id: me, p_group_id: b.groupId, p_member_id: b.targetMemberId,
        }))
      }

      case 'list-uploaders': {
        if (!isUuid(b.groupId)) return fail(res, 400, 'Missing class')
        return respond(res, await supabase.rpc('list_results_uploaders', { p_caller_member_id: me, p_group_id: b.groupId }))
      }

      default:
        return fail(res, 400, `Unknown results op: ${op}`)
    }
  } catch (err) {
    console.error(`[results/${op}]`, err)
    return fail(res, 500, 'Something went wrong. Please try again.')
  }
}

function respond(res: any, r: { data: any; error: any }) {
  if (r.error) { console.error('[results rpc]', r.error); return fail(res, 500, 'Request failed') }
  return res.status(200).json(r.data)
}

/** Deletes files of sheets removed more than 7 days ago (claim_result_files_to_purge enforces the delay). */
async function purge(supabase: any, res: any) {
  const { data, error } = await supabase.rpc('claim_result_files_to_purge', { p_limit: 100 })
  if (error) return fail(res, 500, 'Could not read purge queue')
  const done: string[] = []
  for (const row of (data as any[]) || []) {
    try {
      if (row.storage_provider === 'r2' && (await deleteObject(row.object_key))) done.push(row.id)
    } catch (e) { console.error('[results/purge]', row.id, e) }
  }
  if (done.length) await supabase.rpc('mark_result_files_purged', { p_ids: done })
  const { data: expired, error: expiredError } = await supabase.rpc('claim_expired_result_replacements', { p_limit: 100 })
  if (expiredError) return fail(res, 500, 'Could not read expired replacement uploads')
  const replacementsDone: string[] = []
  for (const row of (expired as any[]) || []) {
    try {
      if (await deleteObject(row.object_key)) replacementsDone.push(row.upload_id)
    } catch (e) { console.error('[results/replacement-purge]', row.upload_id, e) }
  }
  if (replacementsDone.length) {
    const { error: markError } = await supabase.rpc('mark_result_replacements_purged', { p_upload_ids: replacementsDone })
    if (markError) console.error('[results/replacement-purge] Could not mark cleaned uploads', markError)
  }
  return res.status(200).json({ ok: true, purged: done.length, expiredReplacementsPurged: replacementsDone.length })
}

async function cleanupReplacement(supabase: any, memberId: string, sheetId: string, uploadId: string) {
  const { data, error } = await supabase.rpc('discard_result_sheet_replacement', {
    p_member_id: memberId, p_sheet_id: sheetId, p_upload_id: uploadId,
  })
  if (error) throw error
  if (!data?.ok) throw new Error(data?.error || 'Could not verify the temporary replacement file')
  if (!(await deleteObject(data.object_key))) throw new Error('Could not clean up the temporary replacement file')
  const completed = await supabase.rpc('complete_result_sheet_replacement_discard', {
    p_member_id: memberId, p_sheet_id: sheetId, p_upload_id: uploadId,
  })
  if (completed.error || !completed.data?.ok) throw new Error('Could not finish cleaning up the temporary replacement file')
}
