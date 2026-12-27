// Allow one typo in an accent-folded topic word. Never apply this to boat
// codes, prices or numbers used to calculate a quote.
export function closeWord(word: string, target: string) {
  if (target.length < 7) return word === target
  if (Math.abs(word.length - target.length) > 1) return false
  let i = 0
  while (i < word.length && word[i] === target[i]) i++
  if (word.length !== target.length) {
    return word.length > target.length
      ? word.slice(i + 1) === target.slice(i)
      : word.slice(i) === target.slice(i + 1)
  }
  return (
    word.slice(i + 1) === target.slice(i + 1) ||
    (word[i] === target[i + 1] &&
      word[i + 1] === target[i] &&
      word.slice(i + 2) === target.slice(i + 2))
  )
}
const nouns = [
  'embarcacion',
  'embarcaciones',
  'barcos',
  'yates',
  'lanchas',
  'botes',
  'yachts',
  'boats',
  'vessels',
  'opciones',
  'alternativas',
]
export function fleetIntent(input: string, aboutBoats: boolean) {
  const s = input
    .replace(/[^a-z0-9 ]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ')
  const vessel = s.split(' ').some((w) => nouns.some((n) => closeWord(w, n)))
  // "¿Cómo flota un yate?" is about buoyancy, not the fleet catalog.
  if (/\b(?:como|por que) (?:el |un )?(?:(?:barco|yate) )?flota\b/.test(s))
    return { browse: false, another: false }
  const detail =
    /\b(incluy\w*|incluid\w*|privad\w*|comida|bebidas?|beber|tomar|alcohol|cervezas?|fum\w*|vap\w*|banos?|fotos?|wifi|pagar|comer|nadar|hacer|actividades|decoracion|paseo|musica|ruta|horarios?|horas de salida|included|private|drinks?|smok\w*|bathrooms?|food|activities)\b/.test(
      s,
    )
  if (
    detail &&
    !/\b(otr[oa]s?|other|more) (?:emb\w+|yates?|barcos?|boats?|yachts?)\b/.test(
      s,
    )
  )
    return { browse: false, another: false }
  const more =
    /\b(otr[oa]s?|alternativas?|diferentes?|distint[oa]s?|other|another|else|different|alternatives?)\b/.test(
      s,
    ) ||
    /\b(mas (?:yates|embarcaciones|barcos|opciones)|more (?:boats|yachts|options))\b/.test(
      s,
    )
  const short =
    /^(?:(?:y|a ver|pues|mejor|tienes|hay|tienen|muestrame|dame|ense[ñn]ame|a ver si tienes|que|cuales|algunas?|ver|any|show me|something|what|and) )*(?:otr[oa]s?|alternativas?|mas opciones|other options|another one|alternatives?|different ones?)(?: (?:mas|tienes|tienen|hay|porfa|por favor|please|me ofreces))?$/.test(
      s,
    )
  const another =
    short ||
    (more && vessel) ||
    /\b(otr[oa]s? (?:emb[a-z]{5,14}|yat\w{1,3}|barco\w?|opcion\w*)|otro (?:yate|barco)|(?:another|other) (?:boat|yacht|option))\b/.test(
      s,
    ) ||
    (aboutBoats &&
      /^(?:y )?(?:cuales mas|que mas (?:hay|tienes|tienen|manejan|me (?:ofreces|puedes ofrecer))|que mas|alguna mas|what else|any more|more|mas)$/.test(
        s,
      ))
  const browse =
    /\b(flota|catalogo|fleet|catalog|catalogue)\b/.test(s) ||
    (vessel &&
      (/\b(que|cuales|cual|tienes|tienen|ofrecen|manejan|hay|ver|muestrame|ensename|lista|opciones|todos|todas|disponibles|what|which|show|list|all|available|do you have)\b/.test(
        s,
      ) ||
        s.split(' ').length === 1))
  return { another, browse: another || browse }
}

export function ordinal(input: string, list: string[]) {
  if (!list.length) return
  if (
    /\b(?:primer[oa]?|first (?:one|boat|yacht))\b/.test(input) &&
    !/\b(primera vez|primer viaje|primer paseo|primera hora)\b/.test(input)
  )
    return list[0]
  if (/\b(segund[oa]|second (?:one|boat|yacht))\b/.test(input)) return list[1]
  if (/\b(tercer[oa]?|third (?:one|boat|yacht))\b/.test(input)) return list[2]
  if (/\b(ultim[oa]|last one)\b/.test(input)) return list[list.length - 1]
}
