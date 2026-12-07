/**
 * Minimal Cloudflare R2 helper (S3-compatible, AWS Signature V4, query-string presigning).
 *
 * No dependency on purpose: package.json / package-lock.json stay untouched.
 * R2 never gets a public URL. Every upload, view and download goes through a
 * short-lived link signed here, after the results RPCs have checked the member.
 *
 * Env: R2_ACCOUNT_ID, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY
 */

import crypto from 'crypto'

export interface PresignInput {
  method: 'GET' | 'PUT' | 'HEAD' | 'DELETE'
  host: string
  path: string                         // already starts with "/"
  accessKeyId: string
  secretAccessKey: string
  region?: string                      // R2 uses "auto"
  service?: string                     // "s3"
  expiresSeconds: number
  now?: Date
  /** Headers the caller MUST send exactly as signed (besides host). Lower-case names. */
  signedHeaders?: Record<string, string>
  /** Extra query params that are signed (e.g. response-content-disposition). */
  extraQuery?: Record<string, string>
}

const rfc3986 = (s: string) =>
  encodeURIComponent(s).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase())

const sha256hex = (s: string) => crypto.createHash('sha256').update(s, 'utf8').digest('hex')
const hmac = (key: Buffer | string, data: string) => crypto.createHmac('sha256', key).update(data, 'utf8').digest()

export function presign(i: PresignInput): string {
  const region = i.region ?? 'auto'
  const service = i.service ?? 's3'
  const now = i.now ?? new Date()
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '')   // 20130524T000000Z
  const date = amzDate.slice(0, 8)
  const scope = `${date}/${region}/${service}/aws4_request`

  const headers: Record<string, string> = { host: i.host }
  for (const [k, v] of Object.entries(i.signedHeaders ?? {})) headers[k.toLowerCase()] = String(v).trim()
  const names = Object.keys(headers).sort()
  const signedHeaderList = names.join(';')

  const query: Record<string, string> = {
    ...(i.extraQuery ?? {}),
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': `${i.accessKeyId}/${scope}`,
    'X-Amz-Date': amzDate,
    'X-Amz-Expires': String(i.expiresSeconds),
    'X-Amz-SignedHeaders': signedHeaderList,
  }
  const canonicalQuery = Object.keys(query)
    .sort()
    .map((k) => `${rfc3986(k)}=${rfc3986(query[k])}`)
    .join('&')

  const canonicalHeaders = names.map((n) => `${n}:${headers[n]}\n`).join('')
  const canonicalRequest = [
    i.method,
    i.path,
    canonicalQuery,
    canonicalHeaders,
    signedHeaderList,
    'UNSIGNED-PAYLOAD',
  ].join('\n')

  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256hex(canonicalRequest)].join('\n')
  const kDate = hmac('AWS4' + i.secretAccessKey, date)
  const kRegion = hmac(kDate, region)
  const kService = hmac(kRegion, service)
  const kSigning = hmac(kService, 'aws4_request')
  const signature = crypto.createHmac('sha256', kSigning).update(stringToSign, 'utf8').digest('hex')

  return `https://${i.host}${i.path}?${canonicalQuery}&X-Amz-Signature=${signature}`
}

// ── R2-specific wrappers ─────────────────────────────────────

function cfg() {
  const accountId = process.env.R2_ACCOUNT_ID
  const bucket = process.env.R2_BUCKET
  const accessKeyId = process.env.R2_ACCESS_KEY_ID
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY
  if (!accountId || !bucket || !accessKeyId || !secretAccessKey) {
    throw new Error('R2 is not configured (R2_ACCOUNT_ID, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY)')
  }
  return { accountId, bucket, accessKeyId, secretAccessKey, host: `${accountId}.r2.cloudflarestorage.com` }
}

/** Object keys are server-made (results/<uuid>/<uuid>/<uuid>.pdf) but we still refuse anything odd. */
const SAFE_KEY = /^results\/[0-9a-f-]{36}\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.pdf$/i
export function assertSafeKey(key: string): void {
  if (!SAFE_KEY.test(key)) throw new Error('Unsafe object key')
}

const objectPath = (bucket: string, key: string) =>
  `/${bucket}/${key.split('/').map(rfc3986).join('/')}`

export function presignPut(key: string, sizeBytes: number, expiresSeconds = 600): { url: string; headers: Record<string, string> } {
  assertSafeKey(key)
  const c = cfg()
  const headers = { 'content-type': 'application/pdf', 'content-length': String(sizeBytes) }
  const url = presign({
    method: 'PUT', host: c.host, path: objectPath(c.bucket, key),
    accessKeyId: c.accessKeyId, secretAccessKey: c.secretAccessKey,
    expiresSeconds, signedHeaders: headers,
  })
  return { url, headers: { 'Content-Type': 'application/pdf' } }   // browser sets Content-Length itself
}

export function presignGet(key: string, opts: { filename?: string; attachment?: boolean; expiresSeconds?: number } = {}): string {
  assertSafeKey(key)
  const c = cfg()
  const safeName = (opts.filename || 'results').replace(/[^A-Za-z0-9._ -]/g, '_').slice(0, 80)
  const disposition = `${opts.attachment ? 'attachment' : 'inline'}; filename="${safeName}.pdf"`
  return presign({
    method: 'GET', host: c.host, path: objectPath(c.bucket, key),
    accessKeyId: c.accessKeyId, secretAccessKey: c.secretAccessKey,
    expiresSeconds: opts.expiresSeconds ?? 300,
    extraQuery: { 'response-content-disposition': disposition, 'response-content-type': 'application/pdf' },
  })
}

/** Server-side check after the browser uploaded: real size from R2 + the file starts with "%PDF-". */
export async function inspectObject(key: string): Promise<{ exists: boolean; sizeBytes?: number; isPdf?: boolean }> {
  assertSafeKey(key)
  const c = cfg()
  const url = presign({
    method: 'GET', host: c.host, path: objectPath(c.bucket, key),
    accessKeyId: c.accessKeyId, secretAccessKey: c.secretAccessKey, expiresSeconds: 60,
  })
  const r = await fetch(url, { headers: { Range: 'bytes=0-4' } })
  if (r.status === 404) return { exists: false }
  if (r.status !== 206 && r.status !== 200) throw new Error(`R2 check failed (${r.status})`)
  const head = Buffer.from(await r.arrayBuffer()).subarray(0, 5).toString('latin1')
  const total = r.status === 206
    ? Number((r.headers.get('content-range') || '').split('/')[1])
    : Number(r.headers.get('content-length'))
  return { exists: true, sizeBytes: Number.isFinite(total) ? total : undefined, isPdf: head === '%PDF-' }
}

export async function deleteObject(key: string): Promise<boolean> {
  assertSafeKey(key)
  const c = cfg()
  const url = presign({
    method: 'DELETE', host: c.host, path: objectPath(c.bucket, key),
    accessKeyId: c.accessKeyId, secretAccessKey: c.secretAccessKey, expiresSeconds: 60,
  })
  const r = await fetch(url, { method: 'DELETE' })
  return r.ok || r.status === 404          // already gone counts as deleted
}
