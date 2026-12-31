import {useEffect,useState} from 'react'
import {Pause,Play,RotateCcw,Timer} from 'lucide-react'
import {dateKey} from './deskData'

type Clock={focus:number,rest:number,phase:'focus'|'rest',end:number,left:number,day:string,rounds:number}
const initial:Clock={focus:25,rest:5,phase:'focus',end:0,left:1500,day:dateKey(),rounds:0}
function read():Clock{
  return JSON.parse(localStorage.getItem('folio-clock')||'null')||initial
}
export function useFocus(){
  const [clock,set]=useState(read)
  const [now,tick]=useState(Date.now())
  function update(next:Clock){
    localStorage.setItem('folio-clock',JSON.stringify(next))
    set(next);tick(Date.now())
  }
  useEffect(()=>{
    const sync=()=>set(read())
    window.addEventListener('storage',sync)
    const id=clock.end?window.setInterval(()=>tick(Date.now()),500):0
    return ()=>{clearInterval(id);window.removeEventListener('storage',sync)}
  },[clock.end])
  const left=clock.end?Math.max(0,Math.ceil((clock.end-now)/1000)):clock.left
  useEffect(()=>{
    if(clock.end&&left===0){
      const phase=clock.phase==='focus'?'rest':'focus'
      window.dispatchEvent(new CustomEvent('focus-end',{detail:phase==='rest'?'Focus session complete. Time for a break.':'Break complete. Ready to focus?'}))
      update({...clock,phase,end:0,left:clock[phase]*60,day:dateKey(),rounds:(clock.day===dateKey()?clock.rounds:0)+Number(phase==='rest')})
    }
  },[left,clock])
  const display=String(Math.floor(left/60)).padStart(2,'0')+':'+String(left%60).padStart(2,'0')
  const label=clock.phase==='focus'?'Focus':'Break'
  useEffect(()=>{
    document.title=clock.end?display+' · '+label+' · Folio':'Folio · Study notebook'
  },[display,clock.end,label])
  return {clock,update,left,display,label}
}
type TimerState=ReturnType<typeof useFocus>
export function FocusPanel({timer}:{timer:TimerState}){
  const {clock,update,left,display,label}=timer
  function reset(phase:Clock['phase']){update({...clock,end:0,phase,left:clock[phase]*60})}
  return <div className="focus-panel">
    <div className="desk-row"><button aria-pressed={clock.phase==='focus'} onClick={()=>reset('focus')}>Focus</button>
      <button aria-pressed={clock.phase==='rest'} onClick={()=>reset('rest')}>Break</button></div>
    <div className="clock-face" style={{background:'conic-gradient(var(--ink) '+(100-left/(clock[clock.phase]*.6))+'%,var(--surface) 0)'}}>
      <div><Timer/>{label}<strong>{display}</strong></div>
    </div>
    <div className="desk-row">
      <button className="primary" onClick={()=>update({...clock,left,end:clock.end?0:Date.now()+left*1000})}>{clock.end?<Pause/>:<Play/>}{clock.end?'Pause':left===clock[clock.phase]*60?'Start':'Resume'}</button>
      <button className="secondary" onClick={()=>reset(clock.phase)}><RotateCcw/>Reset</button>
    </div>
    <p>{clock.day===dateKey()?clock.rounds:0} focus sessions completed today</p>
    <div className="desk-row">{(['focus','rest'] as const).map(phase=><label key={phase}>{phase==='focus'?'Focus':'Break'} minutes
      <select disabled={!!clock.end} value={clock[phase]} onChange={e=>update({...clock,[phase]:+e.target.value,left:phase===clock.phase?+e.target.value*60:left})}>
        {[1,5,10,15,20,25,30,45,50,60].map(n=><option key={n}>{n}</option>)}
      </select></label>)}</div>
  </div>
}
