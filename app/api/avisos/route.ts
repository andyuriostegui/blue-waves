import { dispatch } from '@/lib/bw-meta'
import { equal, writeKey } from '@/lib/bw-server'

export const runtime = 'nodejs'
export const maxDuration = 200
export async function POST(request: Request) {
  const secret = process.env.BW_DISPATCH_SECRET
  if (
    !secret ||
    secret.length < 32 ||
    !equal('Bearer ' + secret, request.headers.get('authorization') || '')
  )
    return new Response(null, { status: 403 })
  if (!writeKey()) return new Response(null, { status: 503 })
  try {
    await dispatch('entrada')
    await dispatch('aviso')
    return new Response(null, { status: 204 })
  } catch {
    return new Response(null, { status: 503 })
  }
}
