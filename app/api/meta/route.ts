import { after } from 'next/server'
import { dispatch, extractEvents, signed } from '@/lib/bw-meta'
import { db, equal, writeKey } from '@/lib/bw-server'

export const runtime = 'nodejs'
export const maxDuration = 200
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams
  const token = process.env.META_VERIFY_TOKEN
  const challenge = q.get('hub.challenge') || ''
  if (
    !token ||
    token.length < 24 ||
    !equal(token, q.get('hub.verify_token') || '') ||
    q.get('hub.mode') !== 'subscribe' ||
    !/^\d{1,64}$/.test(challenge)
  )
    return new Response(null, { status: 403 })
  return new Response(challenge, {
    headers: { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' },
  })
}
export async function POST(request: Request) {
  if (!process.env.META_APP_SECRET || !writeKey())
    return new Response(null, { status: 503 })
  if (Number(request.headers.get('content-length')) > 524288)
    return new Response(null, { status: 413 })
  const raw = Buffer.from(await request.arrayBuffer())
  if (raw.length > 524288) return new Response(null, { status: 413 })
  if (!signed(raw, request.headers.get('x-hub-signature-256') || ''))
    return new Response(null, { status: 403 })
  let events
  try {
    events = extractEvents(JSON.parse(raw.toString('utf8')))
  } catch {
    return new Response(null, { status: 400 })
  }
  if (events.length) {
    try {
      await db('rpc/bw_enqueue', { p_events: events })
    } catch {
      return new Response(null, { status: 503 })
    }
    after(async () => {
      await dispatch('entrada')
      await dispatch('aviso')
    })
  }
  return new Response('OK')
}
