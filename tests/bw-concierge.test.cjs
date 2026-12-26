const assert = require('node:assert/strict')
const {readFileSync} = require('node:fs')
const {createHmac,randomUUID} = require('node:crypto')
const {test} = require('node:test')
const ts = require('typescript')
const {resolve} = require('node:path')
const api = {}
const environment = {}
const pending = []
function moduleAt(file){
  const name=file.replace(/^@\//,'').replace(/^\.\//,'lib/')
  if(name==='next/server')return {after:fn=>pending.push(fn)}
  if(name.startsWith('node:'))return require(name)
  if(api[name])return api[name]
  const src=readFileSync(resolve(__dirname,'..',name+'.ts'),'utf8')
  const compiled=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
  const mod={exports:{}}
  new Function('exports','module','require','process','fetch',compiled)(mod.exports,mod,moduleAt,{env:environment},(...args)=>transport(...args))
  api[name]=mod.exports
  return mod.exports
}
let transport=()=>{throw Error('Network disabled')}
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
  assert.match(c.output,/40,700/)
  assert.match(c.output,/67,200/)
  assert.doesNotMatch(c.output,/Hércules/)
  assert.match((await talk('¿Hay disponibilidad?',c.context)).output,/asesor/)
  assert.match((await talk('Solo precio de Hércules para 12 personas, 6 horas, sin fecha')).output,/13,800/)
  assert.match((await talk('Hercules for 13 guests 6 hours')).output,/capacity/)
  assert.match((await talk('Seafari para 10 personas 6 horas')).output,/confirmar la tarifa/)
  assert.match((await talk('Belleza para 22 personas 8 horas')).output,/54,300/)
  assert.match((await talk('Hercules for 10 guests 4 hours')).output,/11,500/)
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
  Object.assign(environment,{WA_OPT_IN:'yes',WA_TEMPLATE:'blue_waves_nuevo_cliente',WA_SENDER:SITE_WHATSAPP_NUMBER})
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
