const assert = require('node:assert/strict')
const {readFileSync} = require('node:fs')
const {createHmac,randomUUID} = require('node:crypto')
const {test,beforeEach} = require('node:test')
const ts = require('typescript')
const {resolve} = require('node:path')
const api = {}
const environment = {}
const browser = {}
const pending = []
function moduleAt(file){
  const name=file.replace(/^@\//,'').replace(/^\.\//,'lib/')
  if(name==='next/server')return {after:fn=>pending.push(fn)}
  if(name.startsWith('node:'))return require(name)
  if(api[name])return api[name]
  const src=readFileSync(resolve(__dirname,'..',name+'.ts'),'utf8')
  const compiled=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
  const mod={exports:{}}
  new Function('exports','module','require','process','fetch','window',compiled)(mod.exports,mod,moduleAt,{env:environment},(...args)=>transport(...args),browser)
  api[name]=mod.exports
  return mod.exports
}
let transport=()=>{throw Error('Network disabled')}
beforeEach(()=>{
  for (const name of Object.keys(environment)) delete environment[name]
  pending.length=0
  transport=()=>{throw Error('Network disabled')}
})
const {respond}=moduleAt('lib/bw-concierge')
const meta=moduleAt('app/api/meta/route')
const chat=moduleAt('app/api/concierge/route')
const form=moduleAt('app/api/concierge/contacto/route')
const base='https://www.bluewavescancun.com.mx'
const request=(body,origin=base)=>new Request(base+'/api/concierge',{method:'POST',headers:{'content-type':'application/json',origin},body:JSON.stringify({sessionId:randomUUID(),...body})})
test('multi-turn Spanish and English, prices, limits and availability',async()=>{
  const talk=(text,ctx)=>respond(text,'TEST','web',ctx)
  const a=await talk('Cotizar un yate')
  assert.match(a.output,/personas/)
  const b=await talk('18',a.context)
  assert.match(b.output,/horas/)
  const c=await talk('6',b.context)
  assert.match(c.output,/21,600/)
  assert.match(c.output,/23,100/)
  assert.doesNotMatch(c.output,/Hércules/)
  assert.match((await talk('¿Hay disponibilidad?',c.context)).output,/asesor/)
  assert.match((await talk('Solo precio de Seafari para 12 personas, 6 horas, sin fecha')).output,/20,400/)
  assert.match((await talk('Hercules for 13 guests 6 hours')).output,/capacity/)
  assert.match((await talk('Hércules para 10 personas 6 horas')).output,/confirmar la tarifa/)
  assert.match((await talk('Belleza para 22 personas 8 horas')).output,/67,400/)
  assert.match((await talk('Mavie for 10 guests 4 hours')).output,/15,000/)
  assert.match((await talk('Vive para 18 personas 6 horas, presupuesto de 60 mil')).output,/superan/)
  assert.equal((await chat.POST(request({message:'hola'},'https://example.org'))).status,403)
  assert.equal((await chat.POST(request({message:'hola'}))).status,200)
})
test('CRM requires consent, preserves idempotency, no false success on error',async()=>{
  environment.NEXT_PUBLIC_SUPABASE_ANON_KEY='mock'
  const sessionId=randomUUID(),lead={sessionId,name:'Ana Ejemplo',phone:'+12025550123'}
  assert.equal((await form.POST(request(lead))).status,422)
  const saved=new Set()
  transport=(url,options)=>{
    assert.ok(url.endsWith('/rest/v1/leads'))
    const payload=JSON.parse(options.body)
    assert.ok(payload.followup_consent_at)
    assert.equal(payload.request_key,sessionId)
    if(saved.has(sessionId))return new Response(null,{status:409})
    saved.add(sessionId)
    return new Response(null,{status:201})
  }
  const post=()=>form.POST(request({...lead,consent:true}))
  assert.equal((await post()).status,201)
  assert.equal((await post()).status,409)
  assert.equal(pending.length,1)
  await pending.pop()()
  transport=()=>new Response(null,{status:500})
  assert.equal((await post()).status,503)
})
test('Meta accepts signed recent messages only. Duplicate delivery, echo and status are ignored',async()=>{
  Object.assign(environment,{BW_SUPABASE_SECRET:'mock',WA_PHONE_NUMBER_ID:'12345678',WA_TOKEN:'mock',IG_TOKEN:'mock',IG_USER_ID:'12345',META_APP_SECRET:'dummy',META_VERIFY_TOKEN:randomUUID()})
  const query=base+'/api/meta?hub.mode=subscribe&hub.verify_token='+environment.META_VERIFY_TOKEN+'&hub.challenge=425'
  assert.equal(await (await meta.GET(new Request(query))).text(),'425')
  assert.equal((await meta.GET(new Request(query+'x'))).status,403)
  const {extractEvents}=moduleAt('lib/bw-meta')
  const msg={from:'12025550123',id:'mid1',type:'text',timestamp:Math.floor(Date.now()/1000),text:{body:'hola'}}
  const raw=JSON.stringify({object:'whatsapp_business_account',entry:[{changes:[{field:'messages',value:{metadata:{phone_number_id:'12345678'},messages:[msg,{...msg,timestamp:0},{...msg,type:'image'}]}}]}]})
  const event={sender:{id:msg.from},recipient:{id:'12345'},message:{mid:'mid2',text:'Hola'},timestamp:Date.now()}
  const ig=extractEvents({object:'instagram',entry:[{id:'12345',messaging:[event,{...event,message:{...event.message,is_echo:true}}]}]})
  assert.equal(ig.length,1)
  const queue=new Map(),sends=[]
  transport=(url,options)=>{
    const body=JSON.parse(options.body)
    if(url.endsWith('/bw_enqueue')){
      assert.equal(body.p_events.length,1)
      for(const e of body.p_events)if(!queue.has(e.id))queue.set(e.id,{...e,id:1,channel:e.source,state:'pending'})
      return new Response(null,{status:204})
    }
    const job=[...queue.values()][0]
    if(url.endsWith('/bw_take'))return Response.json(job?.state==='pending'?job:null)
    if(url.endsWith('/bw_finish')){job.state=body.p_state;return Response.json(true)}
    assert.equal(job.state,'sending')
    assert.equal(body.to,msg.from)
    sends.push(body)
    return Response.json({messages:[{id:'ok'}]})
  }
  const sign='sha256='+createHmac('sha256',environment.META_APP_SECRET).update(raw).digest('hex')
  const post=s=>meta.POST(new Request(base+'/api/meta',{method:'POST',headers:{'x-hub-signature-256':s},body:raw}))
  assert.equal((await post('bad')).status,403)
  for(let i=0;i<2;i++){assert.equal((await post(sign)).status,200);await pending.pop()()}
  assert.equal(sends.length,1)
})
test('alert uses a separate number, no lead PII and no retry on uncertain send',async()=>{
  const {dispatch}=moduleAt('lib/bw-meta')
  const {SITE_WHATSAPP_NUMBER}=moduleAt('lib/site')
  Object.assign(environment,{BW_SUPABASE_SECRET:'mock',WA_PHONE_NUMBER_ID:'12345678',WA_TOKEN:'mock',WA_OPT_IN:'yes',WA_TEMPLATE:'blue_waves_nuevo_cliente',WA_SENDER:SITE_WHATSAPP_NUMBER})
  let count=0,state='pending'
  transport=(url,options)=>{
    const body=JSON.parse(options.body)
    if(url.endsWith('/bw_take'))return Response.json(state==='pending'?{id:1,created:new Date(),channel:'web'}:null)
    if(url.endsWith('/bw_finish')){state=body.p_state;return Response.json(true)}
    assert.equal(state,'sending')
    assert.equal(body.type,'template')
    assert.equal(body.to,SITE_WHATSAPP_NUMBER)
    assert.equal(body.template.components[0].parameters.length,2)
    count++
    throw Error('timeout')
  }
  await dispatch('aviso')
  assert.equal(count,0)
  environment.WA_SENDER='12025550124'
  await dispatch('aviso')
  await dispatch('aviso')
  assert.equal(count,1)
  assert.equal(state,'review')
})

function dialogue(locale='es'){
  let context
  return async text=>{
    const result = await respond(text,'TEST','web',context,locale)
    context=result.context
    return result
  }
}
test('Mar recalculates dock, extra fees and capacity on relative changes through the web route',async()=>{
  const {requestNotes}=moduleAt('lib/bw-concierge')
  let context
  const sessionId=randomUUID()
  const talk=async message=>{
    const res=await chat.POST(request({sessionId,message,context,locale:'es'}))
    assert.equal(res.status,200)
    const result=await res.json()
    context=result.context
    return result
  }
  assert.match((await talk('Belleza para veinte personas por seis horas')).output,/51,000/)
  const less=await talk('¿Y si vamos 3 menos?')
  assert.match(less.output,/17 personas por 6 horas.*50,400.*muelle \$3,400/s)
  assert.match(less.whatsappDraft,/Belleza 65ft · 17 personas · 6 horas/)
  assert.match(requestNotes(less.context),/17 pax · 6 h/)
  assert.match((await talk('se suman cinco más')).output,/22 personas.*55,400.*4,400.*4,000.*confirmación/s)
  assert.match((await talk('¿y por 8 horas?')).output,/67,400/)
  const over=await talk('se agregan 4 personas')
  assert.match(over.output,/máximo de 25.*26/)
  assert.doesNotMatch(over.output,/\$/)
  assert.match((await talk('se bajan dos')).output,/24 personas por 8 horas/)
})
test('Mar counts families once and keeps ages distinct from headcount',async()=>{
  for(const group of [
    'diez adultos y dos niños', '2 niñas + 10 adultos', '10 adultos y 2 niños de 5 y 8 años',
    '12 en total, 10 adultos y 2 niños', '10 adultos, un niño y una niña',
  ]){
    const q=await dialogue()('Belleza 6 horas para '+group)
    assert.equal(q.context.guests,12,group)
    assert.match(q.output,/49,400.*muelle \$2,400/s,group)
  }
  const talk=dialogue('en')
  assert.match((await talk('Belleza for 10 adults and 2 kids, six hours')).output,/12 guests.*49,400/s)
  assert.match((await talk('two more guests')).output,/14 guests.*49,800/s)
  assert.match((await talk('one fewer guest')).output,/13 guests.*49,600/s)
  assert.equal((await talk('Can kids come?')).context.topic,'kids')
  const ages=await talk('5 and 8')
  assert.equal(ages.context.guests,13)
  assert.equal(ages.context.topic,'plan')
})
test('Changes to duration and group preserve a single recommendation',async()=>{
  const talk=dialogue()
  await talk('somos 20')
  assert.match((await talk('qué me recomiendas?')).output,/Belleza.*51,000/s)
  const changed=await talk('¿Y si somos tres menos por 8 horas?')
  assert.match(changed.output,/17 personas por 8 horas.*Belleza.*62,400/s)
  assert.match((await talk('se suman 2')).output,/19 personas por 8 horas.*Belleza.*62,800/s)
})
test('Unclear and invalid changes ask for a total without reusing the previous group',async()=>{
  const talk=dialogue()
  assert.equal((await talk('se suman 2 personas')).context.topic,'guests')
  await talk('Belleza para 12 personas por 6 horas')
  for(const msg of ['somos 12 menos','14 en total, 10 adultos y 2 niños','10 adultos y niños']){
    const r=await talk(msg)
    assert.equal(r.context.guests,undefined,msg)
    assert.match(r.output,/en total/,msg)
    assert.doesNotMatch(r.output+r.whatsappDraft,/\$|12 personas/,msg)
    assert.match((await talk('12')).output,/49,400/)
  }
  assert.equal((await talk('¿y si llevamos 2 bebidas más?')).context.guests,12)
  assert.equal((await talk('empezar de nuevo')).context.guests,undefined)
})
test('Mar recommends instead of looping and remembers the group and yacht across questions',async()=>{
  const talk=dialogue()
  await talk('Cotizar un yate')
  await talk('20')
  const rec=await talk('que me recomiendas?')
  assert.match(rec.output,/Belleza.*6 horas/)
  assert.match(rec.output,/\$51,000.*\$2,550/)
  assert.doesNotMatch(rec.output,/Cuántas horas/)
  assert.equal(rec.open,false)
  const privacy=await talk('oye es privado? que hacen en el yate?')
  assert.match(privacy.output,/solo para ustedes/)
  assert.match(privacy.output,/Isla Mujeres/)
  assert.equal(privacy.open,false)
  const longer=await talk('¿Y por ocho horas?')
  assert.match(longer.output,/63,000/)
  assert.match((await talk('¿Cuánto es el muelle?')).output,/4,000/)
  assert.match((await talk('¿Y qué incluye?')).output,/tapete.*24 bebidas/)
  assert.match((await talk('¿y si llueve?')).output,/capitán/)
  assert.match((await talk('¿hay disponibilidad?')).output,/asesor/)
  assert.match((await talk('muchas gracias')).output,/gusto/)
  assert.match((await talk('¿y si somos dieciocho personas por seis horas?')).output,/21,600/)
  const reset=await talk('empezar de nuevo')
  assert.equal(reset.context.guests,undefined)
  assert.equal(reset.context.focus,undefined)
})
test('Mar chats without requiring a quote, remembers the occasion and handles safety concerns',async()=>{
  const talk=dialogue()
  assert.match((await talk('¿eres real?')).output,/virtual/)
  assert.match((await talk('qué onda cómo estás')).output,/Cancún/)
  assert.match((await talk('es mi cumple')).output,/celebrar/)
  assert.match((await talk('algo más tranquilo')).output,/cumple tranquilo/)
  assert.match((await talk('sí')).output,/tarde/)
  assert.match((await talk('No sé nadar')).output,/cubierta/)
  assert.match((await talk('somos veinte')).output,/Belleza/)
  assert.match((await talk('¿y tú qué me recomiendas?')).output,/51,000/)
  assert.match((await talk('¿puedo llevar mis chelas?')).output,/política/)
  const kids=dialogue()
  await kids('¿pueden ir niños?')
  assert.equal((await kids('5 y 8')).context.guests,undefined)
  const a=await kids('20 personas fiesta de cumpleaños')
  assert.equal(a.context.occasion,'birthday')
  assert.equal(a.context.mood,'party')
  assert.equal(a.context.guests,20)
})
test('English, capacity and changing choices',async()=>{
  const talk=dialogue('en')
  assert.match((await talk('Is the yacht private?')).output,/all yours/)
  assert.match((await talk('tell me more')).output,/Isla Mujeres/)
  assert.match((await talk('Hercules for twenty guests six hours')).output,/capacity/)
  assert.match((await talk('yes')).output,/Belleza.*6 hours/)
  assert.match((await talk('yes')).output,/63,000/)
  assert.match((await talk('per person?')).output,/3,150/)
})
test('optional device model never downloads or alters the fallback on unsafe text or errors',async()=>{
  const {localAnswer}=moduleAt('lib/bw-local')
  const fallback='Cuéntame más de tu plan.'
  let created=0,closed=0,answer='Suena rico ese plan en el mar. ¿Qué canción llevarías?'
  const call=(msg='qué me cuentas')=>localAnswer(msg,fallback,[{role:'user',text:'customer@example.com'}],false)
  assert.equal(await call(),fallback)
  browser.LanguageModel={availability:async()=>'downloadable',create:async()=>{
    created++
    return {prompt:async input=>{assert.doesNotMatch(input,/@example/);return answer},destroy:()=>closed++}
  }}
  assert.equal(await call(),fallback)
  assert.equal(created,0)
  browser.LanguageModel.availability=async()=>'available'
  assert.equal(await call('usuario@example.org'),fallback)
  assert.equal(await call('55 5555 5555'),fallback)
  assert.equal(created,0)
  assert.equal(await call(),answer)
  for (answer of ['Reservación confirmada.','El total es $45','Aquí tienes https://example.org','Tienes una promoción gratis'])assert.equal(await call(),fallback)
  assert.equal(closed,5)
  browser.LanguageModel.create=async()=>{throw Error('unsupported')}
  assert.equal(await call(),fallback)
  delete browser.LanguageModel
})

test('fleet requests recover from a missing tariff, including the exact typo from chat',async()=>{
  for(const message of ['que otras embaecaciones tienes?', '¿qué otras embarcaciones tienes?', 'y qué otros barcos manejan', '¿qué más tienes?', 'otros yates', 'otras', 'sí']){
    const talk=dialogue()
    const first=await talk('Hércules para 12 personas por 6 horas')
    assert.match(first.output,/confirmar la tarifa/)
    const other=await talk(message)
    assert.match(other.output,/Venus.*17,400/)
    assert.match(other.output,/Dejavu/)
    assert.doesNotMatch(other.output,/asesor|seguimiento|Hércules/)
    assert.equal(other.context.guests,12)
    assert.equal(other.context.hours,6)
    assert.equal(other.open,false)
    assert.equal(other.showFleet,true)
    assert.equal((await talk('la segunda')).context.yacht,'dejavu')
    assert.equal((await talk('y el primero?')).context.yacht,'venus')
    const more=await talk('otras opciones')
    assert.doesNotMatch(more.output,/Venus|Dejavu|Mavie/)
    assert.match(more.output,/Venezia/)
  }
})
test('browsing with no dates and after unknown, no looping or invented availability',async()=>{
  const r=await respond('que otras embaecaciones tienes?','x','web',{topic:'unknown'})
  assert.match(r.output,/Seafari.*15/)
  assert.match(r.output,/Cuántos/)
  assert.doesNotMatch(r.output,/asesor|horas|disponible/)
  const talk=dialogue()
  await talk('Qué yates tienen para 20 personas?')
  const quote=await talk('sí')
  assert.match(quote.output,/51,000/)
  assert.match(quote.output,/89,000/)
  assert.doesNotMatch(quote.output,/Hércules|Mavie/)
  for(let i=0;i<8;i++){
    const next=await talk('¿qué otras opciones hay?')
    if(next.context.topic==='repeatfleet'){
      assert.match(next.output,/Ya vimos/)
      break
    }
    assert.ok(i<7)
  }
  assert.match((await talk('si')).output,/Dejavu.*26,500/)
  assert.match((await talk('¿qué incluyen los yates?')).output,/tripulación/)
  assert.match((await talk('¿qué otras bebidas puedo llevar?')).output,/política/)
  const en=dialogue('en')
  await en('Hercules for 10 guests 6 hours')
  assert.match((await en('What other boats do you have?')).output,/Venus.*17,000/)
})
test('unsupported duration gives boats by capacity and waits before changing hours',async()=>{
  const talk=dialogue()
  await talk('Belleza para 20 personas por 7 horas')
  const options=await talk('que otras embaecaciones tienes?')
  assert.match(options.output,/Vive/)
  assert.doesNotMatch(options.output,/Belleza|Hércules|Mavie|\$/)
  assert.equal(options.context.hours,7)
  const accepted=await talk('sí')
  assert.match(accepted.output,/89,000/)
  assert.doesNotMatch(accepted.output,/Belleza/)
  assert.equal(accepted.context.hours,6)
  const reset=await talk('otro viaje')
  assert.deepEqual(reset.context.seen,[])
  assert.deepEqual(reset.context.listed,[])
})

test('WhatsApp handoff uses the published number and an editable, limited trip summary',async()=>{
  const {getWhatsAppUrl,SITE_WHATSAPP_LABEL}=moduleAt('lib/site')
  const talk=dialogue()
  const q=await talk('Mavie para 12 personas 6 horas presupuesto de 50 mil')
  assert.equal(q.showWhatsApp,false)
  for(const message of ['¿Hay disponibilidad?', 'pedir seguimiento','quiero un asesor','dame tu wasap','quiero reservar','mi correo es guest@example.com y mi numero 5551234567']){
    const j=await talk(message)
    assert.equal(j.showWhatsApp,true)
    assert.equal(j.open,false)
    assert.ok(j.output.endsWith(SITE_WHATSAPP_LABEL))
    assert.match(j.output,/Déjanos un mensaje aquí/)
    assert.doesNotMatch(j.output,/Pedir seguimiento/)
    const url=new URL(getWhatsAppUrl(j.whatsappDraft))
    assert.equal(url.origin,'https://wa.me')
    assert.equal(url.pathname,'/5219993388888')
    assert.match(url.searchParams.get('text'),/Mavie.*12 personas.*6 horas/)
    assert.doesNotMatch(decodeURIComponent(url.href), /guest@|5551234567|50,000|TEST|lead|token/)
  }
  const en=await dialogue()('How do I contact an advisor?')
  assert.match(en.output,/Send us a message here/)
  assert.match(en.whatsappDraft,/Hi Blue Waves/)
  const other=await respond('necesito un asesor','TEST','instagram',{})
  assert.match(other.output,/CONTACTO/)
  assert.equal(other.showWhatsApp,false)
  assert.equal(other.whatsappDraft,undefined)
  const cleared=await talk('empezar de nuevo')
  assert.doesNotMatch(cleared.whatsappDraft,/Mavie|12 personas/)
})

test('Mar answers the screenshot in order, even after a handoff, without losing the quote',async()=>{
  const talk=dialogue()
  await talk('Mavie para 12 personas 6 horas')
  await talk('¿está disponible?')
  for(const [line,rule] of [
    ['se puede beber?',/24 cervezas.*24 aguas/],
    ['fumar?',/no se permite fumar/i],
    ['y afuera?',/cubierta/],
    ['¿y vapear?',/no está confirmado.*capitán/],
    ['y qué tal en cubierta?',/Tampoco.*capitán/],
    ['¿y un cigarro electrónico?',/vape.*capitán/],
  ]){
    const r=await talk(line)
    assert.match(r.output,rule)
    assert.equal(r.showWhatsApp,false)
    assert.equal(r.open,false)
    assert.equal(r.context.yacht,'mavie')
    assert.equal(r.context.guests,12)
    assert.equal(r.context.hours,6)
  }
  assert.match((await talk('y cuánto me sale?')).output,/17,400/)
  assert.ok((await talk('dame el whatsapp')).showWhatsApp)
})

test('Boat-specific drinks, slang, outside drinks, policies and short follow-ups',async()=>{
  const talk=dialogue()
  assert.match((await talk('se puede beber?')).output,/Hércules.*24 cervezas/)
  const b=await talk('¿y en el Belleza?')
  assert.match(b.output,/24 bebidas/)
  assert.doesNotMatch(b.output,/cerveza/)
  assert.match((await talk('¿y en el Mavie?')).output,/Mavie.*24 cervezas/)
  assert.match((await talk('puedo llevar las mías?')).output,/descorche/)
  assert.match((await talk('hay barra libre?')).output,/No tengo confirmada/)
  assert.match((await talk('incluye tequila?')).output,/no aparece como incluida/)
  for(const question of ['se puede tomar?', 'pistear?', '¿se puede beber alcohol?', 'y unas chelas?', 'cervezas?', 'cheves?']){
    const r=await talk(question)
    assert.match(r.output,/24 cervezas/)
    assert.doesNotMatch(r.output,/asesor|WhatsApp|comer/)
  }
  const both=await talk('se puede beber y fumar?')
  assert.match(both.output,/24 cervezas/)
  assert.match(both.output,/no se permite fumar/)
  assert.match((await talk('fumar vape?')).output,/no está confirmado/)
  assert.match((await talk('¿y si llevo a mi bebé?')).output,/peques/)
})

test('Onboard questions and playful conversation avoid irrelevant pricing and transfers',async()=>{
  const talk=dialogue()
  for(const [line,rule] of [
    ['Tengo una pregunta tonta',/confianza/],
    ['¿dónde hago pipí?',/baño/],
    ['y en el vive?',/3 baños/],
    ['tiene wifi?',/Vive tiene wifi/],
    ['puedo cargar el teléfono?',/batería/],
    ['¿puedo tomar fotos?',/fotos/],
    ['¿me puedo dormir?',/siesta/],
    ['¿se ven sirenas?',/cuentos/],
    ['¿qué llevo? traje de baño?',/ropa ligera/],
    ['¿cómo flota un yate?',/empuje/],
    ['cuéntame un chiste',/pez/],
    ['otro chiste',/ola/],
  ]){
    const result=await talk(line)
    assert.match(result.output,rule)
    assert.doesNotMatch(result.output,/seguimiento|asesor|cervezas|MXN/)
    assert.equal(result.showWhatsApp,false)
  }
})

test('English questions about drinks and smoking also work in sequence',async()=>{
  const talk=dialogue('en')
  assert.match((await talk('Can we drink?')).output,/24 beers/)
  assert.match((await talk('And bring my own?')).output,/corkage/)
  assert.match((await talk('Smoking?')).output,/isn’t allowed/)
  assert.match((await talk('And on deck?')).output,/isn’t allowed/)
  assert.match((await talk('Vaping?')).output,/check with the captain/)
  assert.match((await talk('Can I take photos?')).output,/photos/)
  assert.match((await talk('Does Mavie have a bathroom?')).output,/2 full bathrooms/)
  assert.match((await talk('any beer?')).output,/24 beers/)
})

test('discretion screenshot, corrections, follow-ups, and a return to the quote',async()=>{
  const talk=dialogue()
  await talk('Mavie para 12 personas por 6 horas')
  const first=await talk('es todo con discresion?')
  assert.match(first.output,/privado.*capitán.*fotos/)
  const next=await talk('discrecion')
  assert.match(next.output,/no puedo garantizar/i)
  assert.notEqual(first.output,next.output)
  for(const r of [first,next]){
    assert.equal(r.open,false)
    assert.equal(r.showWhatsApp,false)
    assert.doesNotMatch(r.output,/perdí|asesor|WhatsApp/)
    assert.equal(r.context.guests,12)
    assert.equal(r.context.yacht,'mavie')
    assert.equal(r.context.hours,6)
  }
  assert.match((await talk('¿Y las fotos?')).output,/no salir en fotos/)
  assert.match((await talk('y ustedes las suben?')).output,/no suba/)
  assert.match((await talk('¿cómo se lo pido?')).output,/Preferimos/)
  assert.match((await talk('¿y el capitán?')).output,/siguen a bordo/)
  assert.match((await talk('¿y cuánto era por persona?')).output,/1,450/)
})

test('indirect questions are not promises, marketing advice or CRM notes',async()=>{
  for (const q of ['discreción','son disretos?', 'con discreccion?', 'es confidencial?', 'privacidd?']){
    const r=await dialogue()(q)
    assert.match(r.output,/paseo es privado/)
  }
  const talk=dialogue()
  assert.match((await talk('¿Lo que pasa en el yate se queda en el yate?')).output,/no puedo garantizar/)
  const sensitive=await talk('¿si voy con alguien se entera mi pareja?')
  assert.match(sensitive.output,/No puedo prometer/)
  assert.doesNotMatch(JSON.stringify(sensitive.context)+sensitive.whatsappDraft,/pareja|anniversary|alguien|privado|entera/i)
  assert.match((await talk('sí')).output,/Preferimos/)
  assert.match((await talk('no quiero que me graben ni suban fotos')).output,/tripulación|equipo/)
  assert.match((await talk('¿yo puedo tomar fotos?')).output,/fondeado/)
  assert.match((await talk('¿hay cámaras?')).output,/No tengo confirmado/)
  assert.match((await talk('¿si es privado el capitán se baja?')).output,/siguen a bordo/)
  assert.match((await talk('entonces podemos hacer lo que queramos?')).output,/reglas/)
  assert.match((await talk('¿se puede fumar si nadie se entera?')).output,/no se permite fumar/i)
  assert.match((await talk('pero aunque sea privado?')).output,/no se permite fumar/i)
  assert.match((await talk('y si no tomo me descuentan?')).output,/No tengo un descuento/)
  assert.match((await talk('si ya pagué ya quedó reservado?')).output,/revisar la reserva/)
})

test('English follow-ups, new trips and unrelated questions do not inherit old assumptions',async()=>{
  const talk=dialogue()
  assert.match((await talk('Do you guarantee discretion?')).output,/can’t guarantee/)
  assert.match((await talk('Do you post photos?')).output,/not to post/)
  assert.match((await talk('What about the crew?')).output,/stay on board/)
  assert.match((await talk('any cameras?')).output,/don’t know/)
  assert.match((await talk('es privado?')).output,/solo para ustedes/)
  await talk('empezar de nuevo')
  assert.match((await talk('fotos?')).output,/fondeado/)
  assert.match((await talk('¿Quién se queda en el yate con nosotros?')).output,/tripulación/)
})

test('public rates use the same source with and without CRM credentials',async()=>{
  const {publicFleet, publicQuote, galleryRate}=moduleAt('lib/bw-prices')
  assert.equal(publicFleet.length,28)
  assert.equal(new Set(publicFleet.map(v=>v.code)).size,28)
  assert.equal(publicFleet.reduce((n,v)=>n+Object.keys(v.rates).length,0),79)
  for(const v of publicFleet){
    assert.equal(galleryRate({name:v.title})?.code,v.code)
    assert.equal(publicQuote(v,v.max+1,6),null)
    assert.equal(publicQuote(v,0,6),null)
    assert.equal(publicQuote(v,2.5,6),null)
    assert.equal(publicQuote(v,1,7),null)
    for(const [h,amount] of Object.entries(v.rates)){
      for(const n of [1,v.included,v.max]){
        const q=publicQuote(v,n,Number(h))
        assert.equal(q.rent,amount)
        assert.equal(q.dock,n*v.dockFee)
        assert.equal(q.extras,Math.max(0,n-v.included)*v.extraFee)
        assert.equal(q.total,v.currency==='USD'?null:q.rent+q.dock+q.extras)
      }
    }
  }
  for(const name of ['Miami Mistress','Azimut','Sunseeker san remo','Ziba','Hércules']){
    assert.equal(galleryRate({name}),undefined)
  }
  assert.equal(galleryRate({name:'Belleza',size:'60Ft'}),undefined)
  assert.equal(galleryRate({name:'Golden Sun Azimut',size:'58Ft'}).code,'golden')
  assert.equal(galleryRate({name:'Pershing 5x Principe',size:'56Ft'}).code,'principe')
  environment.BW_SUPABASE_SECRET='mock'
  for (const [msg,expected] of [
    ['Príncipe para 12 personas 6 horas',/45,400.*muelle .*2,400.*extras .*3,000/s],
    ['Comaye para 12 personas 6 horas',/25,400.*muelle .*2,400/s],
    ['Belleza para 12 personas 6 horas',/49,400/],
    ['Vive para 18 personas 6 horas',/84,600/],
    ['V&V para 16 personas 6 horas',/125,200/],
    ['Atlantido para 12 personas 6 horas',/37,000/],
    ['Beluga para 12 personas 4 horas',/confirmar la tarifa/],
    ['Ziba para 12 personas 6 horas',/confirmar la tarifa/],
    ['Privacy para 21 personas 6 horas',/6,000 USD.*5,250 MXN.*2,000 MXN/],
    ['Viva la Vida for 10 guests 6 hours',/11,250 USD.*2,500 MXN/],
    ['Ave Stella Maris para 10 personas 4 horas',/2,500 USD.*2,500 MXN/],
  ]) assert.match((await respond(msg,'x','web',{})).output,expected,msg)
})

test('Base rates are available before giving group size, and a conflicting size needs confirmation',async()=>{
  const talk=dialogue()
  const first=await talk('¿Cuánto cuesta el Seafari por 6 horas?')
  assert.match(first.output,/6 h · \$18,000 MXN.*\$200 MXN de muelle/s)
  assert.equal(first.context.guests,undefined)
  assert.match((await talk('12')).output,/20,400/)
  const costs=await dialogue()('Precios de Belleza')
  assert.match(costs.output,/42,000.*47,000.*59,000/s)
  const wrong=await dialogue()('Precio de Belleza 60ft para 12 personas 6 horas')
  assert.match(wrong.output,/65ft.*60 pies.*confirmar/)
  assert.doesNotMatch(wrong.output,/\$/)
  assert.doesNotMatch(wrong.whatsappDraft,/65ft/)
  assert.match((await dialogue()('precio del Azimut para 10 personas 6 horas')).output,/confirmar la tarifa/)
  const {galleryCapacity}=moduleAt('lib/bw-prices')
  assert.equal(galleryCapacity({name:'Seafari',size:'50ft',capacity:'4'}),undefined)
  assert.equal(galleryCapacity({name:'Seafari',size:'50ft',capacity:'15'}),15)
  assert.equal(galleryCapacity({name:'Belleza',size:'60ft',capacity:15}),15)
})
test('Mar returns each public duration and currency by boat name',async()=>{
  const privacy=await respond('Do we have privacy on the boat for 10 guests?', 'TEST', 'web', {})
  assert.notEqual(privacy.context.yacht,'privacy')
  assert.doesNotMatch(privacy.output,/USD/)
  const {publicFleet, publicQuote}=moduleAt('lib/bw-prices')
  const money=value=>'$'+value.toLocaleString('en-US')
  for(const v of publicFleet){
    for(const h of [4,6,8]){
      const msg=`Precio del yate ${v.title} para ${v.included} personas por ${h} horas`
      const {output, context}=await respond(msg,'TEST','web',{})
      assert.equal(context.yacht,v.code,msg)
      const q=publicQuote(v,v.included,h)
      if(!q){
        assert.match(output,/confirmar la tarifa/,msg)
        assert.doesNotMatch(output,/\$/)
        continue
      }
      assert.ok(output.includes(money(q.rent)),msg+' '+output)
      assert.ok(output.includes(money(q.dock)),msg+' '+output)
      if(q.total!==null) assert.ok(output.includes(money(q.total)+' MXN'),msg)
      else assert.ok(output.includes(money(q.rent)+' USD'),msg)
    }
  }
})
