import {FolderOpen} from 'lucide-react'
import {useState} from 'react'
import {Book,Source} from './data'

export function BookForm({book,submit}:{book?:Book,submit:(data:{name:string,subject:string,semester:string})=>void}){
  return <form className="editor" onSubmit={e=>{
    e.preventDefault()
    const f=new FormData(e.currentTarget)
    const read=(k:string)=>String(f.get(k)).trim()
    if(read('name'))submit({name:read('name'),subject:read('subject'),semester:read('semester')})
  }}>
    <label>Notebook name<input name="name" placeholder="Notebook name" defaultValue={book?.name} required maxLength={100} autoFocus/></label>
    <label>Subject<input name="subject" placeholder="e.g. Computer Science" defaultValue={book?.subject} maxLength={80}/></label>
    <label>Semester<input name="semester" placeholder="e.g. Semester 4" defaultValue={book?.semester} maxLength={50}/></label>
    <button className="primary">{book?'Save changes':'Create notebook'}</button>
  </form>
}

export function Units({sources,save}:{sources:Source[],save:(values:Record<string,string>)=>Promise<void>}){
  const [values,edit]=useState<Record<string,string>>(Object.fromEntries(sources.map(s=>[s.id,s.unit])))
  const [busy,set]=useState(false)
  return <form className="editor" onSubmit={async e=>{e.preventDefault();set(true);try{await save(values)}finally{set(false)}}}>
    <p className="muted">Give related files the same unit name to group them. Clear the name to ungroup.</p>
    <datalist id="units">{[...new Set(Object.values(values).filter(Boolean))].map(v=><option key={v} value={v}/>)}</datalist>
    {sources.map(s=><label key={s.id}>{s.name}<input list="units" maxLength={80} placeholder="e.g. Unit 1" value={values[s.id]} onChange={e=>edit({...values,[s.id]:e.target.value})}/></label>)}
    <button className="primary" disabled={busy}><FolderOpen/> Save units</button>
  </form>
}

