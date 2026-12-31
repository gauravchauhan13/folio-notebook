import {downloadLocalSource, localRequest} from './localEngine'

export type Book = {id:string,name:string,sample:number,subject:string,semester:string,files:number,pages:number,notes:number,updated:number|null}
export type Source = {id:string,name:string,count:number,gaps:number[],preview:string,unit:string}
export type Ref = {source:string,n:number,field:string,quote?:string,color?:string,offset?:number}
export type Part = {text:string,sticky?:string,heading?:string,ref?:Ref,answer?:string,branch?:number,topic?:string,formula?:boolean,context?:string}
export type Entry = {id:string,kind:string,title:string,parts:Part[],scope:string[],mode:string,created:number}
export type Notebook = Book & {sources:Source[],entries:Entry[]}
export type Box = {x:number,y:number,w:number,h:number,text?:string,rows?:string[][],image?:string,size?:number,color?:string,bold?:boolean,bg?:string}
export type Page = {ocr?:boolean,title:string,text:string,notes:string,boxes:Box[],ratio:number,background:string}

let browserMode = false
let connected = false
export const isBrowserMode = () => browserMode

export function downloadSource(sid:string){
  if(browserMode) downloadLocalSource(sid)
}

export async function api<T>(url:string, body?:unknown, method=body?'POST':'GET'):Promise<T>{
  if(browserMode) return localRequest<T>(url,body,method)
  const form = body instanceof FormData
  try{
    const r = await fetch('/api'+url,{method,headers:form?{}:{'Content-Type':'application/json'},body:form?body:JSON.stringify(body)})
    const ct = r.headers.get('content-type') || ''
    if(!connected && url==='/books' && (r.status===404 || (r.ok && ct.includes('text/html')))){
      browserMode = true
      if(import.meta.env.PROD&&'serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js').catch(console.warn)
      return localRequest<T>(url,body,method)
    }
    if(!ct.includes('application/json')) throw Error('Folio server unavailable. Reconnect and retry.')
    connected=true
    if(!r.ok){
      const error = await r.json().catch(()=>({}))
      throw Error(typeof error.detail==='string'?error.detail:'Request failed. Please try again.')
    }
    if(method!=='GET'&&!url.endsWith('/reading')&&!url.endsWith('/search'))window.dispatchEvent(new Event('folio-saved'))
    return r.json()
  }catch(err){
    if(err instanceof TypeError) throw Error('Folio server unavailable. Reconnect and retry.')
    throw err
  }
}
export const pageName = (s:Source) => s.preview==='pdf'?'Page':'Slide'
export const plain = (e:Entry,sources:Source[]) => e.parts.map(p=>{
  const s=sources.find(x=>x.id===p.ref?.source)
  return (p.topic?'## '+p.topic+'\n':'')+(p.heading?p.heading+'\n':'')+(p.formula?'$'+p.text+'$':p.text)+(p.context?'\n'+p.context:'')+(p.answer?'\nAnswer — '+p.answer:'')+(s&&p.ref?' ['+s.name+' · '+pageName(s)+' '+p.ref.n+(p.ref.field==='notes'?' · Notes':'')+']':'')
}).join('\n\n')

