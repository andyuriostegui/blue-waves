import { SITE_WHATSAPP_LABEL } from './site'
import { fleetIntent, ordinal } from './bw-fleet-intent'
import { privacyReply } from './bw-privacy'
import { type Channel } from './bw-server'
import { conversation, preferences, type Preferences } from './bw-mar'
import { publicFleet, publicQuote, type Vessel } from './bw-prices'

// No ofrecer tarifas antiguas si el nombre está en la galería pero falta en el tarifario.
const pendingRates: Array<[string, string, RegExp, number?]> = [
  ['hercules', 'Hércules', /\bhercules\b/, 12],
  ['ziba', 'Ziba', /\bziba\b/],
  ['atenea', 'Atenea', /\batenea\b/],
  ['calypso', 'Calypso', /\bcalypso\b/],
  ['miami', 'Miami Mistress', /\bmiami(?: mistress)?\b/],
  ['dolce', 'Dolce Far Niente', /\bdolce(?: far niente)?\b/],
  ['necessity', 'Necessity', /\bnecessity\b/],
  ['island', 'Island Gypsy', /\bisland gypsy\b/],
  ['sanremo', 'San Remo', /\bsan ?remo\b/],
  ['azimut', 'Azimut', /\bazimut\b/],
]
const fleet: Vessel[] = [
  ...publicFleet,
  ...pendingRates.map(([code, title, pattern, max]) => ({
    code,
    title,
    pattern,
    max: max ?? 0,
    included: 0,
    feet: 0,
    dockFee: 0,
    extraFee: 0,
    currency: 'MXN' as const,
    rates: {},
  })),
]

function vesselIn(input: string) {
  // "Privacy" can also be a question about discretion aboard a different yacht.
  const privacyYacht =
    /\b(?:azimut|yate|barco|precio(?: del?)?|cotizar?)\s+privacy\b|\bprivacy\s+(?:84|para \d|price|rate|cotizacion|precio|por \d)|^privacy for \d+ (?:guests|people)\b|(?:^|the )yacht privacy (?:for|at|84)\b/.test(input)
  const explicit =
    /\b(yate|barco|boat|yacht|renta|charter|personas?|pasajeros?|guests?|pax|horas?|hours?|precio|tarifa|price|quote|cotiza\w*|ft)\b/.test(
      input,
    )
  return fleet.find(
    (f) =>
      f.pattern.test(input) &&
      (f.code !== 'privacy' || privacyYacht) &&
      (explicit ||
        !['ca', 'privacy', 'mia', 'pressure', 'bella'].includes(f.code) ||
        (f.code !== 'privacy' && input.trim() === f.code)),
  )
}
type Context = Preferences & {
  listed?: string[]
  seen?: string[]
  yacht?: string
  guests?: number
  hours?: number
  budget?: number
  language?: 'es' | 'en'
}
const codes = (values: unknown): string[] =>
  Array.isArray(values)
    ? [
        ...new Set(
          values
            .slice(0, fleet.length)
            .filter((x) => fleet.some((v) => v.code === x)),
        ),
      ]
    : []
const format = (p: number) =>
  '$' + p.toLocaleString('en-US', { maximumFractionDigits: 2 })
const folded = (m: string) =>
  m.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')

// Only apply a relative change to an established group. Keep hours, ages and
// budgets out of the calculation, even if the message contains "más" or "menos".
function groupUpdate(value: string, previous?: number) {
  const text = value
    .trim()
    .replace(/^[¿?¡! ]+|[?!. ]+$/g, '')
    .replace(/\s+/g, ' ')
    .replace(/\b(?:un|una|uno|one)\b/g, '1')
  const change = text
    .replace(/^(?:y |and )?(?:si |what if )?/, '')
    .replace(/(?: porfa| por favor| please)$/, '')
    .replace(/,? (?:y |and )?(?:por |para |for )?\d{1,3} ?(?:horas?|hours?|h|hrs?)$/, '')
  const joined = change.match(
    /^(se suman?|se agregan?|se unen?|se bajan?|se salen?|suma|quita|agrega|add|remove) (\d{1,3})(?: (?:personas?|pasajeros?|pax|guests?|people))?(?: mas)?$/,
  )
  const relative = change.match(
    /^(?:(?:somos|seremos|vamos|iremos|fueramos|we are|we have) )?(\d{1,3})(?: (?:personas?|pasajeros?|pax|guests?|people))? (mas|menos|more|fewer|less)(?: (?:personas?|pasajeros?|pax|guests?|people))?$/,
  )
  if (joined || relative) {
    if (!previous) return { guests: undefined }
    const delta = Number(joined?.[2] ?? relative?.[1])
    const subtract = /^(se bajan?|se salen?|quita|remove|menos|fewer|less)$/.test(
      joined?.[1] ?? relative?.[2] ?? '',
    )
    return { guests: previous + (subtract ? -delta : delta) }
  }

  // Sum only explicit, connected subgroups. Never add a stated total twice.
  const parts = [
    ...text.matchAll(
      /\b(?:(\d+)\s*)?(adult[oa]s?|adults?|nin[oa]s?|menores|peques?|bebes?|kids?|child(?:ren)?|bab(?:y|ies))\b/g,
    ),
  ]
  if (
    !parts.some((m) => m[1] && m[2].startsWith('adult')) ||
    !parts.some((m) => !m[2].startsWith('adult'))
  )
    return
  const complete = parts.every((m, i) => {
    if (!m[1]) return false
    if (!i) return true
    const prior = parts[i - 1]
    const between = text.slice(prior.index + prior[0].length, m.index).trim()
    return /^(?:,|,? ?(?:y|mas|con|and|plus|\+))$/.test(between)
  })
  if (!complete) return { guests: undefined }
  const sum = parts.reduce((n, m) => n + Number(m[1]), 0)
  const total = text.match(
    /\b(\d+)\s*(?:personas?|pasajeros?|pax|guests?|people|en total|in total|total)\b/,
  )
  return { guests: total && Number(total[1]) !== sum ? undefined : sum }
}

export function parse(m: string, context: unknown, locale?: string) {
  return parseTurn(m, context, locale).context
}

function parseTurn(m: string, context: unknown, locale?: string) {
  const input = folded(m)
  const reset =
    /\b(empezar de nuevo|reiniciar|otro viaje|start over|new trip)\b/.test(
      input,
    )
  const prev: Context =
    !reset && context && typeof context === 'object' ? context : {}
  const nums: Record<string, string> = {
    dos: '2',
    tres: '3',
    cuatro: '4',
    cinco: '5',
    seis: '6',
    siete: '7',
    ocho: '8',
    nueve: '9',
    diez: '10',
    once: '11',
    doce: '12',
    trece: '13',
    catorce: '14',
    dieciseis: '16',
    diecisiete: '17',
    dieciocho: '18',
    diecinueve: '19',
    veintiuno: '21',
    veintidos: '22',
    veintitres: '23',
    veinticuatro: '24',
    veinticinco: '25',
    quince: '15',
    veinte: '20',
    two: '2',
    four: '4',
    six: '6',
    eight: '8',
    twelve: '12',
    twenty: '20',
    three: '3',
    five: '5',
    seven: '7',
    nine: '9',
    ten: '10',
    eleven: '11',
    thirteen: '13',
    fourteen: '14',
    fifteen: '15',
    sixteen: '16',
    seventeen: '17',
    eighteen: '18',
    nineteen: '19',
  }
  const value = input.replace(
    new RegExp('\\b(' + Object.keys(nums).join('|') + ')\\b', 'g'),
    (n) => nums[n],
  )
  const requested = vesselIn(value)
  const english =
    /\b(discretion|discreet|privacy|confidential|just us|who else|captain|do you|does anyone|will anyone|cameras?|photos?|recorded|on board)\b/.test(
      requested?.code === 'privacy' ? input.replace(/\bprivacy\b/g, '') : input,
    ) ||
    /\b(advisor|how do i|phone number|call me|follow up|contact|someone|help me|boats|yachts|what else|another one|other options|people|guests|hours|quote|price|how much|hello|hi|yachts for|can i|can we|please|adults|booking|available|availability|private|what|where|recommend|birthday|thank you|thanks|crew|music|family|swim|drinks?|smoke|smoking|vaping|bathrooms?|restrooms?|how are you)\b/.test(
      value,
    )
  const spanish =
    /\b(disc[kr]e[sc]ion|discret[ao]s?|privacidad|fotos?|graban|capitan|tripulacion|redes)\b/.test(
      input,
    ) ||
    /\b(seguimiento|contacten|contactarme|ayuda|hablar|asesora|embarcaciones|barcos|yates|flota|personas|precio|cotizar|cuanto|horas|hola|somos|quiero|asesor|adultos|privado|privada|que|cumple|recomiendas|gracias|nadar|incluye|beber|fumar|tomar|vapear|se puede|banos?|cervezas?)\b/.test(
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
  const bare = value
    .trim()
    .match(
      /^[¿? ]*(?:y\s+)?(?:mejor |por |unas? |about |make it )?(\d{1,3})\s*(?:porfa|por favor|please)?[?!. ]*$/,
    )?.[1]
  const group = groupUpdate(value, clean(prev.guests))
  const guestToken =
    value.match(
      /\b(\d+)\s*(?:personas?|pax|pasajeros?|guests?|people|adults?|adultos?|amigos?)\b/,
    )?.[1] ??
    value.match(
      /\b(?:somos|seriamos|vamos|iremos|seremos|ahora somos|al final somos|para|party of|group of|we are|for)\s+(\d+)\b(?!\s*(?:horas?|hours?|h\b|hrs?|am|pm|de\b|:|\/))/,
    )?.[1] ??
    ((!clean(prev.guests) || Number(bare) > 8) && prev.topic !== 'kids'
      ? bare
      : undefined)
  const duration =
    value.match(/\b(\d+)\s*(?:horas?|hours?|h|hrs?)\b/)?.[1] ??
    (clean(prev.guests) && prev.topic !== 'kids' && bare && Number(bare) <= 8
      ? bare
      : undefined)
  const listed = codes(prev.listed)
  const chosen = requested?.code ?? ordinal(value, listed)
  const yacht =
    chosen ??
    (/\b(otros yates|otras|opciones|options|all yachts|alternativas|mas barato|mas economico|cheaper)\b/.test(
      value,
    )
      ? undefined
      : fleet.find((f) => f.code === prev.yacht)?.code)
  const budget = value.match(
    /(?:presupuesto(?: de)?|budget(?: of)?|hasta|under|maximo)\s*\$?\s*([\d,]+)\s*(mil|k)?\b(?!\s*(?:personas?|pasajeros?|horas?|pax|people|guests?|hours?)\b)/,
  )
  const cap = budget
    ? Number(budget[1].replaceAll(',', '')) * (budget[2] ? 1000 : 1)
    : prev.budget
  const result: Context = {
    ...preferences(input, prev),
    listed,
    seen: codes(prev.seen),
    focus: chosen ?? fleet.find((f) => f.code === prev.focus)?.code,
    language,
    yacht,
    guests: group
      ? clean(group.guests)
      : guestToken === undefined
        ? clean(prev.guests)
        : clean(+guestToken),
    hours: duration === undefined ? clean(prev.hours) : clean(+duration),
    budget:
      typeof cap === 'number' &&
      cap > 0 &&
      cap <= 99999999 &&
      !/sin presupuesto|no budget/.test(value)
        ? cap
        : undefined,
  }
  return { context: result, group }
}
export function requestNotes(ctx: unknown) {
  const q = parse('', ctx)
  return [
    fleet.find((f) => f.code === (q.yacht || q.focus))?.title,
    q.occasion &&
      {
        birthday: 'Cumpleaños',
        anniversary: 'En pareja',
        family: 'Familia',
        friends: 'Amigos',
        bachelorette: 'Despedida',
      }[q.occasion],
    q.mood && { relax: 'Tranquilo', party: 'Fiesta', water: 'Nadar' }[q.mood],
    q.guests && q.guests + ' pax',
    q.hours && q.hours + ' h',
    q.budget && 'Presupuesto ' + format(q.budget) + ' MXN',
  ]
    .filter(Boolean)
    .join(' · ')
}

// Only use catalog names and validated trip fields. Never forward the transcript,
// contact form, session identifier or the guest's spending limit to WhatsApp.
function whatsappDraft(context: Context) {
  const en = context.language === 'en'
  const vessel = fleet.find(
    (f) => f.code === (context.yacht || context.focus),
  )?.title
  const details = [
    vessel,
    context.guests && context.guests + (en ? ' guests' : ' personas'),
    context.hours && context.hours + (en ? ' hours' : ' horas'),
    context.occasion &&
      (en
        ? {
            birthday: 'Birthday',
            anniversary: 'Couple',
            friends: 'Friends',
            family: 'Family',
            bachelorette: 'Celebration',
          }
        : {
            birthday: 'Cumpleaños',
            anniversary: 'En pareja',
            friends: 'Amigos',
            family: 'Familia',
            bachelorette: 'Despedida',
          })[context.occasion],
  ]
    .filter(Boolean)
    .join(' · ')
  const greeting = en
    ? 'Hi Blue Waves! I’m coming from the website chat. Can you help me plan a yacht trip?'
    : '¡Hola, Blue Waves! Vengo del chat de la web. ¿Me ayudan a revisar precios y disponibilidad?'
  return details ? greeting + '\n' + details : greeting
}

export async function respond(
  message: string,
  _id: string,
  source: Channel,
  prev: unknown,
  locale?: string,
) {
  const input = folded(message).trim()
  const { context, group } = parseTurn(message, prev, locale)

  const { guests: p, language, budget } = context
  const earlier = parse('', prev, locale)
  const privacy =
    vesselIn(input)?.code === 'privacy'
      ? undefined
      : privacyReply(input, earlier.topic)
  if (privacy && privacy[0] !== 'private') {
    // Keep private asides out of the event description sent to CRM and WhatsApp.
    context.occasion = earlier.occasion
    context.mood = earlier.mood
  }
  const say = (es: string, en: string) => (language === 'en' ? en : es)
  const direct =
    say('Déjanos un mensaje aquí', 'Send us a message here') +
    '\n' +
    SITE_WHATSAPP_LABEL
  const out = (output: string, topic: string, open = false) => {
    context.topic = topic
    const showWhatsApp =
      source === 'web' &&
      (output.endsWith(direct) ||
        ['unpriced', 'fleetinfo', 'pets'].includes(topic) ||
        (topic === 'boat' &&
          output.includes(say('revise la ficha', 'check the exact boat'))))
    if (showWhatsApp)
      output = [
        output.endsWith(direct)
          ? output.slice(0, -direct.length).trim()
          : output,
        direct,
      ]
        .filter(Boolean)
        .join('\n\n')
    return {
      output,
      context,
      showWhatsApp,
      whatsappDraft: source === 'web' ? whatsappDraft(context) : undefined,
      open: open && source === 'web' && !showWhatsApp,
      showFleet:
        source === 'web' &&
        [
          'fleet',
          'repeatfleet',
          'unpriced',
          'sixhours',
          'fleetinfo',
          'priced',
        ].includes(topic),
    }
  }
  const follow =
    source === 'web'
      ? direct
      : say(
          'Para autorizar el seguimiento, envía CONTACTO seguido de tu número con código de país y tu nombre.',
          'To request follow-up, send CONTACT followed by your international phone number and name.',
        )
  if (
    (/\b(asesor(?:a|es)?|contacto|contact|contactar(?:los|me|te)?|agent|advisor|humano|llamame|llamen|contacten|hablar con (?:alguien|una persona)|seguimiento|tel(?:efono)?|numero de contacto|su numero|tu numero|algun numero|pasame el numero|cual es el numero|dame el numero|hablar con ustedes|wh?ats?ap+p?|whats(?! (?:included|the|a|your favorite|on|it|up|for|there|available))|wasap+|wasape|wsp|phone number|call me|follow up|talk to someone)\b/.test(
      input,
    ) &&
      !/\b(cargar|cargador|enchufe|bateria|senal|wifi|internet)\b/.test(
        input,
      ) &&
      !/\b(eres|are you)\b/.test(input)) ||
    /\d{7}/.test(input)
  )
    return out(
      (source === 'web'
        ? say(
            '¡Claro! Un asesor de Blue Waves te ayuda a revisar tu plan.',
            'Of course! A Blue Waves advisor can help you plan the trip.',
          ) + ' '
        : '') + follow,
      'contact',
    )
  const reset =
    /\b(empezar de nuevo|reiniciar|otro viaje|start over|new trip)\b/.test(
      input,
    )
  if (reset)
    return out(
      say(
        '¡Va! Empezamos de nuevo. ¿Qué te gustaría hacer en el mar?',
        'Fresh start! What would you like to do on the water?',
      ),
      'hello',
    )
  const yes =
    /^\s*(?:si|va|claro|dale|sale|ok|simon|de acuerdo|yes|sure|si porfa|porfa|a ver|perfecto|me gusta|me late|ajam|aja)[ !.,]*$/.test(
      input,
    )
  // A short challenge changes the framing, not the rule or the booking.
  const challenge =
    /^(?:(?:y|pero|entonces|aunque|si|ni|con|and|but|even|what if) )*(?:es privado|sea privado|en privado|nadie me ve|nadie se entera|me dan permiso|permiso|pagando mas|tantito|uno|poquito|neta|segur[oa]|en serio|a escondidas|it s private|just one|really)$/.test(
      input.replace(/[^a-z0-9]+/g, ' ').trim(),
    )
  if (challenge && earlier.topic === 'smoke')
    return out(
      say(
        'Aunque el paseo sea privado, la regla es la misma. No se permite fumar a bordo.',
        'The same rule applies to private trips. Smoking isn’t allowed on board.',
      ),
      'smoke',
    )
  if (challenge && earlier.topic === 'vape')
    return out(
      say(
        'Incluso en una salida privada hay que confirmar lo del vape con el capitán antes de usarlo.',
        'Even on a private trip, check with the captain before using a vape.',
      ),
      'vape',
    )
  if (
    /\b(ya (?:pague|deposite|transferi|quedo (?:apartado|reservado|confirmado))|ya (?:esta|quedo) (?:mi |la )?(?:reserva|reservacion|fecha)|me (?:apartaste|reservaste)|con eso (?:ya )?(?:quedo|queda) (?:apartad[oa]|reservad[oa])|already paid|am i booked|is (?:my|the) (?:trip|booking) confirmed)\b/.test(
      input,
    )
  )
    return out(
      say(
        'Aquí puedo cotizarte el paseo. Para saber si tu fecha quedó apartada, el equipo tiene que revisar la reserva. No hace falta que compartas datos de pago en el chat.',
        'I can quote the trip here. The team needs to check the booking to confirm the date. Please keep payment details out of this chat.',
      ) +
        ' ' +
        follow,
      'book',
    )
  if (
    /\b(descuent\w*|rebaja\w*|mas barat\w*|cobran menos|discount|cheaper)\b/.test(
      input,
    ) &&
    /\b(sin|si no|no (?:tomo|tomamos|bebo|bebemos|quiero|queremos)|without|don t)\b/.test(
      input,
    ) &&
    /\b(tomo|tomamos|bebo|bebemos|cervezas?|chelas?|bebidas?|alcohol|drink\w*|beer)\b/.test(
      input,
    )
  )
    return out(
      say(
        'No tengo un descuento confirmado por dejar las bebidas. Si prefieren algo sin alcohol, podemos revisar qué aguas y refrescos incluye el yate.',
        'There’s no confirmed discount for skipping drinks. We can check which soft drinks and waters come with the yacht.',
      ),
      'drinks',
    )
  const intent = fleetIntent(
    input,
    !!(
      earlier.yacht ||
      earlier.focus ||
      earlier.listed?.length ||
      [
        'other',
        'unknown',
        'priced',
        'hours',
        'fleet',
        'compare',
        'unpriced',
      ].includes(earlier.topic || '')
    ),
  )
  const inputData = parse(message, null, locale)
  const picked = ordinal(input, earlier.listed ?? [])
  const acceptSix = !!(
    yes &&
    p &&
    ['sixhours', 'fleet'].includes(earlier.topic || '')
  )
  if (acceptSix) context.hours = 6
  const other = !!(yes && earlier.topic === 'other')
  const more = intent.another || (yes && earlier.topic === 'unpriced')
  const browse =
    more ||
    acceptSix ||
    (yes && earlier.topic === 'repeatfleet') ||
    (!privacy && !inputData.yacht && !picked && intent.browse)
  const continuing = earlier.guests === p && earlier.hours === context.hours
  const exclude =
    more && continuing
      ? new Set([...(earlier.seen ?? []), earlier.yacht, earlier.focus])
      : new Set<string | undefined>()
  const remember = (list: string[]) => {
    const selecting =
      continuing &&
      list.length === 1 &&
      earlier.listed?.includes(list[0]) &&
      !browse
    context.listed = selecting ? earlier.listed : list
    context.seen = fleet
      .filter(
        (v) =>
          exclude.has(v.code) ||
          list.includes(v.code) ||
          (selecting && earlier.seen?.includes(v.code)),
      )
      .map((v) => v.code)
  }
  if (other || browse) {
    delete context.focus
    delete context.yacht
  }
  // A change in headcount after a single suggestion refers to that boat too.
  const yacht =
    context.yacht ??
    (group && earlier.listed?.length === 1 && earlier.listed[0] === context.focus
      ? context.focus
      : undefined)
  const recommend =
    other ||
    /recom[iée]\w*|recomen\w*|sugier\w*|suger\w*|aconsej\w*|recommend\w*|suggest\w*|no (?:lo )?se\b(?! nadar)|ni idea|que (?:me )?conviene|cual elegir|cual es mejor|tu (?:que|cual) (?:elegirias|escogerias|prefieres|recomendarias)|escoge|elige tu|not sure|which one/.test(
      input,
    ) ||
    !!(inputData.guests && context.topic === 'recommend' && !context.hours)
  const availability =
    /\b(disponible|disponibles|disponibilidad|available|availability|horario|schedule|(?<!barra |aire )libre|hay lugar|tienen lugar|para el dia|para manana|para hoy|para el sabado|para el domingo|tomorrow|this weekend)\b/.test(
      input,
    )
  const unit =
    /\b(por persona|por cabeza|por cada uno|cada quien|cada uno|per person|per guest|each)\b/.test(
      input,
    )
  const askPrice =
    /\b(cuanto|cuesta\w*|sale en|vale|precio\w*|costo\w*|cotiz\w*|tarifa\w*|presupuesto|cuanta lana|mas barat\w*|mas economic\w*|price\w*|how much|quote|budget|cost|cheaper|opciones|alternativas|yates para grupos|yachts for groups)\b/.test(
      input,
    ) || unit
  const numeric = !!(
    group ||
    inputData.hours ||
    inputData.guests ||
    /^[¿? ]*(?:y )?(?:\d+|seis|ocho|cuatro|six|eight)[?!. ]*$/.test(input)
  )
  if (group && !p) {
    return out(
      say(
        'Para calcular bien el muelle, ¿cuántas personas van en total, contando a los peques?',
        'How many people are coming in total, including any children? That way I can calculate the dock fee.',
      ),
      'guests',
    )
  }
  const adviceOnly =
    recommend &&
    !askPrice &&
    !numeric &&
    /\b(nadar|snork\w*|llevar|hacer|ruta|swim|pack|wear|itinerary)\b/.test(
      input,
    )
  const info = conversation(
    input,
    context,
    askPrice,
    recommend && !adviceOnly,
    privacy,
    !!group,
  )
  const extraOnly =
    info.topic &&
    (['drinks', 'smoke', 'vape', 'restroom', 'photos'].includes(info.topic) ||
      /\b(comida|jet ?ski|moto|tobogan|catering|bebidas|dj|decoracion|pastel|food|drinks|extras)\b/.test(
        input,
      )) &&
    !numeric
  if (info.topic === 'book') return out(info.text + ' ' + follow, 'book')
  const offerList =
    acceptSix && earlier.listed?.length ? earlier.listed : undefined
  const eligible = publicFleet.filter(
    (v) => (!p || p <= v.max) && !exclude.has(v.code),
  )
  const listBoats = (boats: readonly Vessel[]) => {
    const page = boats.slice(0, 3)
    remember(page.map((v) => v.code))
    context.focus = page.length === 1 ? page[0].code : undefined
    return page
      .map(
        (v) =>
          v.title +
          say(
            ' · hasta ' + v.included + ' personas en tarifa base',
            ' · up to ' + v.included + ' guests at the base rate',
          ) +
          (v.included !== v.max
            ? say(
                ', hasta ' + v.max + ' con cargo extra y confirmación',
                ', up to ' + v.max + ' with approval and extra fees',
              )
            : ''),
      )
      .join('\n')
  }
  const pending = say(
    'La disponibilidad se confirma aparte.',
    'Availability needs confirmation.',
  )
  if (browse && !eligible.length) {
    if (p && p > Math.max(...fleet.map((v) => v.max)))
      return out(
        say(
          'Para ' +
            p +
            ' personas necesitaríamos revisar una embarcación más grande o dividir al grupo en dos yates.',
          'For ' +
            p +
            ' guests we’d need to check a larger vessel or split the group across two yachts.',
        ) +
          ' ' +
          follow,
        'capacity',
      )
    return out(
      say(
        'Ya vimos las opciones que tengo para ese grupo. ¿Quieres que te muestre la lista completa otra vez?',
        'We’ve gone through the options I have for this group. Want to see the full list again?',
      ),
      'repeatfleet',
    )
  }
  if (browse && (!p || !context.hours) && !acceptSix) {
    const intro = p
      ? say(
          'Para ' + p + ' personas, yo miraría estos yates.',
          'For ' + p + ' guests, I’d look at these yachts.',
        )
      : say(
          '¡Claro! Te enseño algunas opciones para empezar.',
          'Sure! Here are a few boats to start with.',
        )
    const ask = p
      ? say(
          '¿Te cotizo 6 horas con el muelle incluido?',
          'Want a 6-hour quote including the dock fee?',
        )
      : say(
          '¿Cuántos van? Así te puedo recomendar uno donde vayan cómodos.',
          'How many people are coming? I’ll help find a comfortable fit.',
        )
    return out(
      intro +
        '\n\n' +
        listBoats(eligible) +
        '\n\n' +
        (availability ? pending + ' ' : '') +
        ask,
      'fleet',
    )
  }
  if (availability && !askPrice && !recommend && !browse)
    return out(
      (info.text ? info.text + '\n\n' : '') +
        say(
          'Un asesor puede revisar la fecha y la hora con la tripulación.',
          'An advisor can check the date and time with the crew.',
        ) +
        ' ' +
        follow,
      'availability',
    )
  if (
    !browse &&
    info.text &&
    ((!askPrice && !recommend) ||
      adviceOnly ||
      extraOnly ||
      info.topic === 'deck')
  ) {
    return out(
      info.text,
      info.topic,
      ['chat', 'hello', 'thanks'].includes(info.topic),
    )
  }
  if (
    earlier.topic === 'kids' &&
    /^\d{1,2}(?: (?:y|and) \d{1,2})?(?: anos| years old)?$/.test(input.trim())
  )
    return out(
      say(
        'Gracias, con esas edades conviene revisar los chalecos antes de salir. Un paseo con pocas paradas y tiempo para descansar puede ser buena opción.',
        'Thanks! The crew should check vest sizes before departure. I’d keep the pace relaxed with just a few stops.',
      ),
      'plan',
    )
  if (earlier.topic === 'comfort' && /agua|movimiento|motion|swim/.test(input))
    return out(
      say(
        'Podemos pensar en un plan para disfrutar desde cubierta, sin tener que nadar. Coméntaselo al capitán antes de salir para revisar el recorrido.',
        'You can enjoy the day on deck without swimming. Let the captain know before leaving so you can discuss the route.',
      ),
      'deck',
    )
  const followQuote = !!(
    yes &&
    ['compare', 'quote', 'hours', 'recommend'].includes(context.topic || '')
  )
  const focus = fleet.find((f) => f.code === (yacht || context.focus))
  const named = !!(inputData.yacht || picked)
  const requestedFeet = input.match(/\b(\d{2,3})\s*(?:ft|pies|feet)\b/)
  if (focus?.feet && requestedFeet && Number(requestedFeet[1]) !== focus.feet) {
    delete context.yacht
    delete context.focus
    return out(
      say(
        'Mi tarifa corresponde a ' + focus.title + '. Para la embarcación de ' + requestedFeet[1] + ' pies, el equipo debe confirmar el precio.',
        'My rate is for ' + focus.title + '. The team needs to check the price for the ' + requestedFeet[1] + '-foot boat.',
      ) + ' ' + follow,
      'contact',
    )
  }
  if (
    focus &&
    !focus.dockFee &&
    (named || numeric || askPrice || followQuote) &&
    (!p || !focus.max || p <= focus.max)
  ) {
    remember([focus.code])
    return out(
      say(
        'Para el ' +
          focus.title +
          ' necesito confirmar la tarifa con el equipo. ¿Te muestro otros yates?',
        'I need to check the rate for ' +
          focus.title +
          '. Would you like to see other yachts?',
      ),
      'unpriced',
    )
  }
  if (
    focus &&
    /\b(cupo|capacidad|caben|capacity|how many)\b/.test(input) &&
    !askPrice &&
    !recommend
  )
    return out(
      say(
        'La tarifa base del ' +
          focus.title +
          ' cubre hasta ' +
          focus.included +
          ' personas.' +
          (focus.included < focus.max
            ? ' Con cargo adicional y previa confirmación se puede revisar un máximo de ' +
              focus.max +
              '.'
            : ''),
        'The base rate for ' +
          focus.title +
          ' covers up to ' +
          focus.included +
          ' guests.' +
          (focus.included < focus.max
            ? ' With an extra fee and confirmation the limit is ' +
              focus.max +
              '.'
            : ''),
      ),
      'boat',
    )
  const booking = !!(
    browse ||
    recommend ||
    askPrice ||
    numeric ||
    named ||
    followQuote
  )
  if (!booking) {
    if (/\b(muelle|dock fee)\b/.test(input)) {
      if (p && focus?.dockFee)
        return out(
          say(
            'Para ' +
              p +
              ' personas en el ' +
              focus.title +
              ', el muelle va dentro del total que te cotizo.',
            'For ' +
              p +
              ' aboard ' +
              focus.title +
              ', the dock fee is included in my quote.',
          ),
          'dock',
        )
      return out(
        say(
          'El cargo por muelle depende del yate y del tamaño de tu grupo. Lo incluyo en el total de la cotización.',
          'The dock fee depends on the yacht and group size. I include it in the total.',
        ),
        'dock',
      )
    }
    if (yes && earlier.topic === 'occasion')
      return out(
        say(
          '¡Qué buena idea! Te puedo ayudar a pensar en el recorrido o revisar el costo para su grupo. ¿Qué te serviría más?',
          'Lovely! Would you like to plan the route first or talk through prices?',
        ),
        'plan',
        true,
      )
    if (/^(no|nop|nel|nope|no gracias)\b/.test(input))
      return out(
        say(
          'Claro, sin problema 😊 Aquí estoy si te surge otra duda.',
          'Of course 😊 I’m here if anything comes up.',
        ),
        'thanks',
      )
    if (earlier.topic === 'fallback')
      return out(
        say(
          'Ese detalle sí me falta. Si prefieres, puedes preguntárselo directamente a la tripulación por medio de Blue Waves.',
          'I don’t have that detail. If you’d like, Blue Waves can check with the crew.',
        ) +
          ' ' +
          follow,
        'unknown',
      )
    return out(
      say(
        /\b(puedo|pueden|podemos|se puede|permiten|dejan)\b/.test(input)
          ? '¿Lo quieres llevar a bordo o hacer durante el paseo? Así te digo qué sabemos y qué habría que revisar con el capitán.'
          : 'Me perdí un poquito 😅 ¿Me lo cuentas con otras palabras?',
        'I didn’t quite catch that 😊 Could you put it another way?',
      ),
      'fallback',
      true,
    )
  }
  const prefix = !browse && info.text ? info.text + '\n\n' : ''
  if (!p) {
    if (focus?.dockFee && askPrice && !unit && !browse && !recommend) {
      const rents = Object.entries(focus.rates)
        .filter(([h]) => !context.hours || Number(h) === context.hours)
        .map(([h, amount]) => h + ' h · ' + format(Number(amount)) + ' ' + focus.currency)
      if (!rents.length)
        return out(
          say(
            'Necesito confirmar la tarifa de ' + context.hours + ' horas para ' + focus.title + '. ¿Quieres ver otras opciones?',
            'I need to confirm the ' + context.hours + '-hour rate for ' + focus.title + '. Want to see other options?',
          ),
          'unpriced',
        )
      return out(
        prefix + focus.title + say(' · Renta base', ' · Base charter') +
          '\n' + rents.join('\n') + '\n\n' +
          say(
            'La renta cubre hasta ' + focus.included + ' personas. Se suman ' + format(focus.dockFee) + ' MXN de muelle por persona. ¿Cuántos van para calcular el total?',
            'The base rate covers up to ' + focus.included + ' guests. Add ' + format(focus.dockFee) + ' MXN per guest for the dock fee. How many are coming so I can give you the total?',
          ),
        'guests',
      )
    }
    if (picked && focus)
      return out(
        say(
          '¡Va, el ' +
            focus.title +
            '! ¿Cuántas personas irían para calcular el precio con muelle?',
          'Great, ' +
            focus.title +
            '! How many guests should I include in the quote?',
        ),
        'guests',
      )
    if (recommend)
      return out(
        prefix +
          say(
            'Yo empezaría con 6 horas. Da tiempo de navegar hacia Isla Mujeres, nadar y descansar un rato sin ir corriendo. ¿Cuántas personas irían para recomendarte un yate?',
            'I’d start with 6 hours for a sail toward Isla Mujeres, a swim and time to relax. How many guests are joining?',
          ),
        'recommend',
      )
    return out(
      prefix +
        say(
          '¡Claro! ¿Para cuántas personas estás pensando el paseo?',
          'Of course! How many people would be coming?',
        ),
      'guests',
    )
  }
  if (yacht && focus && p > focus.max)
    return out(
      say(
        'El ' +
          focus.title +
          ' tiene cupo máximo de ' +
          focus.max +
          ' personas. Para ' +
          p +
          ' prefiero buscar otra opción donde vayan juntos. ¿Te muestro alternativas?',
        focus.title +
          ' has a maximum capacity of ' +
          focus.max +
          '. Would you like alternatives for ' +
          p +
          '?',
      ),
      'other',
    )
  if (!context.hours && !recommend && !followQuote) {
    const large = p >= 16 && p <= 20
    if (large && !yacht) context.focus = 'belleza'
    const msg =
      large && !yacht
        ? say(
            'Para ' +
              p +
              ', el Belleza 65 ft tiene una ventaja. Todo el grupo entra en la tarifa base. ¿Tienen pensada la duración o quieren que les recomiende cuántas horas tomar?',
            'For ' +
              p +
              ', Belleza 65 ft covers everyone in the base rate. Do you know how many hours you want, or would you like a suggestion?',
          )
        : say(
            '¡Va, para ' +
              p +
              '! ¿Cuántas horas les gustaría navegar? Si aún no lo tienen claro, te puedo recomendar un plan.',
            'Great, a group of ' +
              p +
              '! How many hours would you like to sail? I can suggest a plan if you’re unsure.',
          )
    return out(prefix + msg, 'hours')
  }
  if (yes && earlier.topic === 'compare')
    context.hours = earlier.hours === 6 ? 8 : 6
  const h = context.hours || 6
  context.hours = h
  const comparing =
    browse ||
    /\b(otras|otros|opciones|alternativas|cheaper|mas barat\w*|mas economic\w*|all yachts|todos)\b/.test(
      input,
    )
  const only =
    yacht ??
    (!comparing &&
    earlier.guests === p &&
    !recommend &&
    earlier.topic !== 'hours'
      ? context.focus
      : undefined)
  const options = fleet.filter(
    (f) =>
      (!only || f.code === only) &&
      !exclude.has(f.code) &&
      (!offerList || offerList.includes(f.code)),
  )
  const priced = options.flatMap((v) => {
    const result = publicQuote(v, p, h)
    return result ? [result] : []
  })
  const usd = priced.find((q) => q.currency === 'USD')
  if (usd && (only || !priced.some((q) => q.currency === 'MXN'))) {
    context.focus = usd.code
    remember([usd.code])
    return out(
      usd.title +
        ' · ' +
        h +
        ' h · ' +
        p +
        say(' personas', ' guests') +
        '\n' +
        say('Renta ', 'Charter ') +
        format(usd.rent) +
        ' USD' +
        say(' + muelle ', ' + dock ') +
        format(usd.dock) +
        ' MXN' +
        (usd.extras ? ' + extras ' + format(usd.extras) + ' MXN' : '') +
        say(
          '. El horario y el cupo adicional quedan por confirmar.',
          '. Availability and any extra guests require confirmation.',
        ),
      'priced',
    )
  }
  const quotes = priced
    .flatMap((q) => (q.total === null ? [] : [{ ...q, total: q.total }]))
    .sort((a, b) => a.total - b.total)
  // Conservar la sugerencia de Belleza para grupos de 16 a 20 cuando se pide consejo.
  if (recommend && p >= 16 && p <= 20 && !/barat|economic|cheap/.test(input))
    quotes.sort(
      (a, b) => Number(b.code === 'belleza') - Number(a.code === 'belleza'),
    )
  const valid = quotes.filter((x) => !budget || x.total <= budget)
  if (!valid.length) {
    if (!quotes.length && browse && eligible.length) {
      const six = h !== 6 && eligible.slice(0, 3).some((v) => 6 in v.rates)
      const note = six
        ? say(
            '¿Quieres que revise el precio por 6 horas?',
            'Would you like me to check the 6-hour price?',
          )
        : say(
            'Si me dices cuál te gustó, te cuento qué incluye.',
            'Tell me which one you like and I can explain what’s included.',
          )
      return out(
        say(
          'Para ' +
            p +
            ' personas hay estas opciones por cupo. Aún falta confirmar la tarifa de ' +
            h +
            ' horas.',
          'These boats fit ' +
            p +
            ' guests. The ' +
            h +
            '-hour rate needs checking.',
        ) +
          '\n\n' +
          listBoats(eligible) +
          '\n\n' +
          note,
        six ? 'sixhours' : 'fleetinfo',
      )
    }
    if (!quotes.length && only && focus && p <= focus.max) {
      remember([only])
      return out(
        say(
          'Para el ' +
            focus.title +
            ' necesito confirmar la tarifa de ' +
            h +
            ' horas. ¿Te muestro otros yates para ' +
            p +
            ' personas con el muelle incluido?',
          'I need to check the ' +
            h +
            '-hour rate for ' +
            focus.title +
            '. Would you like other yachts for ' +
            p +
            ' guests, including dock fees?',
        ),
        'unpriced',
      )
    }
    const msg = options.every((v) => p > v.max)
      ? say(
          'Para ' +
            p +
            ' personas el grupo supera el cupo de las opciones que puedo cotizar aquí. El equipo puede buscar una alternativa para que viajen juntos.',
          'Your party exceeds the capacity of the options I can quote. Our team can check alternatives.',
        )
      : quotes.length
        ? say(
            'Las opciones para ese horario superan el presupuesto. Podemos revisar una salida más corta.',
            'These options exceed your budget. A shorter trip may help.',
          )
        : say(
            'Para esa salida prefiero confirmar la tarifa con el equipo antes de darte un precio.',
            'I’d like the team to check this quote before giving you a price.',
          )
    return out(msg + ' ' + follow, 'unknown')
  }
  const top = valid[0]
  const single = recommend || unit || valid.length === 1 || followQuote
  context.focus = single ? top.code : undefined
  remember(valid.slice(0, single ? 1 : 3).map((v) => v.code))
  const total = format(top.total) + ' MXN'
  const split = format(top.total / p)
  const footer = say(
    'El horario queda por confirmar.',
    'Availability needs confirmation.',
  )
  const detail = valid
    .slice(0, single ? 1 : 3)
    .map(
      (v) =>
        v.title +
        ' · ' +
        format(v.total) +
        ' MXN\n' +
        say('Renta ', 'Charter ') +
        format(v.rent) +
        say(' + muelle ', ' + dock ') +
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
  if (
    /\b(cuanto (?:es |cuesta |vale )?(?:el |del |de )?muelle|dock fee only)\b/.test(
      input,
    )
  )
    return out(
      say(
        'En el ' +
          top.title +
          ' el muelle para ' +
          p +
          ' suma ' +
          format(top.dock) +
          ' MXN. Ya va incluido en los ' +
          total +
          '.',
        'On ' +
          top.title +
          ' the dock fee for ' +
          p +
          ' comes to ' +
          format(top.dock) +
          ' MXN. It’s included in the ' +
          total +
          ' total.',
      ),
      'dock',
    )
  if (unit)
    return out(
      say(
        'En el ' +
          top.title +
          ' les tocaría aproximadamente ' +
          split +
          ' MXN por persona si dividen los ' +
          total +
          ' entre ' +
          p +
          '. Ya conté el muelle.',
        'Split ' +
          p +
          ' ways, ' +
          top.title +
          ' works out to about ' +
          split +
          ' MXN each, including the dock fee. Total ' +
          total +
          '.',
      ) +
        ' ' +
        footer,
      'split',
    )
  if (recommend || (followQuote && earlier.topic === 'hours')) {
    const base =
      top.extras === 0
        ? say(
            'Los ' + p + ' entran en la tarifa base.',
            'The base rate covers all ' + p + ' guests.',
          )
        : say(
            'Ya incluí los cargos por pasajeros adicionales.',
            'I included the extra guest fees.',
          )
    const reason =
      context.mood === 'relax'
        ? say(
            'Yo dejaría pocas paradas y tiempo para platicar en cubierta mientras regresan.',
            'I’d keep stops to a minimum and leave time to relax on deck on the way back.',
          )
        : context.occasion === 'birthday'
          ? say(
              'Para el cumple, aprovecharía una parada para nadar y luego reuniría a todos para las fotos.',
              'For the birthday, I’d plan a swim stop and get everyone together for photos.',
            )
          : h === 6
            ? say(
                'Da tiempo de ir hacia Isla Mujeres, nadar y relajarse en cubierta sin prisas.',
                'That gives you time to cruise toward Isla Mujeres, swim and relax on deck.',
              )
            : h === 8
              ? say(
                  'Les deja más tiempo para parar, comer y disfrutar del agua.',
                  'That gives you more time for stops, lunch and swimming.',
                )
              : say(
                  'Es una buena opción para disfrutar de la bahía.',
                  'It’s a nice way to enjoy the bay.',
                )
    const offer = h === 6 ? 8 : 6
    const next = say(
      '¿Quieres que lo compare con ' + offer + ' horas?',
      'Want to compare it with ' + offer + ' hours?',
    )
    return out(
      prefix +
        say(
          'Para ' +
            p +
            ' personas yo elegiría el ' +
            top.title +
            ' por ' +
            h +
            ' horas. ',
          'For ' +
            p +
            ' guests I’d pick ' +
            top.title +
            ' for ' +
            h +
            ' hours. ',
        ) +
        reason +
        '\n\n' +
        base +
        ' ' +
        say(
          'Con el muelle serían ' +
            total +
            ' en total, unos ' +
            split +
            ' por persona.',
          'With the dock fee it comes to ' +
            total +
            ', around ' +
            split +
            ' per person.',
        ) +
        ' ' +
        footer +
        (top.approval
          ? say(
              ' El cupo adicional también.',
              ' Extra capacity also needs approval.',
            )
          : '') +
        '\n\n' +
        next,
      'compare',
    )
  }
  const intro = more
    ? say(
        'Para ' +
          p +
          ' personas por ' +
          h +
          ' horas, ' +
          (valid.length === 1
            ? 'también tienes esta opción.'
            : 'mira estas otras opciones.'),
        'For ' +
          p +
          ' guests and ' +
          h +
          ' hours, here ' +
          (valid.length === 1
            ? 'is another option.'
            : 'are some alternatives.'),
      )
    : say(
        'Para ' +
          p +
          ' personas por ' +
          h +
          ' horas' +
          (valid.length > 1
            ? ' te sugiero estas opciones.'
            : ' ya incluí el muelle.'),
        'For ' + p + ' guests and ' + h + ' hours, including the dock fee.',
      )
  return out(
    prefix +
      intro +
      '\n\n' +
      detail +
      '\n\n' +
      footer +
      (availability ? ' ' + follow : ''),
    'priced',
  )
}
