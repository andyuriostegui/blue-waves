import { contactData, db, equal, idFor, saveLead, writeKey } from './bw-server'
import { parse, requestNotes, respond } from './bw-concierge'
import { SITE_WHATSAPP_NUMBER } from './site'

type Social = 'whatsapp' | 'instagram'
type Item = Record<string, unknown>
function record(obj: unknown): Item {
  return obj && typeof obj === 'object' ? (obj as Item) : {}
}
function list(v: unknown): Item[] {
  return Array.isArray(v) ? v.map(record) : []
}
const ready = (source: Social) =>
  source === 'whatsapp'
    ? !!process.env.WA_TOKEN &&
      /^\d+$/.test(process.env.WA_PHONE_NUMBER_ID || '')
    : !!process.env.IG_TOKEN && /^\d+$/.test(process.env.IG_USER_ID || '')
export function signed(body: Buffer, signature: string) {
  const secret = process.env.META_APP_SECRET
  return !!secret && equal('sha256=' + idFor(body, secret), signature)
}
const windowMs = 23 * 3600000
function inWindow(time: number) {
  return (
    Number.isFinite(time) &&
    time > Date.now() - windowMs &&
    time <= Date.now() + 60000
  )
}
export function extractEvents(raw: unknown) {
  const data = record(raw)
  const key = process.env.META_APP_SECRET || ''
  if (!key) throw new Error('Meta')
  const result: {
    id: string
    thread: string
    source: Social
    payload: { from: string; time: number; text: string; account: string }
  }[] = []
  function add(
    source: Social,
    account: unknown,
    from: unknown,
    mid: unknown,
    time: number,
    text: unknown,
  ) {
    if (
      !ready(source) ||
      typeof from !== 'string' ||
      !/^\d{5,32}$/.test(from) ||
      typeof mid !== 'string' ||
      !mid ||
      mid.length > 512 ||
      typeof text !== 'string' ||
      !text.trim() ||
      !inWindow(time) ||
      typeof account !== 'string' ||
      account === from
    )
      return
    const prefix = source + ':' + account + ':'
    result.push({
      id: idFor(prefix + mid, key),
      thread: idFor(prefix + from, key),
      source,
      payload: { account, from, time, text: text.trim().slice(0, 1000) },
    })
  }
  for (const entry of list(data.entry)) {
    if (data.object === 'whatsapp_business_account') {
      for (const change of list(entry.changes)) {
        const val = record(change.value)
        const phone = record(val.metadata).phone_number_id
        if (
          change.field !== 'messages' ||
          phone !== process.env.WA_PHONE_NUMBER_ID
        )
          continue
        for (const m of list(val.messages)) {
          if (m.type === 'text')
            add(
              'whatsapp',
              phone,
              m.from,
              m.id,
              Number(m.timestamp) * 1000,
              record(m.text).body,
            )
        }
      }
    }
    if (data.object === 'instagram' && entry.id === process.env.IG_USER_ID) {
      for (const event of list(entry.messaging)) {
        const m = record(event.message)
        if (
          m.is_echo ||
          m.is_deleted ||
          record(event.recipient).id !== entry.id
        )
          continue
        add(
          'instagram',
          entry.id,
          record(event.sender).id,
          m.mid,
          Number(event.timestamp),
          m.text,
        )
      }
    }
  }
  return result
}

function normalized(num: string) {
  return num.replace(/\D/g, '').replace(/^521(\d{10})$/, '52$1')
}
function destination() {
  const target = process.env.WA_ALERT_RECIPIENT || SITE_WHATSAPP_NUMBER
  return /^\d{8,15}$/.test(target) &&
    normalized(target) === normalized(SITE_WHATSAPP_NUMBER)
    ? target
    : ''
}
function alertsReady() {
  const sender = process.env.WA_SENDER || ''
  return (
    ready('whatsapp') &&
    process.env.WA_OPT_IN === 'yes' &&
    !!destination() &&
    /^\+?\d{8,15}$/.test(sender) &&
    normalized(sender) !== normalized(destination()) &&
    /^[a-z0-9_]{1,100}$/.test(process.env.WA_TEMPLATE || '')
  )
}
function template(channel: string, created: string) {
  const source =
    (
      { web: 'Web', instagram: 'Instagram', whatsapp: 'WhatsApp' } as Record<
        string,
        string
      >
    )[channel] || 'CRM'
  const time = new Intl.DateTimeFormat('es-MX', {
    timeZone: 'America/Cancun',
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(new Date(created))
  return {
    messaging_product: 'whatsapp',
    to: destination(),
    type: 'template',
    template: {
      name: process.env.WA_TEMPLATE,
      language: { code: process.env.WA_LANGUAGE || 'es_MX' },
      components: [
        {
          type: 'body',
          parameters: [source, time].map((text) => ({ type: 'text', text })),
        },
      ],
    },
  }
}
async function send(source: Social, body: unknown) {
  const ig = source === 'instagram'
  const base = ig
    ? 'https://graph.instagram.com/'
    : 'https://graph.facebook.com/'
  const id = ig ? process.env.IG_USER_ID : process.env.WA_PHONE_NUMBER_ID
  const token = ig ? process.env.IG_TOKEN : process.env.WA_TOKEN
  const version = process.env.META_GRAPH_VERSION ?? 'v25.0'
  if (!ready(source) || !/^v[0-9]{2}\.0$/.test(version)) return false
  const res = await fetch(base + version + '/' + id + '/messages', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + token,
      'Content-Type': 'application/json',
    },
    redirect: 'error',
    body: JSON.stringify(body),
    cache: 'no-store',
    signal: AbortSignal.timeout(10000),
  })
  if (!res.ok) return false
  const json = await res.json()
  return !!(ig ? json.message_id : json.messages?.[0]?.id)
}
type Job = {
  id: number
  key: string
  channel: Social
  created: string
  context: unknown
  payload: { from: string; time: number; text: string; account: string }
}
async function reply(job: Job) {
  const { text, from } = job.payload
  const consent = text.match(/^(CONTACTO|CONTACT)\s+(\+\d{8,15})\s+(.+)$/i)
  const contact = consent && contactData(consent[3], consent[2])
  const thread = idFor(job.channel + ':' + from, process.env.META_APP_SECRET!)
  if (
    contact &&
    consent &&
    (job.channel !== 'whatsapp' ||
      normalized(contact.phone) === normalized(from))
  ) {
    const context = parse(
      '',
      job.context,
      consent[1].toUpperCase() === 'CONTACT' ? 'en' : 'es',
    )
    const hash = job.key.slice(5)
    const key = [
      hash.slice(0, 8),
      hash.slice(8, 12),
      '4' + hash.slice(13, 16),
      '8' + hash.slice(17, 20),
      hash.slice(20, 32),
    ].join('-')
    const ok = await saveLead(
      contact,
      key,
      job.channel,
      context.language || 'es',
      requestNotes(context),
    )
    const output =
      context.language === 'en'
        ? ok
          ? 'Request received. A team member can follow up. No booking was made.'
          : 'We could not confirm your request. Please contact an advisor.'
        : ok
          ? 'Recibimos tu solicitud de seguimiento. No se hizo ninguna reserva.'
          : 'No pudimos confirmar el registro. Escríbenos para recibir ayuda de un asesor.'
    return { output, context }
  }
  return respond(text, thread, job.channel, job.context)
}
export async function dispatch(kind: 'entrada' | 'aviso') {
  if (
    !writeKey() ||
    (kind === 'aviso' ? !alertsReady() : !process.env.META_APP_SECRET)
  )
    return
  const start = Date.now()
  for (let i = 0; i < 5 && Date.now() - start < 30000; i++) {
    const job: Job | null = await db('rpc/bw_take', { p_kind: kind })
    if (!job) break
    const finish = (state: string, context?: unknown) =>
      db('rpc/bw_finish', {
        p_id: job.id,
        p_state: state,
        p_context: context ?? null,
      })
    let sending = false
    try {
      let body: unknown, context: unknown
      const channel = kind === 'aviso' ? 'whatsapp' : job.channel
      if (kind === 'aviso') {
        body = template(job.channel, job.created)
      } else {
        if (
          !ready(channel) ||
          job.payload.account !==
            (channel === 'instagram'
              ? process.env.IG_USER_ID
              : process.env.WA_PHONE_NUMBER_ID)
        ) {
          await finish('review')
          continue
        }
        if (!inWindow(job.payload.time)) {
          await finish('expired')
          continue
        }
        const result = await reply(job)
        context = result.context
        const text = result.output.slice(0, 950)
        body =
          channel === 'whatsapp'
            ? {
                messaging_product: 'whatsapp',
                to: job.payload.from,
                type: 'text',
                text: { body: text },
              }
            : { recipient: { id: job.payload.from }, message: { text } }
        if (!inWindow(job.payload.time)) {
          await finish('expired')
          continue
        }
      }
      // Record the transition before contacting Meta. An ambiguous send must be reviewed manually.
      if (!(await finish('sending'))) continue
      sending = true
      const accepted = await send(channel, body)
      await finish(
        accepted ? 'accepted' : 'review',
        accepted ? context : undefined,
      )
    } catch {
      await finish(sending ? 'review' : 'pending').catch(() => {})
    }
  }
}
