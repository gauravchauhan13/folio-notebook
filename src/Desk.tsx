import {SlidingNav} from './SlidingNav'
import {useEffect,useState} from 'react'
import {ArrowLeft,CalendarDays,Timer,StickyNote,Search,Bookmark,ChevronRight} from 'lucide-react'
import {api,Book,Notebook,Entry,Ref,pageName} from './data'
import {Reading} from './exam'
import {DeskData,getDesk,pagesRead,saveDesk} from './deskData'
import {Planner} from './Planner'
import {NoteBoard} from './NoteBoard'
import {FocusPanel,useFocus} from './Focus'
import {ReviewData,schedulePath} from './revisionData'
import './desk.css'

const tools={planner:['Calendar',CalendarDays],board:['Sticky board',StickyNote],focus:['Focus timer',Timer],find:['Global search',Search],bookmarks:['Bookmarks',Bookmark]} as const
export type DeskTab=keyof typeof tools
export function deskTab(){
  const key=location.hash.slice(1)
  return Object.hasOwn(tools,key)?key as DeskTab:undefined
}
export type Hit={book:string,name:string,line:string,ref?:Ref,entry?:string}

function Finder({books,open,marks}:{books:Book[],open:(hit:Hit)=>void,marks:boolean}){
  const [q,edit]=useState('')
  const [hits,show]=useState<Hit[]>([])
  const [recent,list]=useState<(Hit&{at:number})[]>([])
  const [status,report]=useState('')
  useEffect(()=>{
    let live=true
    const term=q.toLowerCase().trim()
    async function search(){
      show([]);list([])
      if(!marks&&!term){report('Search every notebook, including its sources, notes and highlights.');return}
      report('Searching…')
      const found:Hit[]=[],history:(Hit&{at:number})[]=[]
      for(const b of books){
        if(!live)return
        const book=await api<Notebook>('/books/'+b.id)
        const push=(title:string,text:string,extra:Partial<Hit>={})=>{
          const index=text.toLowerCase().indexOf(term)
          if(index<0&&!title.toLowerCase().includes(term))return
          found.push({book:b.id,name:title,line:text.slice(Math.max(0,index-35),Math.max(0,index)+125),...extra})
        }
        if(marks){
          const data=await getDesk(b.id)
          for(const s of book.sources){
            const p=pagesRead(data,s.id)
            if(p.at)history.push({book:b.id,name:s.name,line:b.name+' · '+p.visited.length+' of '+s.count+' visited · Resume at '+p.last,ref:{source:s.id,n:p.last,field:'text'},at:p.at})
            for(const n of p.marks)push(s.name,b.name+' · '+pageName(s)+' '+n,{ref:{source:s.id,n,field:'text'}})
          }
        }else{
          push(b.name,[b.subject,b.semester].join(' '))
          for(const e of book.entries){
            const ref=e.mode==='Annotation'?e.parts[0].ref:undefined
            push(e.title,e.parts.map(p=>[p.text,p.ref?.quote,p.answer].join(' ')).join(' '),{entry:e.id,ref})
          }
          for(let i=0;i<book.sources.length&&live;i+=100){
            const batch=book.sources.slice(i,i+100)
            for(const s of batch)push(s.name,b.name+' · '+s.count+' pages',{ref:{source:s.id,n:1,field:'text'}})
            const rows=await api<Reading[]>('/books/'+b.id+'/reading',{sources:batch.map(s=>s.id)})
            for(const row of rows){
              for(const field of ['text','notes'] as const){
                const text=row[field]||''
                const i=text.toLowerCase().indexOf(term)
                if(i<0)continue
                const source=batch.find(s=>s.id===row.source)!
                push(source.name+' · '+pageName(source)+' '+row.n,text,{ref:{source:row.source,n:row.n,field,offset:-1,quote:text.slice(i,i+term.length)}})
              }
            }
          }
        }
      }
      if(live){
        show(found);list(history.sort((a,b)=>b.at-a.at).slice(0,8))
        report(found.length?found.length+(marks?' bookmark':' result')+(found.length===1?'':'s'):marks?'Bookmark a page in the reader to save it here.':'No matches.')
      }
    }
    const timer=setTimeout(()=>search().catch(e=>{if(live)report(e.message)}),marks?0:300)
    return ()=>{live=false;clearTimeout(timer)}
  },[q,books,marks])
  function row(h:Hit,i:number){
    return <button className="found" key={i} onClick={()=>open(h)}>
      <div><small>{books.find(b=>b.id===h.book)?.name}</small><strong>{h.name}</strong><span>{h.line}</span></div><ChevronRight/>
    </button>
  }
  return <section className="finder">
    {marks?<><h2>Recently opened</h2>{recent.map(row)}<h2>Saved pages</h2></>:<input autoFocus type="search" aria-label="Search all notebooks" placeholder="Search all notebooks…" value={q} onChange={e=>edit(e.target.value)}/>}
    <p role="status">{status}</p>{hits.map(row)}
  </section>
}

type Props={tab:DeskTab,book:Notebook,books:Book[],open:(hit:Hit)=>void,edit:(entry?:Entry)=>void,timer:ReturnType<typeof useFocus>}
export function Desk({tab,book,books,open,edit,timer}:Props){
  const [data,set]=useState<DeskData>()
  const [saving,count]=useState(0)
  const [exam,plan]=useState<string|null>()
  const [error,fail]=useState('')
  useEffect(()=>{
    getDesk(book.id).then(set).catch(e=>fail(e.message))
    api<ReviewData>(schedulePath(book.id)).then(r=>plan(r.plan.exam)).catch(e=>fail(e.message))
  },[book.id])
  function save(change:DeskData){
    set(old=>({...old,...change}))
    count(n=>n+1)
    saveDesk(book.id,change).catch(e=>fail('Could not save. '+e.message)).finally(()=>count(n=>n-1))
  }
  return <div className="desk"><div className="desk-inner">
    <div className="desk-row"><button className="desk-back" onClick={()=>location.hash='library'}><ArrowLeft/>Your study space</button><div className="space"/>
    {data&&(tab==='planner'||tab==='board')&&<small role="status">{error?'Save problem':saving?'Saving…':'Saved on device'}</small>}</div>
    <h1>{tools[tab][0]}</h1>
    <SlidingNav className="desk-row desk-tabs" active={tab} label="Study desk navigation">{Object.entries(tools).map(([id,[title,Icon]])=>
      <button key={id} aria-pressed={tab===id} onClick={()=>location.hash=id}><Icon/>{title}</button>)}</SlidingNav>
    {error&&<p role="alert">{error}</p>}
    {data&&tab==='planner'&&<Planner tasks={data.tasks||[]} exam={exam} save={tasks=>save({tasks})}/>}
    {data&&tab==='board'&&<NoteBoard notes={book.entries.filter(e=>e.parts[0]?.sticky)} edit={edit} layout={data.layout||{}} save={layout=>save({layout})}/>}
    {tab==='focus'&&<FocusPanel timer={timer}/>}
    {(tab==='find'||tab==='bookmarks')&&<Finder key={tab} marks={tab==='bookmarks'} books={books} open={open}/>}
  </div></div>
}
