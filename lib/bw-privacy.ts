import { closeWord } from './bw-fleet-intent'

// Remember the kind of question, not the guest's words or personal situation.
const topics = new Set([
  'private',
  'discretion',
  'privacy',
  'recording',
  'cameras',
  'staff',
  'wording',
  'limits',
  'askprivacy',
])
const terms = [
  'discrecion',
  'discreto',
  'discretos',
  'privacidad',
  'confidencialidad',
  'discretion',
  'discreet',
  'privacy',
]
type Answer = [topic: string, es: string, en: string]

export function privacyReply(input: string, last = ''): Answer | undefined {
  const s = input.replace(/[^a-z0-9]+/g, ' ').trim()
  const continuing = topics.has(last)
  const test = (pattern: RegExp) => pattern.test(s)
  const secrecy = test(
    /\b(que nadie (?:nos |me )?(?:vea|sepa|se entere)|nadie (?:nos |me |lo )?(?:ve|va a ver|vera|sabra|lo sabra|sepa)|se (?:va a )?enter(?:a|ar|e|ara|en|an)|que no (?:me |nos )?(?:vean|vea|se sepa)|amante|find out|stays on (?:the )?(?:yacht|boat)|lo que pasa .+ queda|se queda entre nosotros)\b/,
  )
  const discreet =
    secrecy ||
    s.split(' ').some((word) => terms.some((term) => closeWord(word, term))) ||
    test(
      /\b(diskresion|discret[oa]s?|confidencial\w*|en secreto|secretos?|entre nosotros|bajo perfil|sin testigos|perfil bajo|sin que se sepa|a escondidas|salga de aqui|confidential\w*|low key|between us)\b/,
    )
  const privateTrip = test(
    /\b(privad[oa]s?|private|exclusive|solo (?:vamos |somos )?nosotr[oa]s|nosotros solos|solos en el yate|solo para (?:mi|nosotros)|a solas|just us|by ourselves)\b/,
  )
  const shared = test(
    /\b(compartid[oa]s?|compartimos|se comparte|mas gente|otra gente|desconocidos|otros turistas|otras personas|otros pasajeros|mas personas a bordo|quien(?:es)? (?:mas )?(?:va|van|suben?|se suben?|se quedan?|viajan?|estaran?|estara|nos acompanan?)|strangers|other people|other guests|who else|shared|share (?:the |a )?(?:boat|yacht))\b/,
  )
  const crew = test(
    /\b(capitan|tripulacion|marinero\w*|personal|crew|captain|staff)\b/,
  )
  const media = test(
    /\b(fotos?|fotograf\w*|videos?|graba\w*|graben|filma\w*|redes|instagram|tiktok|stories|historias|publica\w*|etiquet\w*|photos?|pictures?|record\w*|post\w*|social media|filmed|tagged)\b/,
  )
  const guestsTakingPhotos = test(
    /\b((?:puedo|podemos|quiero|queremos|nos gusta|yo quiero) (?:tomar|sacar|hacer|grabar|filmar|subir|publicar) (?:mis |unas? |mas |un )?(?:fotos?|videos?|selfies?)|(?:can|could) (?:i|we) (?:take|record|film|post))\b/,
  )
  const mediaConcern =
    !guestsTakingPhotos &&
    ((media &&
      (continuing ||
        discreet ||
        test(
          /\b(no|sin|evitar|nadie|ustedes|me|nos|suben|suban|subir|subiran|salen|salimos|salir|graban|graben|publican|publicar|publicaran|etiquetan|toman|sacan|you|us|post|posted|filmed|without|recorded|tagged)\b/,
        ))) ||
      ((continuing || last === 'photos') &&
        test(
          /^(?:y )?(?:si )?(?:ustedes )?(?:lo |las |los |nos |me )?(?:suben|publican|graban|etiquetan|comparten|subieran|llegan a subir)(?: a redes)?$/,
        )))
  const cameras =
    test(/\b(camaras?|videovigilancia|cctv|surveillance|cameras?)\b/) &&
    !test(/\b(llevar|llevo|traer|traigo|mi camara|bring|my camera)\b/)
  const follow =
    continuing &&
    test(
      /^(?:(?:y|pero|o sea|entonces|a ver|si|que|de|and|so|but) )*(?:segur[oa]|neta|verdad|enserio|en serio|segurisimo|de verdad|si|no|como asi|como que|por que|explicame|ambas|ambos|las dos|los dos|todo|nadie|nadie mas|alguien mas|a que te refieres|100|really|sure|both|yes|why|are you sure)$/,
    )
  if (
    (last === 'askprivacy' &&
      test(/^(?:si|va|dale|como|porfa|yes|sure|how)$/)) ||
    (continuing &&
      test(
        /\b(como (?:se |les )?(?:lo |se lo )?(?:digo|pido|aviso|pedimos|solicito)|que (?:les |le )?(?:digo|pongo|escribo)|what (?:do|should) i say|how do i ask)\b/,
      ))
  )
    return [
      'wording',
      'Yo les diría “Preferimos que no nos tomen fotos ni video y que no se publique nada del paseo. ¿Nos lo pueden confirmar antes de salir?”',
      'Try asking, “We’d prefer no photos, videos or social posts of our group. Could you confirm that before we sail?”',
    ]
  if (last === 'cameras' && follow)
    return [
      'cameras',
      'No te lo podría asegurar. Pregunta si hay cámaras a bordo y en qué zonas antes de elegir ese yate.',
      'I can’t say for sure. Ask if there are cameras on board and which areas they cover before choosing that yacht.',
    ]
  if (cameras)
    return [
      'cameras',
      'No tengo confirmado si ese yate tiene cámaras. Si eso influye en tu decisión, conviene preguntar por la embarcación específica antes de apartarla.',
      'I don’t know whether that yacht has cameras. If that matters to you, check with the crew about the specific boat before booking.',
    ]
  if (
    mediaConcern &&
    test(/\b(suben|publican|publicaran|comparten|etiquetan|post|posted)\b/)
  )
    return [
      'recording',
      'No puedo asegurar qué se publica en cada salida. Si prefieren mantenerla en privado, pidan al equipo que no suba imágenes del grupo ni los etiquete.',
      'I can’t confirm what gets posted for each trip. Ask the team not to post photos or videos of your group or tag anyone.',
    ]
  if (mediaConcern || (follow && last === 'recording'))
    return [
      'recording',
      last === 'recording'
        ? 'Pídelo por separado para las dos cosas, que nadie del equipo los grabe y que tampoco publique imágenes. Vale la pena acordarlo antes de subir.'
        : 'Si prefieren no salir en fotos ni videos, pueden pedirlo desde antes de abordar. Conviene acordarlo con la tripulación y con sus invitados, también para lo que se suba a redes.',
      'You can ask the crew and your guests not to take or share photos or videos of you. Agree on that before boarding, including any social posts.',
    ]
  if (
    test(
      /\b(hacer lo que (?:sea|queramos|quiera|se nos antoje|nos de la gana|me de la gana)|todo se vale|se vale todo|sin reglas|sin limites|se puede (?:hacer )?de todo|puedo hacer de todo|puede hacer cualquier cosa|anything goes|do whatever|no rules)\b/,
    )
  )
    return [
      'limits',
      'El yate es para su grupo, pero las reglas de a bordo siguen aplicando y el capitán dirige el paseo. ¿Qué tenían en mente?',
      'The yacht is just for your group, but the captain is still in charge and the onboard rules apply. What did you have in mind?',
    ]
  if (
    (crew &&
      (continuing ||
        privateTrip ||
        discreet ||
        test(
          /\b(sin|se baja|se va|se queda|aparta|deja|van|a solas|alone|without|leave|stay)\b/,
        ))) ||
    test(
      /\b(nos dejan solos|nos podemos quedar solos|vamos (?:a estar )?solos|estaremos solos|estamos solos|solo nosotros dos|all alone|left alone)\b/,
    ) ||
    (continuing &&
      test(
        /^(?:y )?(?:ellos|quien va|la gente|quien sube|los demas|la gente de a bordo|who s there|who comes)$/,
      ))
  )
    return [
      'staff',
      'El capitán y la tripulación sí van con ustedes. Pueden pedirles espacio para convivir a gusto, pero siguen a bordo durante el paseo.',
      'The captain and crew stay on board. You can ask them for some space to enjoy time together, but they’ll still be on the yacht.',
    ]
  if (
    discreet ||
    follow ||
    (continuing &&
      test(
        /\b(me (?:lo )?(?:juras|prometes|aseguras|garantizas)|garantizado|me ven|nos ven|al cien|absolut[oa]|guarantee|promise)\b/,
      ))
  ) {
    if (last === 'privacy')
      return [
        'askprivacy',
        'No puedo prometerte lo que otras personas harán o dirán. Si te sirve, te ayudo a pedir discreción sin tener que explicar el motivo. ¿Te paso una frase?',
        'I can’t promise what others will say or do. Want a way to ask for discretion without explaining why?',
      ]
    if (
      continuing ||
      secrecy ||
      test(/\b(100|garant\w*|absolut\w*|nadie|prometes|guarantee\w*)\b/)
    )
      return [
        'privacy',
        'Pueden pedir que no se grabe ni se publique nada. La tripulación sigue a bordo y no puedo garantizar que nadie los vea o se entere.',
        'I understand you’d like to keep it between you. No other guests join you, but the crew stays on board. I can’t guarantee that nobody will see you or find out.',
      ]
    return [
      'discretion',
      'Claro, te entiendo 😊 El paseo es privado. Solo van ustedes, el capitán y la tripulación. ¿Te preocupa quién va a bordo o que se tomen fotos?',
      'I understand 😊 It’s a private trip with just your group, the captain and crew. Are you asking who’s on board or whether anyone takes photos?',
    ]
  }
  if (shared || privateTrip)
    return [
      'private',
      shared || last === 'private'
        ? 'Van tu grupo, el capitán y la tripulación. No se suman pasajeros de otros grupos.'
        : 'El yate es solo para ustedes 😊 A bordo van tu grupo, el capitán y la tripulación.',
      'The yacht is all yours 😊 Just your group, the captain and crew. You won’t share the boat with other guests.',
    ]
}
