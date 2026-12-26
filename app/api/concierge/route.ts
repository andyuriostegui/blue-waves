import { webInput } from '@/lib/bw-server'
import { respond } from '@/lib/bw-concierge'

export const runtime = 'nodejs'
export const maxDuration = 140
export async function POST(req: Request) {
  const b = await webInput(req, 'chat')
  if (typeof b === 'number') return new Response(null, { status: b })
  if (
    typeof b.message !== 'string' ||
    !b.message.trim() ||
    b.message.length > 1000
  )
    return new Response(null, { status: 400 })
  try {
    const answer = await respond(
      b.message.trim(),
      b.sessionId,
      'web',
      b.context,
      b.locale,
    )
    return Response.json(answer, { headers: { 'Cache-Control': 'no-store' } })
  } catch {
    return new Response(null, { status: 503 })
  }
}
