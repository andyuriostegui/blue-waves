import { type Channel, db, idFor, writeKey } from './bw-server'

// Referencias comprobadas en diciembre de 2026. No ofrecer una reserva ni un horario.
// En producción con credencial se respeta la respuesta de la RPC, incluso sin tarifa.
const fleet = [
  [
    'hercules',
    'Hércules',
    /hercules/,
    12,
    12,
    { 4: 10000, 6: 12000, 8: 14000 },
  ],
  ['mavie', 'Mavie 45ft', /mavie/, 15, 15, { 4: 10000, 6: 12000 }],
  [
    'belleza',
    'Belleza 65ft',
    /belleza|fairline/,
    20,
    25,
    { 6: 38000, 8: 48000 },
  ],
  ['vive', 'Vive 80ft', /\bvive\b/, 15, 20, { 6: 60000, 7: 70000, 8: 80000 }],
  [
    'vv',
    'V&V Azimut 95ft',
    /azimut|v\s*&\s*v|\bvv\b/,
    14,
    14,
    { 6: 96000, 7: 112000, 8: 128000 },
  ],
  [
    'principe',
    'Príncipe Kantenah',
    /principe|kantenah|pershing/,
    9,
    13,
    { 4: 24000, 5: 30000, 6: 36000, 8: 48000 },
  ],
  ['seafari', 'Seafari 50ft', /seafari/, 15, 15, {}],
] as const
type Vessel = (typeof fleet)[number]
type Context = {
  yacht?: string
  guests?: number
  hours?: number
  budget?: number
  language?: 'es' | 'en'
}
const format = (p: number) =>
  '$' + p.toLocaleString('en-US', { maximumFractionDigits: 2 })
const folded = (m: string) =>
  m.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
export function parse(m: string, context: unknown, locale?: string) {
  const prev: Context = context && typeof context === 'object' ? context : {}
  const value = folded(m)
  const english =
    /\b(people|guests|hours|quote|price|how much|hello|hi|yachts for|can i|please|adults|booking|available|availability)\b/.test(
      value,
    )
  const spanish =
    /\b(personas|precio|cotizar|cuanto|horas|hola|somos|quiero|asesor|adultos)\b/.test(
      value,
    )
  const language: 'es' | 'en' = english
    ? 'en'
    : spanish
      ? 'es'
      : (prev.language ?? locale) === 'en'
        ? 'en'
        : 'es'
  const clean = (n: unknown) =>
    typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 999
      ? n
      : undefined
  const bare = value.trim().match(/^\d{1,3}$/)?.[0]
  const guestToken =
    value.match(
      /\b(\d+)\s*(?:personas?|pax|pasajeros?|guests?|people|adults?|adultos?|amigos?)\b/,
    )?.[1] ??
    value.match(
      /\b(?:somos|para|party of|group of|for)\s+(\d+)\b(?!\s*(?:horas?|hours?|h\b|hrs?|am|pm|de\b|:|\/))/,
    )?.[1] ??
    (!clean(prev.guests) ? bare : undefined)
  const duration =
    value.match(/\b(\d+)\s*(?:horas?|hours?|h|hrs?)\b/)?.[1] ??
    (clean(prev.guests) && !prev.hours ? bare : undefined)
  const chosen = fleet.find((f) => f[2].test(value))?.[0]
  const yacht =
    chosen ??
    (/\b(todos|otras|opciones|options|all|alternativas)\b/.test(value)
      ? undefined
      : fleet.find((f) => f[0] === prev.yacht)?.[0])
  const budget = value.match(
    /(?:presupuesto(?: de)?|budget(?: of)?|hasta|under|maximo)\s*\$?\s*([\d,]+)\s*(mil|k)?/,
  )
  const cap = budget
    ? Number(budget[1].replaceAll(',', '')) * (budget[2] ? 1000 : 1)
    : prev.budget
  const result: Context = {
    language,
    yacht,
    guests: guestToken === undefined ? clean(prev.guests) : clean(+guestToken),
    hours: duration === undefined ? clean(prev.hours) : clean(+duration),
    budget:
      typeof cap === 'number' &&
      cap > 0 &&
      cap <= 99999999 &&
      !/sin presupuesto|no budget/.test(value)
        ? cap
        : undefined,
  }
  return result
}
export function requestNotes(ctx: unknown) {
  const q = parse('', ctx)
  return [
    fleet.find((f) => f[0] === q.yacht)?.[1],
    q.guests && q.guests + ' pax',
    q.hours && q.hours + ' h',
    q.budget && 'Presupuesto ' + format(q.budget) + ' MXN',
  ]
    .filter(Boolean)
    .join(' · ')
}

async function price(v: Vessel, p: number, h: number) {
  const [code, title, , included, max, byHour] = v
  if (p > max) return null
  let rent = (byHour as Record<number, number>)[h]
  let dock = code === 'principe' ? 1500 : p * 150
  let extras =
    1500 *
    Math.max(0, code === 'principe' ? Number(p > included) : p - included)
  let total = rent + dock + extras
  if (writeKey()) {
    const rows = await db('rpc/bw_cotizar_zeilor_30', {
      p_yate: code,
      p_pasajeros: p,
      p_horas: h,
    })
    if (!Array.isArray(rows) || rows.length !== 1) return null
    const r = rows[0]
    if (
      r?.estado !== 'cotizable' ||
      r.codigo !== code ||
      r.horas !== h ||
      r.pasajeros !== p
    )
      return null
    const amounts = [r.renta_mxn, r.muelle_mxn, r.extras_mxn, r.total_mxn]
    if (
      !amounts.every(
        (x) =>
          /^\d+(\.\d{1,2})?$/.test(String(x)) &&
          Number.isSafeInteger(Math.round(100 * Number(x))),
      )
    )
      return null
    ;[rent, dock, extras, total] = amounts.map(Number)
  } else if (!rent || Date.now() > Date.parse('2027-01-31T23:59:59-05:00'))
    return null
  if (
    !rent ||
    total <= 0 ||
    Math.round((rent + dock + extras) * 100) !== Math.round(total * 100)
  )
    return null
  return {
    code,
    title,
    rent,
    dock,
    extras,
    total,
    approval: p > included && code !== 'principe',
  }
}

async function workflow(
  message: string,
  id: string,
  source: Channel,
  language: string,
) {
  const {
    BW_CHAT_URL: url,
    BW_CHAT_USER: user,
    BW_CHAT_PASSWORD: pass,
  } = process.env
  // The legacy webhook points at an older fleet. Enable only the verified flow.
  if (
    !url ||
    !user ||
    !pass ||
    process.env.BW_CHAT_V4 !== '1' ||
    !/^https:\/\/cowycode\.app\.n8n\.cloud\/webhook\/[a-z0-9_-]+$/i.test(url)
  )
    return
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization:
          'Basic ' + Buffer.from(user + ':' + pass).toString('base64'),
      },
      body: JSON.stringify({
        action: 'sendMessage',
        sessionId: idFor(source + ':' + id, pass),
        chatInput: message,
        metadata: { source, language },
      }),
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(source === 'web' ? 110000 : 45000),
    })
    if (!res.ok) return
    const body = await res.json(),
      result = Array.isArray(body) ? body[0] : body
    if (
      typeof result?.output === 'string' &&
      result.output.trim() &&
      result.output.length < 4000 &&
      !/https?:|<script|<!doctype|<html/i.test(result.output)
    )
      return result.output.replaceAll('**', '')
  } catch {
    /* El asesor puede confirmar el horario. */
  }
}

export async function respond(
  message: string,
  id: string,
  source: Channel,
  prev: unknown,
  locale?: string,
) {
  const input = folded(message)
  const context = parse(message, prev, locale)
  const { guests: p, hours: h, yacht, language, budget } = context
  const say = (es: string, en: string) => (language === 'en' ? en : es)
  const out = (output: string) => ({ output, context })
  const follow =
    source === 'web'
      ? say(
          'Toca «Pedir seguimiento» para que un asesor te contacte.',
          'Choose “Request follow-up” to speak to an advisor.',
        )
      : say(
          'Para autorizar que Blue Waves te contacte, escribe CONTACTO, tu teléfono con código de país y tu nombre. Ejemplo: CONTACTO +52XXXXXXXXXX Ana.',
          'To allow Blue Waves to contact you, send CONTACT followed by your international phone number and name. Example: CONTACT +1XXXXXXXXXX Alex.',
        )
  if (
    /\b(asesor|contacto|contact|agent|advisor|reservar|book|pagar|humano|llamame|llamen)\b/.test(
      input,
    ) ||
    /\d{7}/.test(input)
  )
    return out(follow)
  if (/\b(hola|hello|hi|buenas)\b/.test(input) && !p && !h && !yacht)
    return out(
      say(
        '¡Hola! ¿Para cuántas personas buscas un yate en Cancún?',
        'Hi! How many guests are joining you in Cancún?',
      ),
    )
  if (/\b(ruta|isla mujeres|route|itinerary)\b/.test(input) && !p && !h)
    return out(
      say(
        'Salimos de Cancún hacia Isla Mujeres. Podemos incluir la bahía, Punta Norte y una parada de snorkel según las condiciones del mar. ¿Cuántos van a bordo?',
        'Depart from Cancún for Isla Mujeres. The bay, Punta Norte and a snorkeling stop are options depending on sea conditions. How many guests are joining?',
      ),
    )
  if (
    /\b(ninos|menores|children|kids)\b/.test(input) &&
    /\d+.*\d+/.test(input)
  ) {
    delete context.guests
    return out(
      say(
        '¿Cuántas personas son en total, incluyendo menores?',
        'How many guests in total, including children?',
      ),
    )
  }
  const answer = await workflow(message, id, source, language || 'es')
  if (answer) return out(answer)
  if (
    /\b(disponible|disponibles|disponibilidad|available|availability|horario|schedule|libre|fecha)\b/.test(
      input,
    ) &&
    !/\b(precio|cotizar|price|quote|cuanto|cost|sin fecha)\b/.test(input)
  ) {
    return out(
      say(
        'Un asesor puede consultar el calendario y confirmar la fecha y hora de salida.',
        'An advisor can check the calendar and confirm your preferred date and departure time.',
      ) +
        ' ' +
        follow,
    )
  }
  if (!p)
    return out(
      say(
        '¿Cuántas personas van a bordo?',
        'How many people will be on board?',
      ),
    )
  if (!h)
    return out(
      say(
        '¿Cuántas horas quieren navegar? Pueden ser 4, 6 u 8 horas, según el yate.',
        'How many hours would you like? Options include 4, 6 or 8 hours depending on the yacht.',
      ),
    )
  const options = fleet.filter((f) => !yacht || f[0] === yacht)
  const settled = await Promise.allSettled(options.map((v) => price(v, p, h)))
  const quotes = settled
    .flatMap((r) => (r.status === 'fulfilled' && r.value ? [r.value] : []))
    .sort((a, b) => a.total - b.total)
  const valid = quotes.filter((x) => !budget || x.total <= budget)
  if (!valid.length) {
    const msg = options.every((v) => p > v[4])
      ? say('El grupo supera el cupo.', 'The group exceeds capacity.')
      : quotes.length
        ? say(
            'Las opciones cotizadas superan el presupuesto.',
            'The quoted options exceed your budget.',
          )
        : say(
            'Hace falta confirmar la tarifa de esta salida.',
            'This quote needs to be checked.',
          )
    return out(msg + ' ' + follow)
  }
  const detail = valid
    .slice(0, 3)
    .map(
      (v) =>
        v.title +
        ' · ' +
        format(v.total) +
        ' MXN\n' +
        say('Renta ', 'Charter ') +
        format(v.rent) +
        say(' + muelle ', ' + dock fee ') +
        format(v.dock) +
        (v.extras ? ' + extras ' + format(v.extras) : '') +
        (v.approval
          ? say(
              '\nCupo adicional sujeto a confirmación.',
              '\nExtra guests require approval.',
            )
          : ''),
    )
    .join('\n\n')
  const status = say(
    'Tarifas orientativas. Horario pendiente de confirmación.',
    'Estimated prices. Availability needs confirmation.',
  )
  return out(
    p +
      say(' personas · ', ' guests · ') +
      h +
      say(' h', ' h') +
      '\n\n' +
      detail +
      '\n\n' +
      status +
      ' ' +
      follow,
  )
}
