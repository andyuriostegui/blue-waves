// Only match conversational text here. Prices, guest counts and boat selection
// still use the original message. Keep policies separate from package inclusions.
const drinks =
  /\b(beber\w*|bebo|bebemos|beben|bever|vever|bebidas?|alcohol\w*|botellas?|cer[bv]ezas?|chelas?|chev[ae]s?|caguamas?|piste\w*|pisto|chupar|peda|tequila|mezcal|licor\w*|ron|vodka|whisk[ye]+|champan\w*|champa[gn]\w*|coctel\w*|copas?|tragos?|vino|barra libre|drink\w*|beers?|wine|liquor|booze|beverages?|byob|open bar)\b/
const drinking =
  /\b(tomar(?:me|nos|se)?|tomamos|tomo|toman|tomas)\b(?!\s+(?:(?:el|la|una?s?|mas)\s+)?(?:sol|foto\w*|video\w*|selfies?|ruta|yate|vuelo|taxi|tour|tiempo|decision|horas?|pastillas?|medic\w*)\b|\s+\d)/
const smoke = /\b(fum\w*|cigar\w*|tabaco|smok\w*|cigs?|cigarettes?|tobacco)\b/
const vape =
  /\b(vap(?:e\w*|o|os|ing)|bape\w*|cigar\w* electronic\w*|e cig\w*)\b/
const nonAlcoholic =
  /\b(aguas?(?: naturales?)? (?:para beber|embotelladas?|de beber)|agua potable|tomar agua|beber agua|aguas|sin alcohol|refrescos?|jugos?|botellas? de agua|non alcoholic|sodas?|bottled water|drinking water|soft drinks?)\b/
const own =
  /\b(llevar\w*|tra(?:er|igo|emos)|subir\w*|meter\w*|mias?|mios?|las tuyas|nuestr\w*|mi propia|por mi cuenta|descorche|byob|bring|own|corkage)\b/
const photos =
  /\b(fotos?|fotograf\w*|selfies?|videos?|grabar|pictures?|photos?|filmar|reels?|tiktoks?)\b/
const bathroom =
  /\b(banos?|wc|sanitarios?|inodoros?|hacer (?:del (?:uno|dos|1|2)|mis necesidades)|ir al servicio|orinar|pip[iy]|popo|cagar|caca|toilets?|restrooms?|bathrooms?|pee|poop)\b/
const inventory: Record<string, { name: string; bathrooms: number }> = {
  mavie: { name: 'Mavie', bathrooms: 2 },
  seafari: { name: 'Seafari', bathrooms: 2 },
  vive: { name: 'Vive', bathrooms: 3 },
  principe: { name: 'Príncipe', bathrooms: 2 },
}

type Add = (key: string, es: string, en: string) => void
export function onboard(
  input: string,
  boat: string | undefined,
  last: string | undefined,
  add: Add,
  aboutRecording = false,
) {
  const s = input
    // Keep the double letters in beer, bathroom, food and pool.
    .replace(/([a-z])\1{2,}/g, '$1')
    .replace(/[^a-z0-9&]+/g, ' ')
    .trim()
  const spec =
    boat && Object.hasOwn(inventory, boat) ? inventory[boat] : undefined
  const where =
    /^(?:y |and )?(?:que tal |que pasa |what about |ni |ni siquiera )?(?:si es |si estoy |en |on |in )?(?:(?:la|el|the) )?(?:afuera|fuera|exterior|aire libre|al aire libre|cubierta|proa|popa|terraza|arriba|abajo|afuera del yate|camarote|outside|inside|deck|bow|stern|por que|porque|why|ni tantito|ni poquito|solo uno)$/.test(
      s,
    )
  const repeatBoat =
    !!boat &&
    /^(?:(?:y|en|el|la|del|and|on|what about|the) )*(?:hercules|belleza|seafari|mavie|vive|principe|azimut|v&v|primer[oa]|segund[oa]|tercer[oa])(?: \d+ ?ft)?$/.test(
      s,
    )
  const vaping = vape.test(s) || (last === 'vape' && (where || repeatBoat))
  const smoking =
    smoke.test(
      s.replace(
        /(?:fum\w* (?:un )?)?cigar\w* electronic\w*|fum\w* (?:un |el )?vap\w*/g,
        '',
      ),
    ) ||
    (last === 'smoke' && (where || repeatBoat))
  const moreDrinks =
    last === 'drinks' &&
    (repeatBoat ||
      /^(?:y |and )?(?:puedo |podemos |si |can i )?(?:cuantas|cuales|que tipo|que marca|cuantas incluyen|mis propias|las mias|llevar las mias|llevar las nuestras|llevar las propias|llevar las mias a bordo|las mias puedo|y las mias|llevarlas|traerlas|vienen incluidas|estan incluidas|how many|which ones|bring my own|my own)$/.test(
        s,
      ))
  const soft = nonAlcoholic.test(s)
  const bar =
    moreDrinks ||
    drinks.test(s) ||
    (drinking.test(s) && !photos.test(s)) ||
    soft ||
    /\bdescorche\b/.test(s)
  const ownDrinks = bar && (own.test(s) || /\btraerlas\b/.test(s))
  const restroom =
    bathroom.test(s.replace(/(?:traje|ropa|toalla) de bano/g, '')) ||
    (last === 'restroom' && repeatBoat)
  if (smoking)
    add(
      'smoke',
      last === 'smoke' || where
        ? 'La regla aplica en todo el yate, también en la cubierta al aire libre. No se permite fumar a bordo.'
        : 'No, a bordo no se permite fumar, ni siquiera en cubierta.',
      'Smoking isn’t allowed anywhere on the yacht, including out on deck.',
    )
  if (vaping)
    add(
      'vape',
      last === 'vape' && where
        ? 'Tampoco tengo confirmación para usarlo en cubierta. Pregúntale al capitán antes de encenderlo.'
        : 'Lo del vape aún no está confirmado. Pregúntale al capitán antes de usarlo.',
      'I can’t confirm that vaping is allowed. Please check with the captain before using a vape, even on deck.',
    )
  if (bar) {
    if (/\b(que marca|que tipo de cerveza|which brand|what brand)\b/.test(s))
      add(
        'drinks',
        'No tengo la marca de las bebidas. Si tienes una favorita, conviene preguntar por ella antes de comprar más.',
        'The drink brands aren’t listed. If you have a favorite, check with the crew before buying extra.',
      )
    else if (ownDrinks)
      add(
        'drinks',
        'La política para llevar comida o bebidas propias cambia según el yate. Antes de comprar, conviene confirmar qué aceptan y si hay descorche.',
        'Bringing your own food or drinks depends on the yacht. Check what’s allowed and whether there’s a corkage fee before you buy anything.',
      )
    else if (/\b(barra libre|ilimitad\w*|open bar|unlimited)\b/.test(s))
      add(
        'drinks',
        'Las bebidas de cortesía son por cantidad. No tengo confirmada una barra libre.',
        'Complimentary drinks come in set quantities. An open bar isn’t confirmed.',
      )
    else if (
      /\b(menor(?:es)?|menor de edad|ninos?|underage|minors?|kids?)\b/.test(
        s,
      ) &&
      !soft
    )
      add(
        'drinks',
        'Las bebidas con alcohol son solo para adultos. Para los peques podemos revisar qué opciones sin alcohol incluye el yate.',
        'Alcohol is for adults only. We can check the non-alcoholic options for the kids.',
      )
    else if (
      /\b(tequila|mezcal|licor\w*|ron|vodka|whisk[ye]+|champan\w*|champa[gn]\w*|coctel\w*|vino|wine|liquor|cocktails?)\b/.test(
        s,
      )
    )
      add(
        'drinks',
        'Esa bebida no aparece como incluida en la información que tengo. Pueden pedir que la coticen aparte antes del paseo.',
        'I don’t see that drink listed as included. You can ask for a separate quote before the trip.',
      )
    else if (boat === 'belleza')
      add(
        'drinks',
        'El Belleza incluye 24 bebidas de cortesía para el grupo. La ficha no especifica cuáles son, así que falta confirmar qué opciones hay con y sin alcohol.',
        'Belleza includes 24 complimentary drinks for the group. The list doesn’t specify which are alcoholic or alcohol-free.',
      )
    else if (boat === 'hercules' || spec) {
      const name = spec?.name ?? 'Hércules'
      const water = spec ? '24 aguas y 24 refrescos' : '24 aguas'
      const waters = spec ? '24 waters and 24 soft drinks' : '24 waters'
      add(
        'drinks',
        soft
          ? 'En el ' + name + ' tienen ' + water + ' para compartir.'
          : 'Sí, el ' +
              name +
              ' incluye 24 cervezas para el grupo, además de ' +
              water +
              '.',
        soft
          ? name + ' includes ' + waters + ' for the group.'
          : name + ' includes 24 beers for the group, plus ' + waters + '.',
      )
    } else if (boat)
      add(
        'drinks',
        'En ese yate me falta confirmar la selección de bebidas. ¿Quieres saber qué viene incluido o si puedes llevar las tuyas?',
        'I don’t have the drink list for that yacht. Are you asking about included drinks or bringing your own?',
      )
    else
      add(
        'drinks',
        soft
          ? 'En el Mavie, por ejemplo, tienen 24 aguas y 24 refrescos para compartir. ¿Qué yate te gustó?'
          : 'Sí, en algunos yates pueden tomar alcohol. El Hércules, por ejemplo, incluye 24 cervezas y 24 aguas para el grupo. ¿Qué yate estás viendo?',
        soft
          ? 'Mavie, for example, includes 24 waters and 24 soft drinks. Which boat are you looking at?'
          : 'Yes, some yachts include alcoholic drinks. Hércules, for example, includes 24 beers and 24 waters for the group. Which boat are you looking at?',
      )
  }
  if (restroom)
    add(
      'restroom',
      spec
        ? 'El ' +
            spec.name +
            ' tiene ' +
            spec.bathrooms +
            ' baños completos a bordo.'
        : boat
          ? 'Me falta el dato de los baños de ese yate. Si es importante para el grupo, el Mavie tiene dos baños completos y el Vive tiene tres.'
          : 'Sí, hay yates con baño a bordo 😊 El Mavie tiene dos baños completos y el Vive tiene tres.',
      spec
        ? spec.name + ' has ' + spec.bathrooms + ' full bathrooms on board.'
        : 'Mavie has two full bathrooms and Vive has three. Bathroom layouts vary by yacht.',
    )
  if (
    (photos.test(s) ||
      /\b(mi camara|my camera|llevo (?:una )?camara|traer (?:una )?camara)\b/.test(
        s,
      )) &&
    !aboutRecording
  )
    add(
      'photos',
      'Para las fotos, yo aprovecharía cuando el yate esté fondeado. Pídele a la tripulación que te indique un buen lugar y pregunta antes de grabar a otras personas.',
      'For photos I’d wait until you’re anchored. Ask the crew for a good spot and get permission before filming other people.',
    )
  if (
    /\b(wi fi|wifi|internet|senal|datos moviles|cobertura|phone signal|cell service)\b/.test(
      s,
    ) ||
    (last === 'wifi' && repeatBoat)
  )
    add(
      'wifi',
      boat === 'vive'
        ? 'Sí, el Vive tiene wifi a bordo. Yo descargaría la playlist antes de salir, por si cambia la conexión durante el recorrido.'
        : 'El Vive tiene wifi a bordo. En los demás hay que revisar la ficha de cada yate. Yo descargaría la música antes de salir.',
      'Vive has Wi-Fi on board. For other boats it needs checking. I’d download your playlist before sailing.',
    )
  if (
    /\b(cargar (?:mi |el )?(?:cel\w*|telefono|movil)|cargador\w*|enchufes?|power bank|charge my phone|outlets?)\b/.test(
      s,
    )
  )
    add(
      'charger',
      'Llevaría una batería portátil para tener pila para las fotos. Los enchufes y puertos USB dependen del yate.',
      'I’d pack a power bank for photos. Outlets and USB ports vary by boat.',
    )
  if (
    /\b(dormir|siesta|echar\w* (?:un )?coyotito|pasar la noche|amanecer en|sleep|nap|overnight)\b/.test(
      s,
    )
  )
    add(
      'rest',
      'Para una siesta, el Mavie tiene dos camarotes. Si te refieres a pasar la noche, eso se revisa aparte del paseo por horas.',
      'For a nap, Mavie has two cabins. Staying overnight would need a separate check with the crew.',
    )
  if (
    /\b(tiburones?|delfines?|ballenas?|tortugas?|sirenas?|peces|sharks?|dolphins?|whales?|turtles?|mermaids?)\b/.test(
      s,
    )
  )
    add(
      'sea',
      /\b(sirenas?|mermaids?)\b/.test(s)
        ? 'A las sirenas las dejamos en los cuentos 😄 Para ver peces de verdad, pregunta al capitán si el día se presta para hacer snorkel.'
        : 'En el mar cada salida es distinta. No podemos asegurar qué animales van a ver. El capitán les puede recomendar una parada para observar peces si las condiciones lo permiten.',
      'Every day on the water is different. Wildlife sightings aren’t guaranteed. The captain can suggest a spot to see fish if conditions allow.',
    )
  if (/\b(pescar|pesca|fishing|fish off)\b/.test(s))
    add(
      'fishing',
      'Si quieren pescar, hay que elegir una salida que lo contemple. El paseo a Isla Mujeres por sí solo no asegura equipo ni servicio de pesca.',
      'If you’d like to fish, ask about a fishing trip. Fishing gear and service aren’t guaranteed on a regular cruise.',
    )
  if (/\b(bailar|bailamos|cantar|karaoke|perrear|dancing|dance|sing)\b/.test(s))
    add(
      'music',
      'Yo armaría una playlist entre todos y dejaría el baile para cuando estén fondeados. Si quieren karaoke, primero hay que revisar el equipo de sonido del yate.',
      'I’d make a shared playlist and save the dancing for when you’re anchored. Check the boat’s sound equipment first for karaoke.',
    )
  if (
    /\b(manejar|conducir|pilotear|agarrar el (?:volante|timon)|drive the boat|steer|take the wheel)\b/.test(
      s,
    )
  )
    add(
      'helm',
      'El capitán se encarga de navegar. Si te da curiosidad cómo funciona el timón, pregúntale cuando estén parados 😊',
      'The captain handles navigation. If you’re curious about the helm, ask for a quick explanation when the boat is stopped 😊',
    )
  if (
    /\b(por que (?:no se hunde|flota|flotan)|como flota|por que (?:el |un )?(?:barco|yate) flota|how does (?:it|a boat) float|why do boats float)\b/.test(
      s,
    )
  )
    add(
      'float',
      'Aunque pese mucho, el casco desplaza agua. Cuando el empuje del agua equilibra el peso del yate, flota. Es la misma idea que con una hielera vacía.',
      'The hull pushes water aside. When the water’s upward force balances the yacht’s weight, it floats. Think of an empty cooler.',
    )
  if (/\b(chistes?|hazme reir|tell me a joke|make me laugh)\b/.test(s))
    add(
      'joke',
      last === 'joke'
        ? '¿Qué le dijo una ola a la otra? Nada, solo la saludó 🌊'
        : '¿Qué hace un pez en el cine? ¡Nada, porque ya vio el tráiler! 😄',
      last === 'joke'
        ? 'What did one wave say to the other? Nothing, it just waved 🌊'
        : 'Why did the fish blush? It saw the ocean’s bottom 😄',
    )
  if (
    /\b(pregunta (?:tonta|ridicula|boba|rara|estupida)|me da pena preguntar|silly question|stupid question)\b/.test(
      s,
    ) &&
    !smoking &&
    !vaping &&
    !bar &&
    !restroom
  )
    add(
      'chat',
      'Pregunta con confianza 😊 ¿Qué te da curiosidad?',
      'Ask away 😊 What are you curious about?',
    )
  return { bar, smoking: smoking || vaping }
}
