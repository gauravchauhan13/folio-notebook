import {useState} from 'react'
import {Check,Trash2} from 'lucide-react'
import type {Entry,Ref} from './data'

export const colors={yellow:'#ffeb9e',pink:'#f7c4cf',mint:'#b9eddc',lilac:'#d8d4ff'}
export function paper(color?:string){
  return colors[color as keyof typeof colors]||colors.yellow
}
export function Palette({value,choose}:{value:string,choose:(v:string)=>void}){
  return <div className="palette" role="group" aria-label="Color">
    {Object.entries(colors).map(([name,background])=><button key={name} type="button" style={{background}} aria-pressed={value===name} aria-label={name} onClick={()=>choose(name)}>{name===value&&<Check/>}</button>)}
  </div>
}

export function StickyEditor({item,save,remove}:{item?:Entry,save:(text:string,color:string)=>Promise<void>,remove:()=>void}){
  const [color,choose]=useState(item?.parts[0]?.sticky||'yellow')
  const [text,change]=useState(item?.parts[0]?.text||'')
  const [busy,wait]=useState(false)
  const [error,fail]=useState('')
  return <form onSubmit={async e=>{
    e.preventDefault()
    if(!text.trim()||busy)return
    wait(true)
    try{await save(text.trim(),color)}catch(e){fail((e as Error).message);wait(false)}
  }}>
    <Palette value={color} choose={choose}/>
    <textarea className="sticky-body" style={{background:paper(color)}} value={text} onChange={e=>change(e.target.value)} autoFocus maxLength={2000} placeholder="What do you want to remember?" aria-label="Sticky note"/>
    {error&&<p role="alert">{error}</p>}
    <div className="actions">{item&&<button type="button" className="icon" title="Delete sticky note" onClick={remove}><Trash2/></button>}<div className="space"/><button className="primary" disabled={busy||!text.trim()}>Save sticky note</button></div>
  </form>
}

export function MarkedText({text,refs}:{text:string,refs:Ref[]}){
  const ranges=refs.flatMap(ref=>{
    if(!ref.quote)return []
    const start=ref.offset!==undefined&&text.startsWith(ref.quote,ref.offset)?ref.offset:text.indexOf(ref.quote)
    return start<0?[]:[{start,end:start+ref.quote.length,color:ref.color}]
  })
  const edges=[...new Set([0,text.length,...ranges.flatMap(r=>[r.start,r.end])])].sort((a,b)=>a-b)
  return <>{edges.slice(1).map((end,i)=>{
    const start=edges[i]
    const match=ranges.find(r=>r.start<=start&&r.end>=end)
    const content=text.slice(start,end)
    return match?<mark key={start} style={{background:paper(match.color)}}>{content}</mark>:content
  })}</>
}
