import {SlidingNav} from './SlidingNav'
import {Cloud} from './Cloud'
import {useEffect,useRef,useState} from 'react'
import {Timer,StickyNote,Bookmark,CalendarRange,X,ChevronRight,CircleUserRound,LibraryBig,Search,Settings,Layers,NotebookPen} from 'lucide-react'
import {api,Book,Notebook,Source} from './data'
import {ReviewData,schedulePath,weak,queue} from './revisionData'
import './home.css'

function glyph(id:string){
  return function Icon(){return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true"><use href={'/study-icons.svg#'+id}/></svg>}
}
const House=glyph('house'),BookOpen=glyph('book'),GraduationCap=glyph('exam'),CalendarDays=glyph('calendar')
const Plus=glyph('add'),LayoutGrid=glyph('grid'),Monitor=glyph('laptop'),FileText=glyph('file')
const Account=glyph('account'),ArrowUpRight=glyph('arrow'),Upload=glyph('upload')
export type Destination='study'|'revision'|'exams'|'upload'
type Props={books:Book[],current?:Notebook,open:(id:string)=>void,create:(next?:Destination)=>void,read:(source:Source)=>void,settings:()=>void}
const paper=(s:Source)=>/previous|paper|exam|pyq|questions/i.test(s.name)
const category=(s:Source)=>paper(s)?'Past papers':s.preview==='pdf'?'PDFs':/\.(txt|md)$/i.test(s.name)?'Text':'Slides'
const icons={All:LayoutGrid,Slides:Monitor,PDFs:FileText,'Past papers':GraduationCap,Text:NotebookPen}
function Activity({current,data,read}:{current:Notebook,data?:ReviewData,read:Props["read"]}){
  const [mode,change]=useState('Pages')
  const reviews=mode==='Reviews'
  const bars=reviews?(data?.history||[]).map((value,i)=>{
    const d=new Date(data!.today+'T12:00:00')
    d.setDate(d.getDate()+i-6)
    return {name:d.toLocaleDateString(undefined,{weekday:'short'}),value}
  }):current.sources.slice(0,7).map(s=>({name:s.name.replace(/\.[^.]+$/,''),value:s.count}))
  const max=Math.max(...bars.map(b=>b.value),1)
  return <div className="activity">
    <div><b>{reviews?'Weekly activity':'Study material'}</b>
      <select aria-label="Chart metric" value={mode} onChange={e=>change(e.target.value)}><option>Pages</option><option>Reviews</option></select>
    </div>
    <strong>{reviews?bars.reduce((sum,b)=>sum+b.value,0)+' ratings':current.pages+' pages'}</strong>
    <small>{reviews?(data?.streak||0)+' day streak':current.files+' sources'}</small>
    {bars.length?<div className="home-bars">{bars.map((b,i)=>
      <button key={i} title={b.name+' · '+b.value} aria-label={b.name+' · '+b.value} onClick={()=>reviews?location.hash='revision':read(current.sources[i])}>
        <i style={{height:Math.max(4,75*b.value/max)+'%'}}>{Array.from({length:Math.min(b.value,5)},(_,j)=><em key={j} className={'tone'+((j+i)%4)}/>)}</i>
        <span>{reviews?b.name:b.name.slice(0,4)}</span>
      </button>)}</div>:<p>Add a source to see page counts.</p>}
    {!reviews&&current.files>7&&<small>First seven sources shown</small>}
  </div>
}

const destinations=[
  ['library','Home',House],
  ['revision','Daily revision',CalendarDays],
  ['study','Open notebook',BookOpen],
  ['exams','Exam practice',GraduationCap],
  ['planner','Study desk',CalendarRange],
  ['notebooks','My notebooks',LayoutGrid],
] as const
export function StudyNavigation({dialog,active,empty,busy,create,settings}:{
  dialog?:string,active:string,empty:boolean,busy:boolean,create:Props['create'],settings:()=>void
}){
  function visit(id:string){
    if(empty&&id!=='library'){
      create(id==='revision'||id==='exams'?id:'study')
      return
    }
    if(location.hash==='#'+id||(!location.hash&&id==='library')){
      if(id==='notebooks')document.querySelector<HTMLInputElement>('.home-center input[type=search]')?.focus()
      else document.querySelector('.home-center,.revision,.desk,.exams')?.scrollTo({top:0,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})
    }else location.hash=id
  }
  return <SlidingNav className="home-rail" active={dialog||active} label="Study navigation">
    <button className="fold-logo" title="Folio" disabled={busy} onClick={()=>visit('library')}><img src="/folio.svg" alt="Folio"/></button>
    <button title="Add notebook" data-dialog-active={dialog==="New notebook"?"":undefined} disabled={busy} onClick={()=>create()}><Plus/></button>
    <div className="space"/>
      {destinations.map(([id,label,Icon])=><button key={id} title={label} aria-label={label} disabled={busy}
        aria-current={active===id?'page':undefined} onClick={()=>visit(id)}><Icon/></button>)}
    <div className="space"/>
    <button title="Notebook settings" data-dialog-active={dialog==="Notebook settings"||dialog==="Library settings"?"":undefined} disabled={busy} onClick={settings}><Settings/></button>
  </SlidingNav>
}

export function Dashboard({books,current,open,create,read,settings}:Props){
  const [data,set]=useState<ReviewData>()
  const [error,fail]=useState('')
  const [q,query]=useState('')
  const [semester,filter]=useState('')
  const [subject,setSubject]=useState('')
  const [kind,choose]=useState('All')
  const [name,update]=useState(localStorage.folioName||'Student')
  const center=useRef<HTMLDivElement>(null)
  const search=useRef<HTMLInputElement>(null)
  const account=useRef<HTMLDialogElement>(null)
  const dismiss=()=>account.current?.close()
  const profile=useRef<HTMLDialogElement>(null)
  useEffect(()=>{if(current)api<ReviewData>(schedulePath(current.id)).then(set).catch(e=>fail(e.message))},[current?.id])
  const labels=(k:'subject'|'semester')=>[...new Set(books.map(b=>b[k]).filter(Boolean))]
  const filtered=books.filter(b=>(!semester||b.semester===semester)&&(!subject||b.subject===subject)&&
    (b.name+' '+b.subject+' '+b.semester).toLowerCase().includes(q.toLowerCase()))
  const materials=(current?.sources||[]).filter(s=>kind==='All'||category(s)===kind)
  const due=data?queue(data.cards,data.now).length:0
  const revision=()=>current?location.hash='revision':create('revision')
  const exams=()=>current?location.hash='exams':create('exams')
  const edit=()=>profile.current?.showModal()
  const avatar=<img src="/student.svg" alt=""/>
  const scroll=()=>{dismiss();if(!current)return create();search.current?.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'center'});search.current?.focus({preventScroll:true})}
  useEffect(()=>{
    function jump(){
      if(location.hash==='#notebooks'&&current)scroll()
      else center.current?.scrollTo({top:0,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})
    }
    jump()
    window.addEventListener('hashchange',jump)
    return ()=>window.removeEventListener('hashchange',jump)
  },[current?.id])
  function tile(s:Source,i:number){
    const type=category(s),Icon=icons[type]
    return <button className={'material tone'+i%4} key={s.id} onClick={()=>read(s)}>
      <span><i><Icon/></i>{s.unit||type}<small><Layers/>{s.count}</small></span>
      <strong>{s.name.replace(/\.[^.]+$/,'')}</strong>
      <span>{s.count} {s.preview==='pdf'?'page':/\.(txt|md)$/i.test(s.name)?'section':'slide'}{s.count===1?'':'s'} <ArrowUpRight/></span>
    </button>
  }
  return <div className="home-frame"><div className="home-shell">
    <div className="home-center" ref={center}>
      <div className="home-title"><h1>Your study space</h1>
        <button className="account-trigger" aria-haspopup="dialog" onClick={()=>account.current?.showModal()}><Account/>Account</button>
      </div>
      {!current?<div className="first-steps">
        <p>Create your first notebook to keep sources, notes and practice together.</p>
        <div className="home-label"><h2>Get started</h2></div>
        <div className="material-grid">
          <button className="material tone0" aria-label="New notebook" onClick={()=>create()}><span><i><BookOpen/></i>Notebook</span><strong>New notebook</strong><span>Start from scratch <ArrowUpRight/></span></button>
          <button className="material tone1" onClick={()=>create('upload')}><span><i><Upload/></i>Study materials</span><strong>Import files</strong><span>PDFs and slides <ArrowUpRight/></span></button>
          <button className="material tone2" onClick={revision}><span><i><CalendarDays/></i>Revision</span><strong>Plan your revision</strong><span>Set a daily goal <ArrowUpRight/></span></button>
          <button className="material tone3" onClick={exams}><span><i><GraduationCap/></i>Exams</span><strong>Prepare for an exam</strong><span>Start a practice notebook <ArrowUpRight/></span></button>
        </div>
      </div>:<>

      <div className="desk-links">
        <button onClick={()=>location.hash='planner'}><CalendarRange/>Calendar</button>
        <button onClick={()=>location.hash='board'}><StickyNote/>Sticky board</button>
        <button onClick={()=>location.hash='focus'}><Timer/>Focus</button>
        <button onClick={()=>location.hash='find'}><Search/>Search</button>
        <button onClick={()=>location.hash='bookmarks'}><Bookmark/>Bookmarks</button>
      </div>
      <div className="home-chips">{(Object.keys(icons) as (keyof typeof icons)[]).filter(k=>k==='All'||current.sources.some(s=>category(s)===k)).map(k=>{
        const Icon=icons[k]
        return <button key={k} aria-pressed={kind===k} onClick={()=>choose(k)}><i><Icon/></i>{k}</button>
      })}</div>
      <div className="home-label"><h2>Study materials</h2><button onClick={()=>open(current.id)}>Open {current.name}<ChevronRight/></button></div>
      <div className="material-grid">{materials.slice(0,4).map(tile)}</div>
      {!materials.length&&<button className="material tone3" onClick={()=>open(current.id)}><strong>Start with a source</strong><span>Open your notebook to add files <ArrowUpRight/></span></button>}
      {materials.length>4&&<><div className="home-label"><h2>More from this notebook</h2></div>
        <div className="material-grid">{materials.slice(4).map(tile)}</div></>}
      <div className="home-label"><h2>My notebooks</h2><button onClick={()=>create()}><Plus/>New notebook</button></div>
      <div className="filters">
        <label><Search/><input ref={search} type="search" value={q} onChange={e=>query(e.target.value)} placeholder="Find a notebook or subject"/></label>
        <select value={semester} aria-label="Filter by semester" onChange={e=>filter(e.target.value)}><option value="">All semesters</option>{labels('semester').map(v=><option key={v}>{v}</option>)}</select>
        <select value={subject} aria-label="Filter by subject" onChange={e=>setSubject(e.target.value)}><option value="">All subjects</option>{labels('subject').map(v=><option key={v}>{v}</option>)}</select>
      </div>
      <div className="material-grid">{filtered.map((b,i)=><button key={b.id} className={'material book-card tone'+(i+2)%4} onClick={()=>open(b.id)}>
        <span><i><LibraryBig/></i>{b.subject||'Notebook'} {b.semester}</span><strong>{b.name}</strong><span>{b.files} sources · {b.notes} saved <ArrowUpRight/></span>
      </button>)}</div>
      {!filtered.length&&<p>No notebooks match those filters.</p>}</>}
    </div>
    <dialog ref={account} className="account-panel" aria-label="Account" onClick={e=>{if(e.target===account.current)dismiss()}}>
    <aside className="home-side study-week">
      <div className="home-tools"><button title="Account settings" onClick={()=>{dismiss();settings()}}><Settings/></button><button title="Close account" onClick={dismiss}><X/></button></div>
      <button className="student" onClick={edit}>{avatar}<strong>{name}</strong></button>
      <Cloud book={current}/>
      {!current?<><button className="home-summary" onClick={()=>{dismiss();create()}}><CircleUserRound/>0 notebooks<Plus/></button>
        <div className="activity start-guide"><b>How to begin</b>
          <ol><li>Name your notebook</li><li>Add your study material</li><li>Ask a question or practise</li></ol>
        </div>
        <h2>Library settings</h2>
        <button className="material tone3" onClick={()=>{dismiss();settings()}}><span><i><FileText/></i>Storage</span><strong>Library backups</strong><span>View recovery options <ArrowUpRight/></span></button>
      </>:<>
      <button className="home-summary" onClick={scroll}><CircleUserRound/>{books.length} notebook{books.length===1?'':'s'}<ChevronRight/></button>
      <Activity current={current} data={data} read={s=>{dismiss();read(s)}}/>
      <h2>My study plan</h2>
      {error&&<p>{error}</p>}
      <button className="material tone0" onClick={revision}>
        <span><i><CalendarDays/></i>Daily revision<small>{data?.history[6]||0} / {data?.plan.goal||15}</small></span>
        <strong>{data?.cards.length?due+' cards ready':'Build a revision deck'}</strong>
        <span>{data?.cards.filter(c=>!c.paused&&weak(c)).length||0} difficult cards <ArrowUpRight/></span>
      </button>
      <button className="material tone1" onClick={exams}>
        <span><i><GraduationCap/></i>Exam practice</span><strong>Take a mock exam</strong><span>{data?.plan.exam||'Explore past papers'}<ArrowUpRight/></span>
      </button>
    </>}
    </aside></dialog>
    <dialog className="home-profile" ref={profile}><form method="dialog" className="editor" onSubmit={e=>{
      const value=String(new FormData(e.currentTarget).get('name')).trim()||'Student'
      localStorage.folioName=value;update(value)
    }}><label>Display name<input name="name" maxLength={36} defaultValue={name}/></label><button className="primary">Save profile</button><button type="button" onClick={()=>profile.current?.close()}>Cancel</button></form></dialog>
  </div></div>
}
