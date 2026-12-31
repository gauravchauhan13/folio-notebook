import {system,studyPrompt,unsafe} from './guard.mjs'
import {openDB} from 'idb'
import {client} from './authClient'

export type Provider='excerpts'|'gemini'|'ollama'|'openai'|'claude'|'chatgptWeb'|'claudeWeb'|'geminiWeb'|'perplexityWeb'|'mistralWeb'
export const webChats={perplexityWeb:'https://www.perplexity.ai/',mistralWeb:'https://chat.mistral.ai/',chatgptWeb:'https://chatgpt.com/',claudeWeb:'https://claude.ai/new',geminiWeb:'https://gemini.google.com/app'}
export const keyLinks={gemini:'https://aistudio.google.com/apikey',openai:'https://platform.openai.com/api-keys',claude:'https://platform.claude.com/settings/keys'}
export const usesKey=(p:Provider):p is keyof typeof keyLinks=>Object.hasOwn(keyLinks,p)
export const isWeb=(p:Provider):p is keyof typeof webChats=>Object.hasOwn(webChats,p)
export type Settings={provider:Provider,model:string}
type Saved=Settings&{secret?:{key:CryptoKey,iv:Uint8Array<ArrayBuffer>,value:ArrayBuffer}}
export const defaults={perplexityWeb:'',mistralWeb:'',excerpts:'',gemini:'gemini-3.1-flash-lite',ollama:'llama3.2',openai:'gpt-5-mini',claude:'claude-haiku-4-5',chatgptWeb:'',claudeWeb:'',geminiWeb:''}
export const names={perplexityWeb:'Perplexity',mistralWeb:'Le Chat',excerpts:'Source excerpts',gemini:'Gemini',ollama:'Local LLM · Ollama',openai:'OpenAI',claude:'Claude',chatgptWeb:'ChatGPT',claudeWeb:'Claude',geminiWeb:'Gemini'}
const db=()=>openDB('folio-answer-settings',1,{upgrade(store){store.createObjectStore('accounts')}})
export async function currentAccount(){
  try{return (await client?.auth.getSession())?.data.session?.user.id}catch{return undefined}
}
export function guestProvider():Provider{
  const provider=sessionStorage.getItem('folio-chat-choice') as Provider
  return isWeb(provider)||provider==='ollama'?provider:'excerpts'
}
export function guestSettings():Settings{
  return {provider:guestProvider(),model:sessionStorage.getItem('folio-local-model')||defaults.ollama}
}
const validModel=/^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,99}$/
export async function installedModels():Promise<string[]>{
  const response=await fetch('http://127.0.0.1:11434/api/tags',{signal:AbortSignal.timeout(5000),redirect:'error',cache:'no-store'})
  if(!response.ok)throw Error('Ollama unavailable')
  const {models}=await response.json()
  return models.filter((m:{name:string,remote_host?:string})=>!m.remote_host&&typeof m.name==='string'&&validModel.test(m.name)).map((m:{name:string})=>m.name)
}
export function saveGuest(provider:Provider,model:string){
  if(provider==='ollama'){
    if(!validModel.test(model))throw Error('Enter a valid model name.')
    sessionStorage.setItem('folio-local-model',model)
  }
  if(isWeb(provider)||provider==='ollama')sessionStorage.setItem('folio-chat-choice',provider)
  else sessionStorage.removeItem('folio-chat-choice')
  window.dispatchEvent(new Event('folio-answer-settings'))
}
export async function settingsFor(id:string):Promise<Saved>{
  return (await (await db()).get('accounts',id))||{provider:'excerpts',model:''}
}
export async function saveSettings(id:string,settings:Settings,apiKey:string){
  if(id!==await currentAccount())throw Error('Sign in again before saving.')
  const entry:Saved={...settings}
  const store=await db()
  if(entry.provider==='excerpts'){
    await store.delete('accounts',id)
  }else{
    if(!isWeb(entry.provider)&&!validModel.test(entry.model))throw Error('Enter a valid model name.')
    if(usesKey(entry.provider)){
      if(entry.provider==='gemini'&&!/^gemini-[a-z0-9.-]+$/.test(entry.model))throw Error('Enter a Gemini model ID.')
      if(!apiKey){
        const previous=await settingsFor(id)
        if(previous.provider===entry.provider)entry.secret=previous.secret
      }
      else{
        if(/\s/.test(apiKey)||apiKey.length>256)throw Error('Check your API key.')
        if((entry.provider==='claude'&&!apiKey.startsWith('sk-ant-'))||(entry.provider==='openai'&&(!apiKey.startsWith('sk-')||apiKey.startsWith('sk-ant-')))||(entry.provider==='gemini'&&apiKey.startsWith('sk-')))throw Error('Check the key and provider.')
        const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt'])
        const iv=crypto.getRandomValues(new Uint8Array(12))
        const value=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:new TextEncoder().encode(id+":"+settings.provider)},key,new TextEncoder().encode(apiKey))
        entry.secret={key,iv,value}
      }
      if(!entry.secret)throw Error('Enter the API key for this provider.')
    }
    await store.put('accounts',entry,id)
  }
  window.dispatchEvent(new Event('folio-answer-settings'))
}
const schema={type:'object',properties:{points:{type:'array',items:{type:'object',properties:{text:{type:'string'},source:{type:'integer'}},required:['text','source']}}},required:['points']}
class ModelError extends Error {}
export function modelFailure(error:unknown){
  if(error instanceof ModelError)return error.message
  if(error instanceof Error&&error.name==='TimeoutError')return 'Request timed out'
  if(error instanceof SyntaxError)return 'Incomplete model response'
  return 'Unavailable, check connection and AI settings'
}
export async function generate(id:string|undefined,settings:Saved,question:string,passages:string[],marks?:number){
  if(await currentAccount()!==id)throw Error('Account changed')
  const prompt=studyPrompt(question,passages,marks)
  const google=settings.provider==='gemini'
  const headers:Record<string,string>={'Content-Type':'application/json'}
  let endpoint='http://127.0.0.1:11434/api/chat'
  let relay
  if(usesKey(settings.provider)){
    if(!id||!settings.secret)throw Error('Check model settings')
    const {iv,key,value}=settings.secret
    const apiKey=new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:new TextEncoder().encode(id+":"+settings.provider)},key,value))
    if(google){
      if(!/^gemini-[a-z0-9.-]+$/.test(settings.model))throw Error('Check Gemini settings')
      headers['x-goog-api-key']=apiKey
      endpoint='https://generativelanguage.googleapis.com/v1beta/models/'+settings.model+':generateContent'
    }else{
      const session=(await client?.auth.getSession())?.data.session
      if(!session||session.user.id!==id)throw Error('Sign in again')
      headers.Authorization='Bearer '+session.access_token
      endpoint=['http://127.0.0.1:8765','http://localhost:8765'].includes(location.origin)
        ?'https://folio-notebook-pi.vercel.app/api/answer':'/api/answer'
      relay={provider:settings.provider,model:settings.model,apiKey,prompt}
    }
  }else if(settings.provider!=='ollama')throw Error('Choose an answer model')
  const body=google?{
    systemInstruction:{parts:[{text:system}]},contents:[{role:'user',parts:[{text:prompt}]}],
    generationConfig:{responseMimeType:'application/json',responseJsonSchema:schema,temperature:0.2,maxOutputTokens:1800}
  }:{
    model:settings.model,stream:false,format:schema,messages:[{role:'system',content:system},{role:'user',content:prompt}],options:{temperature:0.2,num_predict:1200}
  }
  const res=await fetch(endpoint,{method:'POST',headers,body:JSON.stringify(relay||body),credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(45000)})
  if(res.status===429)throw new ModelError('Rate limit or quota reached')
  if(res.status===401||res.status===403)throw new ModelError('Check sign-in and API access')
  if(res.status===404)throw new ModelError('Check the model name')
  if(res.status===400)throw new ModelError('Check the API key and model settings')
  if(!res.ok)throw new ModelError('Provider unavailable')
  const reply=await res.json()
  const raw=relay?reply.text:google?reply.candidates?.[0]?.content?.parts?.filter((p:{thought?:boolean})=>!p.thought).map((p:{text:string})=>p.text).join(''):reply.message?.content
  if(typeof raw!=='string'||!raw.trim())throw new ModelError('No usable response from provider')
  const points=JSON.parse(raw.trim().replace(/^```(?:json)?\s*|\s*```$/g,'')).points
  if(!Array.isArray(points))throw Error('Invalid model response')
  return points.filter(x=>typeof x?.text==='string'&&x.text.trim()&&x.text.length<=2400&&!unsafe(x.text)&&!(/https?:\/\//i.test(x.text))&&Number.isInteger(x.source)&&x.source>0&&x.source<=passages.length)
    .slice(0,6).map(x=>({text:String(x.text).trim().slice(0,2400),index:Number(x.source)-1}))
}
