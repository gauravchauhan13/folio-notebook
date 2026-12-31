import {useEffect,useState} from 'react'
import {ArrowLeft,Clock3,FileCheck2} from 'lucide-react'
import {api,Notebook,Ref} from './data'
import {makePaper,evaluate,Question,Reading} from './exam'

type Attempt={questions:Question[],answers:string[],end:number,done:boolean}
export function Exams({book,selected,view,back,refresh}:{book:Notebook,selected:string[],view:(r:Ref)=>void,back:()=>void,refresh:()=>Promise<void>}){
  const path='/books/'+book.id
  const key='exam-'+book.id
  const sources=book.sources.filter(s=>selected.includes(s.id))
  const [papers,choose]=useState(()=>sources.filter(s=>/previous|paper|exam|pyq|questions/i.test(s.name)).map(s=>s.id))
  const [bank,setBank]=useState<ReturnType<typeof makePaper>>()
  const [error,fail]=useState('')
  const [minutes,time]=useState(30)
  const [count,size]=useState(5)
  const [attempt,set]=useState<Attempt|undefined>(()=>{
    const raw=sessionStorage.getItem(key)
    if(!raw)return
    const saved:Attempt=JSON.parse(raw)
    if(saved.questions.every(q=>[q.evidence,q.origin].every(r=>!r||book.sources.some(s=>s.id===r.source))))return saved
    sessionStorage.removeItem(key)
  })
  const [now,tick]=useState(Date.now())
  const [saved,save]=useState(false)
  const [saving,savingNow]=useState(false)
  useEffect(()=>{
    if(!attempt){sessionStorage.removeItem(key);return}
    try{sessionStorage.setItem(key,JSON.stringify(attempt))}catch{fail('Session storage full. Keep this page open.')}
  },[attempt,key])
  useEffect(()=>{
    if(!attempt||attempt.done)return
    function update(){
      tick(Date.now())
      if(Date.now()>=attempt!.end)set(old=>old&&{...old,done:true})
    }
    update()
    const timer=setInterval(update,500)
    return ()=>clearInterval(timer)
  },[attempt?.end,attempt?.done])
  const ids=sources.map(s=>s.id).join(',')
  useEffect(()=>{
    if(!ids||attempt)return
    let live=true
    setBank(undefined);fail('')
    api<Reading[]>(path+'/reading',{sources:ids.split(',')}).then(rows=>{
      if(live)setBank(makePaper(rows,papers))
    }).catch(e=>{if(live)fail(e.message)})
    return ()=>{live=false}
  },[path,ids,papers,!!attempt])
  function start(items:Question[]){
    const questions=items.slice(0,count)
    const now=Date.now()
    tick(now);save(false)
    set({questions,answers:questions.map(()=>''),end:now+minutes*60000,done:false})
    document.querySelector('.exams')?.scrollTo(0,0)
  }
  function link(r?:Ref){
    return r&&<button className="cite-long" onClick={()=>view(r)}>{book.sources.find(s=>s.id===r.source)?.name} · {r.n}</button>
  }
  useEffect(()=>{
    if(attempt?.done)document.querySelector('.exams')?.scrollTo(0,0)
  },[attempt?.done])
  const seconds=Math.max(0,Math.ceil(((attempt?.end||0)-now)/1000))
  const results=attempt?.questions.map((q,i)=>evaluate(q,attempt.answers[i]))||[]
  const total=attempt?.questions.reduce((sum,q)=>sum+q.marks,0)||0
  const graded=attempt?.questions.reduce((sum,q,i)=>sum+(results[i]?q.marks:0),0)||0
  const score=results.reduce((sum,r)=>sum+(r?.score||0),0)
  const summary=graded?'Keyword coverage · '+score+'/'+graded+(graded<total?' · '+(total-graded)+' marks for self-review':''):'Self-review · '+total+' marks'
  async function record(){
    if(!attempt)return
    const text=[summary,...attempt.questions.map((q,i)=>[
      '### '+(i+1)+'. '+q.prompt,attempt.answers[i]||'Unanswered',
      results[i]?'Keywords to review — '+(results[i]!.missing.join(', ')||'None'):'Self-review'
    ].join('\n\n'))].join('\n\n')
    savingNow(true)
    try{
      await api(path+'/notes',{title:'Mock exam · '+new Date().toLocaleDateString(),text})
      save(true);await refresh()
    }catch(e){fail((e as Error).message)}finally{savingNow(false)}
  }
  return <div className="exams"><div className="exam-sheet">
    <button className="exam-back" onClick={back}><ArrowLeft/> {book.name}</button>
    {error&&<p role="alert">{error}</p>}
    {!attempt?<><h1>Exam practice</h1>
      <p>Mark the past papers below. The remaining selected sources supply reference answers. Change the selection in Sources.</p>
      <div className="paper-list">{sources.map(s=><label key={s.id}><input type="checkbox" checked={papers.includes(s.id)} onChange={e=>choose(e.target.checked?[...papers,s.id]:papers.filter(x=>x!==s.id))}/>{s.name}</label>)}</div>
      {!sources.length?<p>Select a source in your notebook to begin.</p>:!bank?!error&&<p>Reading selected pages…</p>:<>
        <div className="exam-setup">
          <h2><Clock3/> Timed mock exam</h2>
          <label>Questions<select value={count} onChange={e=>size(+e.target.value)}>{[1,3,5,10,15,20].map(x=><option key={x}>{x}</option>)}</select></label>
          <label>Minutes<select value={minutes} onChange={e=>time(+e.target.value)}>{[1,5,10,15,30,60,90,120].map(x=><option key={x}>{x}</option>)}</select></label>
          <button className="primary" disabled={!bank.past.length} onClick={()=>start(bank.past)}>Start past paper ({Math.min(count,bank.past.length)})</button>
          <button className="secondary" disabled={!bank.generated.length} onClick={()=>start(bank.generated)}>From notes ({Math.min(count,bank.generated.length)})</button>
        </div>
        <p>Uses up to the selected number of questions. Unmarked questions default to 5 marks. The timer continues while you’re away.</p>
        <h2>Past paper analysis</h2>
        {bank.past.length?<><p>{bank.past.length} distinct questions · {bank.past.filter(q=>q.repeats>1).length} repeated. Counts show how many questions mention each term.</p>
          <div className="topic-list">{bank.topics.map(([word,n])=><span key={word}>{word} <b>{n}</b></span>)}</div>
          {bank.past.map(q=><article key={q.prompt}><h3>{q.prompt}</h3><p>{q.marks} marks · {q.repeats} occurrence{q.repeats===1?'':'s'} {!q.evidence&&'· Self-review'}</p>{link(q.origin)}</article>)}</>:<p>No questions detected. Select a paper with numbered questions or generate a mock from readable notes.</p>}
      </>}
    </>:<>
      <div className="exam-clock"><h2>{attempt.done?'Review your answers':'Mock exam'}</h2><strong>{attempt.done?summary:<><Clock3/> {Math.floor(seconds/60)}:{String(seconds%60).padStart(2,'0')} · {total} marks</>}</strong></div>
      {attempt.done&&<p>Practice scores measure keyword overlap with a suggested passage. Check meaning, accuracy and missing points yourself. A matching word can appear in an incorrect answer.</p>}
      {attempt.questions.map((q,i)=>{
        const result=results[i]
        return <article key={i}>
          <h3>{i+1}. {q.prompt} <small>({q.marks} marks)</small></h3>
          {attempt.done?<><p className="response">{attempt.answers[i]||'Unanswered'}</p>
            {result?<><b>Keyword coverage {result.score}/{q.marks}</b><p>Matched · {result.matched.join(', ')||'None'}<br/>Review · {result.missing.join(', ')||'None'}</p></>:<p>Self-review required. No usable reference keywords.</p>}
            {q.evidence&&<blockquote>{q.evidence.quote}</blockquote>}{link(q.evidence)} {link(q.origin)}
          </>:<textarea aria-label={'Answer '+(i+1)} maxLength={3500} placeholder="Write your answer…" value={attempt.answers[i]} onChange={e=>{
            if(Date.now()>=attempt.end)return
            const answers=attempt.answers.slice()
            answers[i]=e.target.value;set({...attempt,answers})
          }}/>}
        </article>
      })}
      {attempt.done?<><button className="primary" disabled={saved||saving} onClick={record}><FileCheck2/>{saved?'Saved to Studio':'Save results to Studio'}</button> <button className="secondary" onClick={()=>set(undefined)}>New exam</button></>:<button className="primary" onClick={()=>{set({...attempt,done:true})}}>Submit exam</button>}
    </>}
  </div></div>
}
