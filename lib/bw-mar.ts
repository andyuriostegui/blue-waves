import { onboard } from './bw-onboard'

export type Preferences = {
  occasion?: 'birthday' | 'anniversary' | 'friends' | 'family' | 'bachelorette'
  mood?: 'relax' | 'party' | 'water'
  topic?: string
  focus?: string
}
const occasions = {
  birthday:
    /\b(cumple(?:anos|s)?|birthday|bday|cumplo|cumpleanera|cumpleanero)\b/,
  anniversary:
    /\b(aniversario|pareja|novi[oa]|luna de miel|romantic[ao]|anniversary|honeymoon|partner|proposal)\b/,
  bachelorette: /\b(despedida|bachelorette|bachelor party)\b/,
  family: /\b(familia|familiares|hijos|hijas|papas|family|parents)\b/,
  friends: /\b(amig[oa]s|friends|compas)\b/,
}
const moods = {
  relax:
    /\b(relaj\w*|tranqui\w*|descans\w*|chill|relax\w*|quiet|sin fiesta|no (?:quiero |queremos )?(?:fiesta|nadar)|no se nadar|calmad[ao])\b/,
  water: /\b(snork\w*|esnor\w*|nadar|swim\w*|bucear)\b/,
  party: /\b(fiesta|party|bailar|musica|music|ambiente|peda|desmadre)\b/,
}
function choice<T extends string>(
  options: Record<T, RegExp>,
  input: string,
  last: unknown,
) {
  const keys = Object.keys(options) as T[]
  return (
    keys.find((k) => options[k].test(input)) ?? keys.find((k) => k === last)
  )
}
export function preferences(input: string, previous: Preferences) {
  const occasion = choice(occasions, input, undefined)
  const prior = choice(occasions, '', previous.occasion)
  const keepEvent =
    prior &&
    ['birthday', 'anniversary', 'bachelorette'].includes(prior) &&
    ['family', 'friends'].includes(occasion || '')
  return {
    occasion: keepEvent ? prior : (occasion ?? prior),
    mood: choice(moods, input, previous.mood),
    topic:
      typeof previous.topic === 'string' && /^[a-z]{1,20}$/.test(previous.topic)
        ? previous.topic
        : undefined,
  }
}

type Brief = Preferences & {
  guests?: number
  hours?: number
  yacht?: string
  language?: 'es' | 'en'
}
export function conversation(
  s: string,
  ctx: Brief,
  quote: boolean,
  recommend: boolean,
) {
  const en = ctx.language === 'en'
  const say = (es: string, english: string) => (en ? english : es)
  const boat = ctx.yacht || ctx.focus
  const p = ctx.guests
  const matches = (pattern: RegExp) => pattern.test(s)
  const short = s
    .trim()
    .replace(/[¡!¿?.,]+/g, '')
    .trim()
  const parts: string[] = []
  let topic = ''
  const add = (key: string, es: string, english: string) => {
    if (!topic) topic = key
    if (parts.length < 3) parts.push(say(es, english))
  }
  const yes =
    /^(si|simon|va|va que va|claro|sale|ok|arre|dale|yes|sure|porfa|por favor|me gusta|me parece|si porfa|perfecto|anda|ajam|aja|a ver)$/.test(
      short,
    )
  const repeated = ctx.topic
  const isPrivate = matches(
    /\b(privad[oa]s?|privacidad|compartid[oa]|compartimos|comparte|solo (?:vamos |somos )?nosotr[oa]s|nosotros solos|mas gente|otra gente|desconocidos|otras personas|mas personas a bordo|private|share[ds]?|just us|strangers|other people)\b/,
  )
  const more = matches(
    /\b(cuentame(?: mas)?|dime mas|que mas|platica(?:me)?|tell me more|go on|elaborate)\b/,
  )
  const activities =
    !matches(/\b(que pasa si|what happens if)\b/) &&
    matches(
      /\b(que (?:se |podemos |puedo |vamos a |pueden |suelen |podriamos )?(?:hay para |se puede )?(?:hacer|hace|hacen|hacemos|pasa|pasaria|ofrecen|se hace)|como (?:es|funciona|seria) (?:el |la |un )?(?:viaje|paseo|experiencia|dia|tour|recorrido)|actividades|me aburro|que hay a bordo|que hay (?:en|dentro de) (?:el |un )?yate|como es ir en yate|como esta el paseo|what (?:(?:do|can) (?:i|we|you) do|happens)|things to do|activities|on board for fun)\b/,
    )
  const route = matches(
    /\b(isla mujeres|que recorrido|donde (?:vamos|van|llegan|pasean)|a donde|adonde|ruta|itinerario|punta norte|itinerary|route|where do we go)\b/,
  )
  const includes = matches(
    /\b(incluy\w*|incluid[oa]s?|viene con|que trae|que tiene|inclu[iy]\w*|included|includes|come with)\b/,
  )
  const onboardTopics = onboard(s, boat, repeated, add)
  const food = matches(
    /\b(comida|comer|botanas?|alimentos?|hielera|tacos?|pizza|sandwich\w*|fruta|cenar|desayun\w*|hambre|snacks?|eat|food|catering|lunch|dinner|hungry)\b/,
  )
  const departure = matches(
    /\b(de donde|desde donde|punto de (?:salida|encuentro)|donde (?:salen|salimos|abordamos|se aborda|esta[n]? ubicados)|marina|ubicacion|direccion|donde queda|como llego|depart|departure|where (?:are you|do we meet))\b/,
  )
  if (
    isPrivate &&
    matches(
      /\b(compartid[oa]|se comparte|compartimos|mas gente|otra gente|otras personas|desconocidos|strangers|other people|share[ds]?)\b/,
    )
  )
    add(
      'private',
      'El paseo es privado. Van tu grupo, el capitán y la tripulación. No suben otros turistas.',
      'It’s a private trip. Just your group, the captain and the crew. No other guests join you.',
    )
  else if (isPrivate)
    add(
      'private',
      repeated === 'private'
        ? 'Así es, van ustedes con el capitán y la tripulación. No se suman pasajeros de otros grupos.'
        : 'Sí, el yate es solo para ustedes 😊 A bordo van tu grupo, el capitán y la tripulación. No compartes el paseo con otros turistas.',
      'Yes, the yacht is all yours 😊 Just your group, the captain and crew. You won’t share the boat with other guests.',
    )
  if (departure)
    add(
      'departure',
      'Salimos de la bahía de Cancún. La marina y el punto de encuentro dependen del yate. Antes de salir, el equipo te confirma dónde abordar.',
      'We sail from Cancún Bay. The marina depends on your yacht. Our team confirms the exact boarding point before departure.',
    )
  if (
    activities ||
    route ||
    (yes && repeated === 'plan') ||
    (more && !quote && !recommend && !topic && !food && repeated !== 'route')
  )
    add(
      'route',
      ctx.mood === 'relax'
        ? 'Para ir tranquilos, yo haría un paseo por la bahía, una parada para nadar en Punta Norte y un rato en cubierta con su música. Ustedes deciden el ritmo junto con el capitán.'
        : repeated === 'route'
          ? 'En Punta Norte pueden quedarse un buen rato en el agua. Si prefieren hacer snorkel, el capitán elige el lugar según el clima y la visibilidad del día.'
          : 'Normalmente salimos de Cancún rumbo a Isla Mujeres. Pueden poner música, nadar en Punta Norte o simplemente descansar en cubierta. Si el clima ayuda, el capitán puede elegir un punto para hacer snorkel.',
      'We usually sail from Cancún to Isla Mujeres. You can play music, swim at Punta Norte or just stretch out on deck. If conditions allow, the captain can pick a snorkeling spot.',
    )
  if ((includes || (more && repeated === 'route')) && !food && !topic) {
    if (boat === 'belleza')
      add(
        'includes',
        'En el Belleza 65 ft van con tripulación y tienen audio Bluetooth, tapete de agua, toallas, chalecos, equipo de snorkel y 24 bebidas de cortesía. Si quieren comida a bordo, lo vemos aparte.',
        'Belleza 65 ft comes with a crew, Bluetooth audio, a floating mat, towels, life jackets, snorkeling gear and 24 complimentary drinks. Food can be discussed separately.',
      )
    else if (boat === 'hercules')
      add(
        'includes',
        'En el Hércules van con capitán y marinero. La ficha también incluye 24 aguas y 24 cervezas. El muelle se desglosa en la cotización.',
        'Hércules comes with a captain and deckhand, 24 waters and 24 beers. The dock fee is itemized in your quote.',
      )
    else if (boat === 'vv')
      add(
        'includes',
        'El V&V incluye tripulación y cabaña. El tobogán es opcional y se cotiza por separado.',
        'V&V includes the crew and a cabana. The slide is an optional extra.',
      )
    else
      add(
        'includes',
        'La renta incluye el yate privado y la tripulación. La comida, las bebidas, el combustible y los juguetes acuáticos dependen del yate y la ruta. Si ya viste uno que te gustó, dime cuál y te cuento qué trae.',
        'Your charter includes the private yacht and crew. Food, drinks, fuel and water toys vary by yacht and route. Do you have a boat in mind?',
      )
  }
  if (food && !(onboardTopics.bar && matches(/\b(llevar|traer|bring)\b/))) {
    if (matches(/\b(llevar|subir|traer|met\w*|bring|own|nuestra|mi propia)\b/))
      add(
        'food',
        'La política para subir comida o bebidas propias cambia según el yate. Conviene confirmar qué quieren llevar y si hay algún cargo antes de comprarlo.',
        'Rules for bringing your own food or drinks vary by yacht. It’s best to check the items and any fees before shopping.',
      )
    else
      add(
        'food',
        'Pueden comer a bordo y pedir opciones como fruta o una tabla para compartir. El menú y el costo se confirman al cotizar.',
        'You can eat on board. Fruit and sharing platters are options to ask about. The menu and cost depend on the boat and need confirmation.',
      )
  }
  if (
    matches(
      /\b(lluev\w*|lluvia|clima|tormenta|huracan|mal tiempo|mal mar|puerto cerrado|rain\w*|weather|storm)\b/,
    )
  )
    add(
      'weather',
      'Con mal tiempo, el capitán revisa las condiciones y las indicaciones de Capitanía. El recorrido puede cambiar. Si no se puede salir, el equipo revisa contigo las opciones de tu reserva.',
      'The captain checks sea conditions and port instructions. The route may change. If you can’t sail, our team will review the options for your booking.',
    )
  if (
    matches(
      /\b(ninos?|ninas?|bebes?|menores|hijos?|hijas?|children|kids?|bab(?:y|ies))\b/,
    )
  )
    add(
      'kids',
      'Para ir con peques, hay que contar a todos en el cupo y confirmar las edades y las tallas de los chalecos con la tripulación. ¿Qué edades tienen?',
      'For little ones we count everyone toward capacity and check ages and life jacket sizes with the crew. How old are the children?',
    )
  if (
    matches(
      /\b(no se nadar|no me gusta el mar|miedo al agua|no quiero nadar|sin nadar|can.t swim|cannot swim)\b/,
    )
  )
    add(
      'deck',
      'No tienes que meterte al agua. Puedes disfrutar el paisaje, la música y las fotos desde cubierta. Cuéntale al capitán cómo te sientes antes de salir.',
      'You don’t have to swim. You can enjoy the views, music and photos from the deck. Tell the captain how you feel before departure.',
    )
  if (
    matches(
      /\b(jet ?ski|moto(?:s)? (?:de agua|acuatica)|wave ?runner|tobogan|aquabanas|inflables?|water toys?)\b/,
    )
  )
    add(
      'toys',
      'Hay opciones como moto de agua o isla flotante. Dependen del yate y hay que confirmar disponibilidad y costo antes de contar con ellas.',
      'Options include jet skis and floating islands. Availability and cost depend on your yacht and need to be checked.',
    )
  if (
    matches(
      /\b(regadera|camarotes?|habitaciones?|cama|cocina|cabins?|aire acondicionado)\b/,
    )
  )
    add(
      'boat',
      'La distribución cambia bastante de un yate a otro. ' +
        (boat
          ? 'Prefiero que el equipo revise la ficha de ese yate para darte el dato exacto.'
          : '¿Qué yate estás viendo?'),
      'The layout varies by yacht. ' +
        (boat
          ? 'Our team can check the exact boat for you.'
          : 'Which yacht are you looking at?'),
    )
  if (
    matches(/\b(capitan|tripulacion|maneja|conduce|sailor|captain|crew)\b/) &&
    !onboardTopics.smoking &&
    topic !== 'helm' &&
    !isPrivate &&
    !includes
  )
    add(
      'crew',
      'Va un capitán con licencia y su tripulación. Ellos se encargan de navegar y pueden orientarles sobre las mejores paradas del día.',
      'A licensed captain and crew handle navigation and can suggest stops for the day.',
    )
  if (
    matches(/\b(musica|bocina|bluetooth|playlist|music|dj|speakers?)\b/) &&
    topic !== 'music' &&
    !activities &&
    !includes
  )
    add(
      'music',
      'Pueden armar una playlist para el paseo. El Belleza tiene audio Bluetooth. Si quieren DJ o equipo extra, primero hay que revisarlo con el yate.',
      'Bring a playlist. Belleza has Bluetooth audio. A DJ or additional sound equipment needs prior confirmation.',
    )
  if (
    matches(
      /\b(mareo|marear\w*|marea\w*|nervios\w*|me da miedo|me da cosa|nervous|seasick|anxious)\b/,
    )
  )
    add(
      'comfort',
      'Es muy normal tener dudas antes de salir. Podemos pensar en un recorrido tranquilo y comentar con el capitán cómo estará el mar ese día. ¿Te preocupa más el movimiento o meterte al agua?',
      'It’s understandable to feel that way. We can talk about a calmer route and check sea conditions with the captain. Are you worried about the motion or about swimming?',
    )
  if (matches(/\b(perros?|mascotas?|perrit\w*|gato|pets?|dogs?)\b/))
    add(
      'pets',
      'Cada yate tiene sus propias reglas para mascotas. Antes de hacer planes con tu acompañante, conviene que un asesor lo confirme con la tripulación.',
      'Each yacht has its own pet policy. An advisor can check with the crew before you make plans for your pet.',
    )
  if (
    matches(
      /\b(que (?:debo |tengo que |hay que |puedo )?llevar|que (?:me )?pongo|ropa|bloqueador|traje de bano|what (?:should i|to) (?:pack|wear|bring))\b/,
    ) &&
    !food &&
    !topic
  )
    add(
      'pack',
      'Yo llevaría traje de baño, ropa ligera, protector solar y una muda seca para el regreso. Una funda para proteger el celular te va a servir para las fotos.',
      'I’d pack a swimsuit, light clothes, sunscreen and something dry for the ride back. A waterproof phone pouch is handy for photos.',
    )
  if (
    matches(
      /\b(anticipo|transferencia|deposito|pagos?|pagar|reservar|reservacion|reembolso|cancel\w*|book(?:ing)?|payments?|deposit|refund)\b/,
    ) &&
    !topic
  )
    add(
      'book',
      'El equipo revisa el yate, la fecha y la hora contigo antes de acordar el itinerario, el pago y las condiciones de cancelación. Este chat no cobra ni aparta la fecha.',
      'Our team checks your yacht, date and departure time before agreeing on the itinerary, payment and cancellation terms. This chat doesn’t collect payments or hold dates.',
    )
  if (matches(/\b(decor\w*|pastel|cake|balloons|globos|sorpresa)\b/))
    add(
      'party',
      'Una idea bonita es dejar la sorpresa para cuando estén fondeados y puedan reunirse en cubierta. Hay que confirmar pastel, decoración y cualquier costo con el yate antes de organizarlo.',
      'A lovely moment for the surprise is when you’re anchored and everyone is together on deck. Cake, decorations and costs need checking with the boat first.',
    )
  if (!topic && !quote && !recommend) {
    if (
      (yes && repeated === 'sunset') ||
      matches(/\b(atardecer|puesta (?:del|de) sol|sunset)\b/)
    )
      add(
        'timing',
        'Entonces conviene pensar en una salida de tarde y dejar la última parte para ver caer el sol desde cubierta. Hay que revisar a qué hora se pone el sol ese día y confirmar el regreso con el capitán.',
        'I’d look at an afternoon departure and save the last stretch for sunset on deck. The timing depends on the date and the captain’s return schedule.',
      )
    else if (yes && repeated === 'occasion' && ctx.occasion === 'anniversary')
      add(
        'plan',
        'Entonces guardaría la sorpresa para un momento tranquilo en cubierta, con una canción que signifique algo para ustedes. ¿Te cuento una idea para el recorrido?',
        'I’d save the surprise for a quiet moment on deck with a song that means something to you both. Want an idea for the route?',
      )
    else if (
      matches(
        /\b(quien eres|como te llamas|eres (?:una? )?(?:bot|robot|real|humano|persona|ia)|who are you|your name|are you real|are you a bot)\b/,
      )
    )
      add(
        'identity',
        'Soy Mar, la asistente virtual de Blue Waves 🌊 Puedo ayudarte a imaginar el paseo, comparar yates o poner tu plan en manos de un asesor.',
        'I’m Mar, the virtual assistant at Blue Waves 🌊 I can help you plan a day on the water, compare yachts or connect you with our team.',
      )
    else if (
      matches(
        /\b(gracias|grx|thanks|thank you|te agradezco|adios|bye|hasta luego)\b/,
      )
    )
      add(
        'thanks',
        '¡Con gusto! 😊 Si se te ocurre otra duda, aquí estoy.',
        'You’re very welcome! 😊 I’m here if anything else comes to mind.',
      )
    else if (
      matches(
        /\b(me caes bien|que (?:linda|amable|buena onda)|eres (?:la mejor|genial|chida)|you.re (?:nice|sweet|great))\b/,
      )
    )
      add(
        'chat',
        '¡Qué lindo que me digas eso! 😊 Con esa buena vibra, ya me imagino el ambiente que van a armar a bordo.',
        'That’s sweet of you 😊 You sound like you’d bring great energy on board.',
      )
    else if (
      matches(
        /\b(soy de|somos de|vengo de|venimos de|estoy en cancun|ya (?:estoy|estamos) aqui|i.m from|we.re from|already here)\b/,
      )
    )
      add(
        'chat',
        '¡Qué gusto! ¿Ya conoces Isla Mujeres o sería tu primera vez por allá?',
        'Nice! Have you been to Isla Mujeres before or would this be your first visit?',
      )
    else if (
      matches(
        /\b(que te gusta|te gustan? (?:el mar|los barcos|los yates|nadar)|tu plan favorito|cual es tu favorito|y tu que harias|que harias tu|your favorite|do you like)\b/,
      )
    )
      add(
        'chat',
        'Mi plan favorito para recomendar es de esos sin prisa. Música al salir, un rato en el agua y volver con el cielo cambiando de color. ¿Tú eres más de nadar o de quedarte en cubierta?',
        'My favorite plan to suggest is a slow one. Music as you head out, a swim and a sky full of color on the way back. Would you rather swim or relax on deck?',
      )
    else if (
      matches(
        /\b(que me cuentas|que haces|en que andas|como va tu dia|que tal tu dia|y tu|what.s up|how.s your day)\b/,
      )
    )
      add(
        'chat',
        'Aquí, ayudando a imaginar días de playa y mar 😊 Si hoy pudieras escaparte a Cancún, ¿a quién te llevarías?',
        'Helping people dream up days on the water 😊 If you could escape to Cancún today, who would you bring?',
      )
    else if (
      matches(
        /\b(estoy cansad\w*|estresad\w*|necesito vacaciones|necesito desconectar|stress\w*|tired)\b/,
      )
    )
      add(
        'chat',
        'Suena a que te vendría bien un respiro. Yo me imagino el celular guardado, música bajita y un rato viendo el mar. ¿Así o te gusta más desconectar bailando?',
        'Sounds like you could use a break. I’m picturing phones away, soft music and time to watch the waves. Or is dancing more your way to switch off?',
      )
    else if (
      matches(
        /\b(como estas|como andas|que tal|que onda|que pedo|todo bien contigo|how are you|how.s it going)\b/,
      )
    )
      add(
        'hello',
        '¡Todo bien por acá! 😊 ¿Y tú, ya estás por Cancún o apenas estás buscando ideas?',
        'Doing great, thanks! 😊 Are you in Cancún already or just exploring ideas?',
      )
    else if (
      matches(
        /\b(hola+|holi+|buenas|buenos dias|buen dia|hello|hi|hey|good morning)\b/,
      ) &&
      !p &&
      !ctx.occasion
    )
      add(
        'hello',
        '¡Hola! Soy Mar, la asistente virtual de Blue Waves 🌊 ¿Ya traes un plan para el paseo o te cuento cómo es un día en el yate?',
        'Hi! I’m Mar, Blue Waves’ virtual assistant 🌊 Do you have a trip in mind or would you like a feel for a day on board?',
      )
    else if (yes && repeated === 'hello')
      add(
        'route',
        'Imagínate salir de Cancún con tu música, parar a nadar frente a Isla Mujeres y luego comer algo en cubierta. El yate es privado y ustedes deciden con el capitán cuánto quedarse en cada parada.',
        'Picture sailing out of Cancún with your favorite music, swimming near Isla Mujeres and enjoying lunch on deck. It’s private, and you set the pace with the captain.',
      )
    else if (
      matches(
        /\b(primera vez|no conozco|nunca he ido|nunca (?:he|hemos)|first time|solo (?:estoy )?(?:viendo|mirando)|curiosidad|just looking)\b/,
      )
    )
      add(
        'plan',
        'Si es tu primera vez, yo dejaría tiempo para disfrutar el yate sin llenar el día de paradas. ¿Te cuento cómo sería una salida a Isla Mujeres?',
        'For a first trip I’d leave time to enjoy the yacht between stops. Want to hear what a day at Isla Mujeres might look like?',
      )
    else if (
      matches(
        /\b(bien|muy bien|todo bien|excelente|genial|super|fine|great)\b/,
      ) &&
      repeated === 'hello'
    )
      add(
        'plan',
        '¡Qué bueno! ¿Te cuento cómo es el paseo a Isla Mujeres?',
        'Glad to hear it! Want a quick idea of the Isla Mujeres trip?',
      )
    else if (
      choice(occasions, s, undefined) &&
      !choice(moods, s, undefined) &&
      !/^\d+ (?:amigos|amigas|friends)$/.test(short)
    ) {
      if (ctx.occasion === 'birthday')
        add(
          'occasion',
          '¡Qué buen plan para celebrar! 🎂 Yo dejaría un rato para nadar y luego juntaría a todos en cubierta para las fotos. ¿Lo imaginan con música y fiesta o más tranquilo?',
          'A birthday on the water sounds lovely! 🎂 I’d save time for a swim and then gather everyone on deck for photos. A party or a more relaxed day?',
        )
      else if (ctx.occasion === 'anniversary')
        add(
          'occasion',
          'Para algo en pareja me iría por una salida de tarde, con tiempo para platicar y ver el atardecer desde cubierta si el horario lo permite. ¿Es una sorpresa?',
          'For two I’d suggest a quieter afternoon, with sunset on deck if the timing works. Is it a surprise?',
        )
      else
        add(
          'occasion',
          '¡Suena muy bien! ¿Se imaginan más un día de mar y descanso o un paseo con música y fiesta?',
          'Sounds good! Are you picturing a calm day on the water or more of a party?',
        )
    } else if (
      choice(moods, s, undefined) ||
      matches(/\b(atardecer|sunset)\b/)
    ) {
      if (ctx.mood === 'party')
        add(
          'plan',
          'Entonces yo llevaría una playlist de todos y dejaría un buen rato para disfrutar la cubierta cuando estén fondeados. ¿Quieren combinarlo con una parada para nadar?',
          'I’d make a shared playlist and leave time for the party on deck while anchored. Want to add a swim stop?',
        )
      else if (ctx.mood === 'water')
        add(
          'plan',
          'Para disfrutar el agua, Punta Norte es una buena parada. Si quieren snorkel, el capitán elige el punto según la visibilidad y el clima.',
          'Punta Norte is a good swim stop. For snorkeling, the captain chooses a spot based on visibility and weather.',
        )
      else
        add(
          'sunset',
          (ctx.occasion === 'birthday'
            ? 'Para ese cumple tranquilo, '
            : 'Para ir sin prisas, ') +
            'me quedaría más tiempo en Punta Norte y dejaría el regreso para descansar en cubierta. ¿Les gustaría ver el atardecer?',
          'I’d spend more time at Punta Norte and relax on deck on the way back. Would you like to catch the sunset?',
        )
    } else if (
      matches(
        /\b(en cubierta|quedarme (?:arriba|en el yate)|tomar el sol|disfrutar el paisaje|on deck|sunbathe)\b/,
      )
    )
      add(
        'deck',
        'Entonces dejaría tiempo para disfrutar la vista con tu música. Si van en grupo, unos pueden descansar en cubierta mientras otros nadan donde lo indique el capitán.',
        'I’d leave time for music and views. Some of you can relax on deck while others swim where the captain advises.',
      )
    else if (
      matches(
        /\b(jaja\w*|jeje\w*|haha\w*|lol|me encanta|me late|suena bien|que padre|que chido)\b/,
      )
    )
      add(
        'plan',
        '😊 ¡Me gusta ese plan! ¿Te cuento cómo podríamos organizar el recorrido?',
        '😊 Sounds like a plan! Want to talk through the route?',
      )
  }
  return { topic, text: parts.join('\n\n') }
}
