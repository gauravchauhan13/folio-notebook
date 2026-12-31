import {PointerEvent,useRef,useState} from 'react'
import {GripHorizontal,MoveDiagonal2,Plus} from 'lucide-react'
import {Entry} from './data'
import {Position} from './deskData'
import {paper} from './Stationery'

type Layout=Record<string,Position>
export function NoteBoard({notes,edit,layout,save}:{notes:Entry[],edit:(e?:Entry)=>void,layout:Layout,save:(next:Layout)=>void}){
  const drag=useRef<{id:string,x:number,y:number,base:Position,resize:boolean}|undefined>(undefined)
  const [active,raise]=useState('')
  const [preview,move]=useState<Position>()
  function begin(e:PointerEvent<HTMLButtonElement>,id:string,base:Position,resize=false){
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current={id,x:e.clientX,y:e.clientY,base,resize}
    raise(id)
  }
  function adjust(e:PointerEvent){
    if(!drag.current)return
    const {x,y,base,resize}=drag.current
    const dx=e.clientX-x,dy=e.clientY-y
    move(resize?{...base,w:Math.max(150,Math.min(700,base.w+dx)),h:Math.max(120,Math.min(650,base.h+dy))}:
      {...base,x:Math.max(0,base.x+dx),y:Math.max(0,base.y+dy)})
  }
  function end(){
    if(preview&&drag.current)save({...layout,[drag.current.id]:preview})
    drag.current=undefined;move(undefined)
  }
  return <>
    <div className="desk-row"><button className="primary" onClick={()=>edit()}><Plus/>New sticky note</button>
      <button className="secondary" onClick={()=>save({})}>Arrange notes</button><span>Drag the top handle to move. Drag a corner to resize.</span></div>
    <div className="board" onPointerMove={adjust} onPointerUp={end} onPointerCancel={end}>
      {!notes.length&&<p>Add a sticky note here or in Studio.</p>}
      {notes.map((e,i)=>{
        const columns=window.innerWidth<600?1:window.innerWidth<900?2:3
        const pos=active===e.id&&preview?preview:layout[e.id]||{x:16+242*(i%columns),y:16+200*Math.floor(i/columns),w:222,h:180}
        return <div key={e.id} style={{left:pos.x,top:pos.y,width:pos.w,height:pos.h,background:paper(e.parts[0].sticky),zIndex:e.id===active?2:1}}>
          <button className="move-pin" title="Move note" onPointerDown={ev=>begin(ev,e.id,pos)}><GripHorizontal/></button>
          <button className="pin-text" onClick={()=>edit(e)}>{e.parts[0].text}</button>
          <button className="resize-pin" title="Resize note" onPointerDown={ev=>begin(ev,e.id,pos,true)}><MoveDiagonal2/></button>
        </div>
      })}
    </div>
  </>
}
