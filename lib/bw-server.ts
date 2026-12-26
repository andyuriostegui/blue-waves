import { createHmac, timingSafeEqual } from 'node:crypto'

export type Channel = 'web' | 'whatsapp' | 'instagram' | 'messenger'
export const writeKey = () =>
  process.env.BW_SUPABASE_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY
export function equal(a: string, b: string) {
  return (
    !!a &&
    !!b &&
    Buffer.byteLength(a) === Buffer.byteLength(b) &&
    timingSafeEqual(Buffer.from(a), Buffer.from(b))
  )
}

export async function db(path: string, body?: unknown, usePublicKey = false) {
  const url =
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    'https://jzaldlodozcpdevmplco.supabase.co'
  const key = usePublicKey
    ? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    : writeKey()
  if (!key || !/^https:\/\/jzaldlodozcpdevmplco\.supabase\.co\/?$/.test(url))
    throw new Error('Config CRM')
  const response = await fetch(url.replace(/\/$/, '') + '/rest/v1/' + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      apikey: key,
      ...(key.startsWith('eyJ') ? { Authorization: 'Bearer ' + key } : {}),
      'Content-Type': 'application/json',
      ...(path === 'leads' ? { Prefer: 'return=minimal' } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
  })
  if (!response.ok) {
    if (path === 'leads' && response.status === 409)
      return { estado: 'conflicto' }
    throw new Error('Error CRM ' + response.status)
  }
  if (path === 'leads') return { estado: 'creado', guardado: true }
  if (path === 'rpc/bw_enqueue') return true
  return response.json()
}

export function idFor(value: string | Buffer, secret: string) {
  return createHmac('sha256', secret).update(value).digest('hex')
}

export function contactData(name: unknown, phone: unknown) {
  if (
    typeof name !== 'string' ||
    typeof phone !== 'string' ||
    phone.length > 32
  )
    return null
  const clean = name.trim().replace(/\s+/g, ' ')
  const digits = phone.trim().replace(/[ ().-]/g, '')
  const international = /^\d{10}$/.test(digits) ? '+52' + digits : digits
  if (
    !/^[\p{L}][\p{L}\p{M} .’'-]{1,89}$/u.test(clean) ||
    !/^\+[1-9]\d{7,14}$/.test(international)
  )
    return null
  return { full_name: clean, phone: international }
}
export async function saveLead(
  contact: NonNullable<ReturnType<typeof contactData>>,
  key: string,
  source: Channel,
  language: 'es' | 'en',
  summary: string,
) {
  const data = {
    ...contact,
    request_key: key,
    source,
    language,
    followup_consent: true,
    summary: summary.slice(0, 480),
  }
  const result = writeKey()
    ? await db('rpc/bw_guardar_lead', { p_datos: data, p_simular: false })
    : source === 'web'
      ? await db(
          'leads',
          {
            ...contact,
            request_key: key,
            source,
            language,
            followup_consent_at: new Date().toISOString(),
            status: 'nuevo',
            service_type: 'Renta de yate',
            notes: 'Seguimiento solicitado desde el chat. ' + data.summary,
          },
          true,
        )
      : null
  return result?.estado === 'creado' && result?.guardado === true
}

// Limits short bursts in a warm worker. The CRM enforces unique request keys.
const windows = new Map<string, { count: number; expires: number }>()
export async function webInput(request: Request, kind: 'chat' | 'lead') {
  const origin = request.headers.get('origin')
  const permitted = [
    'https://bluewavescancun.com.mx',
    'https://www.bluewavescancun.com.mx',
  ]
  if (process.env.NODE_ENV !== 'production')
    permitted.push('http://localhost:3000', 'http://127.0.0.1:3000')
  if (
    !origin ||
    !permitted.includes(origin) ||
    !/^application\/json(?:;|$)/i.test(
      request.headers.get('content-type') || '',
    )
  )
    return 403
  const ip = (
    request.headers.get('x-real-ip') ||
    request.headers.get('x-vercel-forwarded-for') ||
    'local'
  ).slice(0, 80)
  const now = Date.now(),
    key = kind + ip
  if (windows.size >= 4096)
    for (const [k, w] of windows) if (w.expires <= now) windows.delete(k)
  const old = windows.get(key)
  if (!old && windows.size >= 4096) return 429
  const current =
    old && old.expires > now ? old : { count: 0, expires: now + 60000 }
  windows.set(key, current)
  if (++current.count > (kind === 'lead' ? 4 : 24)) return 429
  if (Number(request.headers.get('content-length')) > 8192) return 413
  try {
    const raw = await request.text()
    if (Buffer.byteLength(raw) > 8192) return 413
    const body = JSON.parse(raw)
    if (
      typeof body?.sessionId !== 'string' ||
      !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(
        body.sessionId,
      )
    )
      return 400
    return body as {
      sessionId: string
      locale?: string
      message?: string
      context?: unknown
      name?: string
      phone?: string
      consent?: boolean
    }
  } catch {
    return 400
  }
}
