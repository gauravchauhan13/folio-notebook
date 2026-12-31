import type {Ref} from './data'

export type Reading={source:string,n:number,title:string,text:string,notes:string}
export type Question={prompt:string,marks:number,origin?:Ref,evidence?:Ref,repeats:number}
const skip=new Set('an as it is to of we on by at or if be in do so no he she has who was its not you your and the with that this from for explain name describe define give using how what are example compare role why marks mark which can have into they their when each these about used between discuss write short note notes any answer question paper practice'.split(' '))
function terms(text:string){
  return [...new Set((text.toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}-]+/gu)||[])
    .filter(t=>!skip.has(t)&&!(/^\d+$/.test(t))).map(t=>t.length>4?t.replace(/s$/,''):t))]
}
function reference(page:Reading,quote:string,field='text'):Ref{
  return {source:page.source,n:page.n,field,quote}
}
export function makePaper(pages:Reading[],papers:string[]){
  const bank=new Map<string,Question>()
  const topics=new Map<string,number>()
  const passages:{ref:Ref,words:Set<string>,title:string}[]=[]
  for(const page of pages){
    if(!papers.includes(page.source)){
      for(const field of ['text','notes'] as const){
        const quote=page[field]?.trim().slice(0,1400)
        if(quote&&quote.length>25)passages.push({ref:reference(page,quote,field),words:new Set(terms(quote)),title:page.title})
      }
      continue
    }
    for(const raw of page.text.split(/\n+|(?<=\?)\s+|(?<=\))\s+(?=(?:Q\.?\s*)?\d+[.)])/i)){
      const line=raw.trim()
      if(!/^(?:(?:q\.?\s*)?\d+\s*[.):]|what|how|explain|describe|define|compare|discuss|write|why|calculate|derive|state|list|give)\s*|[?]$/i.test(line))continue
      const marks=line.match(/[(\[]?\s*(\d{1,2})\s*marks?\s*[)\]]?\s*$/i)
      const prompt=line.replace(/^(?:q\.?\s*)?\d+\s*[.):]\s*/i,'').replace(marks?.[0]||'','').trim()
      if(prompt.length<6)continue
      const key=prompt.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim()
      for(const word of terms(prompt))topics.set(word,(topics.get(word)||0)+1)
      const existing=bank.get(key)
      if(existing)existing.repeats++
      else bank.set(key,{prompt,marks:Number(marks?.[1])||5,origin:reference(page,line),repeats:1})
    }
  }
  for(const question of bank.values()){
    const words=terms(question.prompt)
    let best=0
    for(const p of passages){
      const score=words.filter(w=>p.words.has(w)).length
      if(score>best){best=score;question.evidence=p.ref}
    }
  }
  const generated:Question[]=[]
  for(const p of passages){
    if(generated.length>=100)break
    const title=p.title.trim()
    if(!title||/^Page \d+$/i.test(title)||generated.some(q=>q.prompt==='Explain '+title+'.'))continue
    generated.push({prompt:'Explain '+title+'.',marks:5,evidence:p.ref,repeats:1})
  }
  return {past:[...bank.values()].sort((a,b)=>b.repeats-a.repeats),generated,
    topics:[...topics].sort((a,b)=>b[1]-a[1]).slice(0,10)}
}

export function evaluate(q:Question,answer:string){
  if(!q.evidence?.quote)return
  const prompt=new Set(terms(q.prompt))
  const expected=terms(q.evidence.quote).filter(w=>!prompt.has(w)).slice(0,10)
  if(!expected.length)return
  const words=new Set(terms(answer))
  const missing=expected.filter(w=>!words.has(w))
  return {missing,matched:expected.filter(w=>words.has(w)),score:Math.round(q.marks*(1-missing.length/expected.length))}
}
