import {api} from './data'

export type Task={id:string,title:string,day:string,done:boolean,type:'Task'|'Deadline'|'Exam'}
export type Position={x:number,y:number,w:number,h:number}
export type Progress={last:number,visited:number[],marks:number[],at:number}
export type DeskData={tasks?:Task[],layout?:Record<string,Position>,[key:`reading-${string}`]:Progress|undefined}
export const deskPath=(id:string)=>'/books/'+id+'/desk'
export const pagesRead=(data:DeskData,id:string):Progress=>data[`reading-${id}`]||{last:1,visited:[],marks:[],at:0}
export const getDesk=(id:string)=>api<DeskData>(deskPath(id))
const pending=new Map<string,Promise<unknown>>()
export function saveDesk(id:string,change:DeskData){
  const next=(pending.get(id)||Promise.resolve()).catch(()=>{}).then(()=>api(deskPath(id),change,'PUT'))
  pending.set(id,next)
  return next.finally(()=>{if(pending.get(id)===next)pending.delete(id)})
}

window.addEventListener('beforeunload',event=>{
  if(pending.size){event.preventDefault();event.returnValue=true}
})

export function dateKey(d=new Date()){
  return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10)
}
