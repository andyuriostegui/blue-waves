import { after } from 'next/server'
import { contactData, saveLead, webInput } from '@/lib/bw-server'
import { requestNotes } from '@/lib/bw-concierge'
import { dispatch } from '@/lib/bw-meta'

export const runtime = 'nodejs'
export const maxDuration = 120
export async function POST(req: Request) {
  const b = await webInput(req, 'lead')
  if (typeof b === 'number') return new Response(null, { status: b })
  const contact = contactData(b.name, b.phone)
  if (!contact || b.consent !== true) return new Response(null, { status: 422 })
  try {
    const created = await saveLead(
      contact,
      b.sessionId,
      'web',
      b.locale === 'en' ? 'en' : 'es',
      requestNotes(b.context),
    )
    if (!created) return new Response(null, { status: 409 })
    after(() => dispatch('aviso'))
    return Response.json(
      { guardado: true },
      { status: 201, headers: { 'Cache-Control': 'no-store' } },
    )
  } catch {
    return new Response(null, { status: 503 })
  }
}
