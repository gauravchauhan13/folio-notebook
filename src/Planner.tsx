import {useState} from 'react'
import {ChevronLeft,ChevronRight,PenLine,Plus,Trash2} from 'lucide-react'
import {dateKey,Task} from './deskData'

export function Planner({tasks,exam,save}:{tasks:Task[],exam?:string|null,save:(tasks:Task[])=>void}){
  const today=dateKey()
  const [day,pick]=useState(today)
  const [title,edit]=useState('')
  const [kind,change]=useState<Task['type']>('Task')
  const [id,select]=useState('')
  const [all,list]=useState(false)
  const d=new Date(day+'T12:00:00')
  const y=d.getFullYear(),m=d.getMonth()
  const first=(new Date(y,m,1).getDay()+6)%7
  const days=new Date(y,m+1,0).getDate()
  const visible=tasks.filter(t=>all||t.day===day).sort((a,b)=>a.day.localeCompare(b.day))
  function clear(){select('');edit('');change('Task')}
  function move(delta:number){pick(dateKey(new Date(y,m+delta,1)))}
  return <div className="planner">
    <section>
      <div className="desk-row"><button title="Previous month" onClick={()=>move(-1)}><ChevronLeft/></button>
        <h2>{d.toLocaleString(undefined,{month:'long',year:'numeric'})}</h2>
        <button title="Next month" onClick={()=>move(1)}><ChevronRight/></button><div className="space"/>
        <button onClick={()=>{pick(today);list(false)}}>Today</button></div>
      <div className="dates">
        {['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(w=><b key={w}>{w}</b>)}
        {Array.from({length:first},(_,i)=><span key={i}/>)}
        {Array.from({length:days},(_,i)=>{
          const key=dateKey(new Date(y,m,i+1))
          const events=tasks.filter(t=>t.day===key&&!t.done)
          return <button key={key} aria-label={key} aria-pressed={day===key} aria-current={key===today?'date':undefined} onClick={()=>{pick(key);list(false)}}>
            {i+1}<span>{exam===key&&<i className="Exam"/>}{events.slice(0,3).map(t=><i key={t.id} className={t.type}/>)}</span>
          </button>
        })}
      </div>
      <div className="desk-row legend">{['Task','Deadline','Exam'].map(t=><span key={t}><i className={t}/>{t}</span>)}</div>
      {exam&&<button className="exam-date-link" onClick={()=>{pick(exam);list(false)}}>Revision exam · {exam}</button>}
    </section>
    <section>
      <div className="desk-row"><h2>{all?'All tasks':day===today?'Today':d.toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric'})}</h2><div className="space"/>
        <button onClick={()=>list(!all)}>{all?'Selected day':'All tasks'}</button></div>
      <form className="task-form" onSubmit={e=>{
        e.preventDefault()
        if(!title.trim())return
        const task={id:id||crypto.randomUUID(),title:title.trim(),day,type:kind,done:tasks.find(t=>t.id===id)?.done||false}
        save([...tasks.filter(t=>t.id!==id),task]);clear()
      }}>
        <input aria-label="Task title" maxLength={200} placeholder="What needs doing?" value={title} onChange={e=>edit(e.target.value)} required/>
        <div className="desk-row">
          <select aria-label="Event type" value={kind} onChange={e=>change(e.target.value as Task['type'])}><option>Task</option><option>Deadline</option><option>Exam</option></select>
          <input type="date" aria-label="Task date" value={day} onChange={e=>{if(e.target.value)pick(e.target.value)}}/>
          <button className="primary" disabled={!title.trim()}>{id?'Save changes':<><Plus/>Add task</>}</button>
          {id&&<button type="button" onClick={clear}>Cancel</button>}
        </div>
      </form>
      {exam&&(day===exam||all)&&<button className="task-row" onClick={()=>location.hash='revision'}>Study plan exam · {exam}</button>}
      {!visible.length&&<p className="muted">No tasks scheduled.</p>}
      {visible.map(t=><div className="task-row" key={t.id}>
        <input type="checkbox" aria-label={'Complete '+t.title} checked={t.done} onChange={()=>save(tasks.map(x=>x.id===t.id?{...x,done:!x.done}:x))}/>
        <div><span style={{textDecoration:t.done?'line-through':''}}>{t.title}</span><small>{t.type} · {t.day}{!t.done&&t.day<today?' · Overdue':''}</small></div>
        <button title="Edit task" onClick={()=>{select(t.id);edit(t.title);pick(t.day);change(t.type)}}><PenLine/></button>
        <button title="Delete task" onClick={()=>{save(tasks.filter(x=>x.id!==t.id));if(t.id===id)clear()}}><Trash2/></button>
      </div>)}
    </section>
  </div>
}
