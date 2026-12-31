import {Bookmark} from 'lucide-react'
import {getDesk,pagesRead,Progress,saveDesk} from './deskData'
import {MarkedText,Palette,paper} from './Stationery'
import {originalFile} from './localEngine'
import {openPdf} from './browserParser'
import type {Entry} from './data'
import {useState,useEffect} from 'react'
import {ChevronLeft,ChevronRight,Download,ZoomIn,ZoomOut} from 'lucide-react'
import {List,Search} from 'lucide-react'
import {Rich} from './Content'
import {api,downloadSource,isBrowserMode,Page,Ref,Source,pageName} from './data'

function PdfPreview({id,n,zoom}:{id:string,n:number,zoom:number}){
  const [image,setImage]=useState('')
  const [error,fail]=useState('')
  useEffect(()=>{
    let live=true
    async function render(){
      const file=await originalFile(id)
      if(!file) throw Error('Original unavailable. Open Extracted text to read this page.')
      const doc=await openPdf(await file.arrayBuffer())
      try{
        const page=await doc.getPage(n)
        const size=page.getViewport({scale:1})
        const viewport=page.getViewport({scale:2000/Math.max(size.width,size.height)})
        const canvas=document.createElement('canvas')
        canvas.width=viewport.width
        canvas.height=viewport.height
        await page.render({canvas,viewport}).promise
        if(live)setImage(canvas.toDataURL())
      }finally{await doc.destroy()}
    }
    render().catch(e=>{if(live)fail(e.message)})
    return ()=>{live=false}
  },[id,n])
  return image?<img src={image} style={{width:zoom*100+'%'}} alt={'Page '+n}/>:<p>{error||'Rendering page…'}</p>
}

export function Viewer({bid,source,location,annotations,save,refresh}:{refresh:()=>Promise<void>,bid:string,source:Source,location:Ref,annotations:Entry[],save:(ref:Ref,text:string)=>Promise<Entry>}){
  const [items,updateItems]=useState(annotations)
  const [color,choose]=useState('yellow')
  const [offset,position]=useState(0)
  const [selection,pick]=useState('')
  const [comment,edit]=useState('')
  const [saving,busy]=useState(false)
  const [highlight,mark]=useState(location.quote||'')
  const [n,setN]=useState(location.n)
  const [outline,update]=useState<{n:number,title:string}[]>([])
  const [filter,search]=useState('')
  const [expanded,toggle]=useState(true)
  const [zoom,setZoom]=useState(1)
  const [data,set]=useState<Page>()
  const [error,fail]=useState('')
  const [tab,select]=useState(location.field==='notes'?'notes':location.offset===-1?'text':annotations.some(e=>e.parts[0].ref?.n===location.n&&e.parts[0].ref?.quote===location.quote)?'text':'view')
  const [progress,track]=useState<Progress>()
  function record(p:Progress){
    track(p)
    saveDesk(bid,{['reading-'+source.id]:p}).catch(e=>alert(e.message))
  }
  useEffect(()=>{
    let live=true
    getDesk(bid).then(data=>{if(live)track(pagesRead(data,source.id))}).catch(e=>fail(e.message))
    return ()=>{live=false}
  },[bid,source.id])
  useEffect(()=>{
    if(progress&&data)record({...progress,last:n,visited:[...new Set([...progress.visited,n])],at:Date.now()})
  },[data,!!progress])
  const marked=progress?.marks.includes(n)
  const path='/sources/'+source.id
  const [scanning,status]=useState('')
  async function scan(){
    if(data?.text.trim()&&!confirm('Replace the extracted text for this page with English OCR? Existing text highlights may no longer match.'))return
    const page=n
    status('Starting OCR…')
    try{
      const {recognizePages}=await import('./ocr')
      const count=await recognizePages(source.id,[page],status,undefined,true)
      if(!count){alert('No readable text detected on this page.');return}
      const updated=await api<Page>(path+'/pages/'+page)
      set(updated);select('text')
      update(old=>old.map(item=>item.n===page?{...item,title:updated.title}:item))
      await refresh()
    }catch(e){alert((e as Error).message)}
    finally{status('')}
  }
  useEffect(()=>{api<{n:number,title:string}[]>(path+'/outline').then(update).catch(e=>fail(e.message))},[path])
  useEffect(()=>{
    let live=true
    set(undefined);fail("")
    api<Page>(path+'/pages/'+n).then(p=>{if(live)set(p)}).catch(e=>fail(e.message))
    return ()=>{live=false}
  },[n,path])
  function move(i:number){if(!scanning&&i>=1&&i<=source.count){setN(i);select('view');setZoom(1)}}
  useEffect(()=>{pick('');edit('');mark(n===location.n?location.quote||'':'')},[tab,n])
  const quote=highlight||items.find(e=>e.parts[0].ref?.n===n&&e.parts[0].ref?.field===tab)?.parts[0].ref?.quote
  async function annotate(){
    busy(true)
    try{
      const item=await save({source:source.id,n,field:tab,quote:selection,color,offset},comment.trim()||selection)
      updateItems(old=>[...old,item]);mark(selection);pick('');edit('')
    }catch(e){alert((e as Error).message)}
    finally{busy(false)}
  }
  const text=tab==='notes'?data?.notes:data?.text
  const passages=items.filter(e=>e.parts[0].ref?.n===n&&e.parts[0].ref.field===tab)
  const refs=passages.map(e=>e.parts[0].ref!).reverse()
  if(quote&&!refs.some(r=>r.quote===quote))refs.push({source:source.id,n,field:tab,quote})
  useEffect(()=>{
    function onSelection(){
      const selection=window.getSelection()
      if(selection?.anchorNode?.parentElement?.closest('.reader-body .reading')) capture()
    }
    document.addEventListener('selectionchange',onSelection)
    return ()=>document.removeEventListener('selectionchange',onSelection)
  },[text])
  function capture(){
    const value=window.getSelection()?.toString().trim()||''
    const selection=window.getSelection()
    if(value&&text?.includes(value)&&selection?.rangeCount){
      const range=selection.getRangeAt(0)
      const node=range.startContainer
      const root=(node instanceof Element?node:node.parentElement)?.closest('.reading')
      if(!root||!root.contains(range.endContainer))return
      const before=range.cloneRange()
      before.selectNodeContents(root)
      before.setEnd(range.startContainer,range.startOffset)
      position(before.toString().length+range.toString().indexOf(value))
      pick(value.slice(0,5000))
    }
  }
  const titles=outline.filter(p=>(p.n+' '+p.title).toLowerCase().includes(filter.toLowerCase()))
  return <>
    <div className="toolbar">
      <button title="Toggle outline" className="icon" aria-pressed={expanded} onClick={()=>toggle(!expanded)}><List/></button>
      <button className="icon" disabled={n===1} onClick={()=>move(n-1)} title="Previous"><ChevronLeft/></button>
      <label>{pageName(source)} <input className="page-input" aria-label="Page number" key={n} type="number" min={1} max={source.count} defaultValue={n} onKeyDown={e=>{if(e.key==='Enter')move(+e.currentTarget.value)}} onBlur={e=>move(+e.target.value)}/> of {source.count}</label>
      <button className="icon" disabled={n===source.count} onClick={()=>move(n+1)} title="Next"><ChevronRight/></button>
      <div className="space"/>
      <button className="icon" disabled={!progress} title={marked?'Remove bookmark':'Bookmark page'} aria-pressed={!!marked} onClick={()=>progress&&record({...progress,marks:marked?progress.marks.filter(x=>x!==n):[...progress.marks,n]})}><Bookmark fill={marked?'currentColor':'none'}/></button>
      <button title="Zoom out" className="icon" disabled={zoom<=1} onClick={()=>setZoom(zoom-.5)}><ZoomOut/></button>
      <button title="Zoom in" className="icon" disabled={zoom>=3} onClick={()=>setZoom(zoom+.5)}><ZoomIn/></button>
      <a className="icon" href={'/api'+path+'/original'} title="Download original" download onClick={e=>{if(isBrowserMode()){e.preventDefault();downloadSource(source.id)}}}><Download/></a>
    </div>
    <div className="reader">
    {expanded&&<aside className="outline">
      <label><Search/><input placeholder="Find a title" value={filter} onChange={e=>search(e.target.value)}/></label>
      {titles.map(p=><button key={p.n} className={p.n===n?'current':''} onClick={()=>move(p.n)}>
        <small>{p.n}</small><span>{p.title}</span>
      </button>)}
      {!titles.length&&<small>No matching titles</small>}
    </aside>}
    <div className="reader-body">
    <div className="tabs">
      <button className={tab==='view'?'active':''} onClick={()=>select('view')}>{source.preview==='pdf'?'Original page':source.preview==='outline'?'Outline':'Slide preview'}</button>
      <button className={tab==='text'?'active':''} onClick={()=>select('text')}>Extracted text</button>
      {source.preview!=='pdf'&&<button className={tab==='notes'?'active':''} onClick={()=>select('notes')}>Speaker notes</button>}
    </div>
    {error||!data?<p>{error||'Loading…'}</p>:<>
      {tab==='view'&&source.preview!=='outline'?<div className="viewport">
        {source.preview==='pdf'&&isBrowserMode()&&!data.boxes.length?<PdfPreview id={source.id} n={n} zoom={zoom}/>:source.preview==='pdf'&&!isBrowserMode()?<img alt={data.title} style={{width:zoom*100+'%'}} src={'/api'+path+'/image/'+n}/>:<div className="slide" style={{aspectRatio:data.ratio,width:zoom*100+'%',background:data.background}}>
          {data.boxes.map((b,i)=><div key={i} style={{position:'absolute',overflow:'hidden',left:b.x+'%',top:b.y+'%',width:b.w+'%',height:b.h+'%',fontSize:(b.size||1.85)+'cqw',background:b.bg,fontWeight:b.bold?700:400,color:b.color||'#222'}}>
            {b.text}
            {b.image&&<img alt="Slide illustration" src={'/api'+path+'/image/'+b.image}/>}
            {b.rows&&<table><tbody>{b.rows.map((r,j)=><tr key={j}>{r.map((cell,k)=><td key={k}>{cell}</td>)}</tr>)}</tbody></table>}
          </div>)}
        </div>}
      </div>:<div className="reading" onMouseUp={capture}>{text?(<MarkedText text={text} refs={refs}/>):tab==='notes'?'No speaker notes found.':'No searchable text on this page.'}</div>}
      {source.preview==='pdf'&&tab==='text'&&<div className="scan-tools">
        <button className="secondary" disabled={!!scanning} onClick={scan}>{scanning||'Run OCR on this page'}</button>
        <small>{data.ocr?'Recognized text · Check against the original.':'English · Processed on this device'}</small>
      </div>}
      {tab!=='view'&&<div className="passages">
        {selection?<><mark style={{background:paper(color)}}>{selection}</mark><Palette value={color} choose={choose}/>
          <textarea aria-label="Annotation" placeholder="Add a comment (optional)" value={comment} onChange={e=>edit(e.target.value)}/>
          <button className="primary" disabled={saving} onClick={annotate}>Save highlight</button>
          <button className="secondary" onClick={()=>pick('')}>Cancel</button></>:<p>Select text above to highlight it and add a note.</p>}
        {passages.map(e=>
          <button key={e.id} onClick={()=>mark(e.parts[0].ref!.quote!)}>
            <mark style={{background:paper(e.parts[0].ref!.color)}}>{e.parts[0].ref!.quote}</mark>{e.parts[0].text!==e.parts[0].ref!.quote&&e.parts[0].text}
          </button>)}
      </div>}
      {quote&&tab==='view'&&<div className="evidence"><b>Cited passage</b><Rich text={quote}/></div>}
      {source.preview!=='pdf'&&<p className="muted">{source.preview==='outline'?'Legacy PPT outline only.':'Reconstructed preview. Formatting and graphics can differ.'} Download the original for full fidelity.</p>}
    </>}
    </div></div>
  </>
}

