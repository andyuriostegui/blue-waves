// PRECIOS PUBLICOS, 29 de diciembre de 2026. Solo rentas por duración publicada.
// Los cargos de muelle y pasajero extra son por persona en MXN.
export type Vessel = {
  code: string
  title: string
  pattern: RegExp
  feet: number
  included: number
  max: number
  dockFee: number
  extraFee: number
  currency: 'MXN' | 'USD'
  rates: Partial<Record<number, number>>
}

type PublicRow = [
  code: string,
  name: string,
  pattern: RegExp,
  feet: number,
  included: number,
  max: number,
  dockFee: number,
  extraFee: number,
  currency: Vessel['currency'],
  rates: Vessel['rates'],
]

const rows: PublicRow[] = [
  [
    'seafari',
    'Seafari',
    /\b(?:seafari)\b/,
    50,
    15,
    20,
    200,
    1500,
    'MXN',
    { 4: 16000, 6: 18000, 8: 22000 },
  ],
  [
    'principe',
    'Príncipe Kantenah',
    /\b(?:principe|princpipe|kantena[h]?)\b/,
    56,
    9,
    15,
    200,
    1000,
    'MXN',
    { 4: 28000, 6: 40000, 8: 55000 },
  ],
  [
    'belleza',
    'Belleza',
    /\b(?:belleza)\b/,
    65,
    20,
    25,
    200,
    2000,
    'MXN',
    { 4: 42000, 6: 47000, 8: 59000 },
  ],
  [
    'vive',
    'Vive',
    /\b(?:vive)\b/,
    80,
    15,
    20,
    200,
    2000,
    'MXN',
    { 4: 69000, 6: 75000, 8: 100000 },
  ],
  [
    'vv',
    'V&V Azimut',
    /\b(?:v\s*&\s*v|v v|vv)\b/,
    95,
    15,
    25,
    200,
    2000,
    'MXN',
    { 6: 120000, 8: 160000 },
  ],
  [
    'comaye',
    'Comaye',
    /\b(?:comaye)\b/,
    54,
    15,
    18,
    200,
    1500,
    'MXN',
    { 4: 20000, 6: 23000, 8: 30000 },
  ],
  [
    'golden',
    'Golden Sun',
    /\b(?:golden sun)\b/,
    58,
    15,
    20,
    200,
    2000,
    'MXN',
    { 4: 32000, 6: 48000, 8: 64000 },
  ],
  [
    'venus',
    'Venus',
    /\b(?:venus)\b/,
    40,
    15,
    15,
    200,
    0,
    'MXN',
    { 4: 12500, 6: 15000, 8: 17500 },
  ],
  [
    'mia',
    'Mia',
    /\b(?:mia)\b/,
    27,
    8,
    8,
    200,
    0,
    'MXN',
    { 4: 8000, 6: 10000, 8: 12000 },
  ],
  [
    'dejavu',
    'Dejavu',
    /\b(?:deja ?vu)\b/,
    46,
    15,
    20,
    200,
    1500,
    'MXN',
    { 4: 12500, 6: 15000, 8: 17500 },
  ],
  [
    'tatich',
    'Tatich',
    /\b(?:tatich)\b/,
    47,
    15,
    18,
    200,
    1500,
    'MXN',
    { 4: 22500, 6: 28750, 8: 32500 },
  ],
  [
    'mavie',
    'Mavie',
    /\b(?:mavie)\b/,
    45,
    15,
    18,
    200,
    1000,
    'MXN',
    { 4: 13000, 6: 15000, 8: 17000 },
  ],
  [
    'venezia',
    'Venezia',
    /\b(?:venezia)\b/,
    44,
    15,
    20,
    200,
    1500,
    'MXN',
    { 4: 14000, 6: 16000, 8: 18000 },
  ],
  [
    'portofino',
    'Portofino',
    /\b(?:potofino|portofino)\b/,
    46,
    15,
    20,
    200,
    1500,
    'MXN',
    { 4: 14000, 6: 16000, 8: 18000 },
  ],
  [
    'riomaggiore',
    'Riomaggiore',
    /\b(?:riomaggiore)\b/,
    40,
    15,
    18,
    200,
    1500,
    'MXN',
    { 4: 13000, 6: 15000, 8: 17000 },
  ],
  [
    'bella',
    'Bella',
    /\b(?:bella)\b/,
    31,
    8,
    8,
    200,
    0,
    'MXN',
    { 4: 10000, 6: 12000, 8: 14000 },
  ],
  [
    'impulsive',
    'Impulsive',
    /\b(?:impulsive)\b/,
    47,
    15,
    15,
    200,
    0,
    'MXN',
    { 4: 13000, 6: 15000, 8: 17000 },
  ],
  [
    'pressure',
    'Pressure',
    /\b(?:pressure)\b/,
    44,
    15,
    15,
    200,
    0,
    'MXN',
    { 4: 14000, 6: 16000, 8: 18000 },
  ],
  [
    'privacy',
    'Privacy',
    /\b(?:privacy)\b/,
    84,
    20,
    25,
    250,
    2000,
    'USD',
    { 6: 6000, 8: 8000 },
  ],
  [
    'slice',
    'Slice of Life',
    /\b(?:slice of life)\b/,
    43,
    12,
    12,
    200,
    0,
    'MXN',
    { 4: 15000, 6: 16000, 8: 18000 },
  ],
  [
    'enchanted',
    'Enchanted Lady',
    /\b(?:enchanted lady)\b/,
    80,
    20,
    25,
    250,
    2500,
    'MXN',
    { 6: 100000, 8: 137500 },
  ],
  [
    'forever',
    'Forever Young',
    /\b(?:forever(?: yo(?:u|pu)ng)?)\b/,
    50,
    15,
    15,
    200,
    0,
    'MXN',
    { 4: 35000, 6: 37000, 8: 43000 },
  ],
  [
    'beluga',
    'Beluga',
    /\b(?:beluga)\b/,
    45,
    15,
    20,
    200,
    2000,
    'MXN',
    { 6: 45000, 8: 60000 },
  ],
  [
    'mrsea',
    'Mr Sea',
    /\b(?:mr\.? sea)\b/,
    50,
    18,
    18,
    200,
    0,
    'MXN',
    { 4: 20000, 6: 22500, 8: 25000 },
  ],
  [
    'atlantido',
    'Atlantido',
    /\b(?:atlantido)\b/,
    53,
    12,
    15,
    250,
    1500,
    'MXN',
    { 4: 29000, 6: 34000, 8: 39000 },
  ],
  [
    'vivalavida',
    'Viva la Vida',
    /\b(?:viva la vida)\b/,
    120,
    15,
    25,
    250,
    4500,
    'USD',
    { 6: 11250, 8: 13750 },
  ],
  [
    'stella',
    'Ave Stella Maris',
    /\b(?:(?:ave )?stella maris)\b/,
    64,
    10,
    12,
    250,
    2500,
    'USD',
    { 4: 2500, 6: 3750, 8: 5000 },
  ],
  [
    'ca',
    'CA',
    /\b(?:ca)\b/,
    58,
    12,
    15,
    200,
    2000,
    'MXN',
    { 4: 30000, 6: 45000, 8: 60000 },
  ],
]

export const publicFleet: Vessel[] = rows.map(
  ([
    code,
    name,
    pattern,
    feet,
    included,
    max,
    dockFee,
    extraFee,
    currency,
    rates,
  ]) => ({
    code,
    title: name + ' ' + feet + 'ft',
    pattern,
    feet,
    included,
    max,
    dockFee,
    extraFee,
    currency,
    rates,
  }),
)

// Las fichas de la galería conservan sus datos hasta confirmar discrepancias.
export function galleryRate(yacht: { name: string; size?: string | null }) {
  const name = yacht.name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .trim()
  const matches = publicFleet.filter((v) => v.pattern.test(name))
  if (matches.length !== 1) return
  const rate = matches[0]
  const length = yacht.size?.match(/^\s*(\d+)\s*(?:ft|pies|')?\s*$/i)
  if (length && Number(length[1]) !== rate.feet) return
  return rate
}

// Do not display legacy cabin counts as a passenger limit that contradicts the rate.
export function galleryCapacity(yacht: { name: string; size?: string | null; capacity?: number | null }) {
  const rate = galleryRate(yacht)
  const capacity = Number(yacht.capacity)
  if (!Number.isInteger(capacity) || capacity < 1) return
  if (rate && (capacity < rate.included || capacity > rate.max)) return
  return capacity
}

export function publicQuote(vessel: Vessel, guests: number, hours: number) {
  if (
    !Number.isSafeInteger(guests) ||
    guests < 1 ||
    guests > vessel.max ||
    !Number.isSafeInteger(hours)
  )
    return null
  const rent = vessel.rates[hours]
  if (!rent || rent <= 0) return null
  const dock = guests * vessel.dockFee
  const additional = Math.max(0, guests - vessel.included)
  if (additional && !vessel.extraFee) return null
  const extras = additional * vessel.extraFee
  const { code, title, currency } = vessel
  return {
    code,
    title,
    currency,
    rent,
    dock,
    extras,
    approval: additional > 0,
    total: currency === 'MXN' ? rent + dock + extras : null,
  }
}
