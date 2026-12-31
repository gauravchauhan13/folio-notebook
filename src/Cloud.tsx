import {ChevronDown,CloudUpload,UsersRound,Mail,Phone} from 'lucide-react'
import {DrivePanel} from './DrivePanel'
import {disconnect,watchDrive} from './drive'
import {useEffect,useRef,useState} from 'react'
import {AnswerSettings} from './AnswerSettings'
import {client as auth,url,key,validURL} from './authClient'
import {User} from '@supabase/supabase-js'
import {api,isBrowserMode,Notebook,plain} from './data'
import {disable,remember,state,syncLibrary} from './sync'
import {Reading} from './exam'

const client=auth
type Room={id:string,title:string,owner:string,content:string}
type Post={id:number,author:string,message:string}
const message=(e:unknown)=>e instanceof Error?e.message:String((e as {message?:string})?.message||'Cloud request failed.')

function Rooms({user,book}:{user:User,book?:Notebook}){
  const [loaded,ready]=useState(false)
  const [unavailable,missing]=useState(false)
  function roomError(e:unknown){
    const code=(e as {code?:string})?.code
    if(['PGRST205','PGRST202','42P01'].includes(code||'')){
      missing(true)
      return
    }
    fail(code==='22P02'?'Check your invitation code.':'Could not complete the room request. Please try again.')
  }
  const [rooms,list]=useState<Room[]>([])
  const [room,select]=useState<Room>()
  const [posts,read]=useState<Post[]>([])
  const [code,invite]=useState('')
  const [text,edit]=useState('')
  const [error,fail]=useState('')
  const [busy,wait]=useState(false)
  const [include,includeSources]=useState(false)
  const [draft,preview]=useState<string>()
  const db=client!
  async function refresh(id?:string){
    const {data,error}=await db.from('folio_rooms').select('title,owner,id,content').order('created_at',{ascending:false})
    if(error)throw error
    ready(true);list(data);select(data.find(r=>r.id===id))
  }
  async function run(action:()=>Promise<void>){
    wait(true);fail('')
    try{await action()}catch(e){roomError(e)}
    finally{wait(false)}
  }
  useEffect(()=>{void run(()=>refresh())},[user.id])
  useEffect(()=>{
    let live=true
    read([])
    if(!room||unavailable)return
    async function poll(){
      const result=await db.from('folio_posts').select('id,author,message').eq('room',room!.id).order('id',{ascending:false}).limit(80)
      if(live){
        if(result.error)fail(result.error.message)
        else read(result.data.reverse())
      }
    }
    poll().catch(roomError)
    const timer=setInterval(()=>poll().catch(roomError),5000)
    return ()=>{live=false;clearInterval(timer)}
  },[room?.id,unavailable])
  async function prepare(){
    if(!book)return
    const lines=book.entries.filter(e=>e.kind!=='chat').map(e=>e.title+'\n'+plain(e,book.sources))
    if(include&&book.sources.length){
      const pages=await api<Reading[]>('/books/'+book.id+'/reading',{sources:book.sources.map(s=>s.id)})
      lines.push(...pages.map(p=>book.sources.find(s=>s.id===p.source)?.name+' · '+p.n+'\n'+p.text))
    }
    preview(lines.join('\n\n')||book.name)
  }
  if(unavailable)return <p role="status">Study rooms haven’t been set up yet. Your notebooks are still available on this device.</p>
  if(!loaded)return error?<div className="room"><p role="alert">Couldn’t load study rooms.</p>
    <button className="secondary" disabled={busy} onClick={()=>run(()=>refresh())}>Try again</button>
  </div>:<p role="status">Loading rooms…</p>
  return <div className="room">
    {error&&<p role="alert">{error}</p>}
    {!room?<><p>Anyone with a code can join and read the shared snapshot.</p>
      {rooms.map(r=><button className="secondary" key={r.id} onClick={()=>select(r)}>{r.title}</button>)}
      <input aria-label="Invitation code" placeholder="Invitation code" value={code} onChange={e=>invite(e.target.value.trim())}/>
      <button className="secondary" disabled={!code||busy} onClick={()=>run(async()=>{
        const {error}=await db.rpc('folio_join',{invite:code})
        if(error)throw error
        await refresh(code);invite('')
      })}>Join room</button>
      {book&&<><label><input type="checkbox" checked={include} onChange={e=>{includeSources(e.target.checked);preview(undefined)}}/> Include extracted source text</label>
        <button className="secondary" disabled={busy} onClick={()=>run(prepare)}>Preview sharing {book.name}</button>
        {draft!==undefined&&<><p>Review or remove sensitive text before sharing. The snapshot includes saved notes and highlights.</p>
          <textarea aria-label="Shared content" value={draft} onChange={e=>preview(e.target.value)}/>
          <button className="primary" disabled={busy||!draft.trim()||draft.length>500000} onClick={()=>run(async()=>{
            const {data,error}=await db.from('folio_rooms').insert({title:book.name,content:draft}).select('id').single()
            if(error)throw error
            preview(undefined);await refresh(data.id)
          })}>Create shared room</button>
          {draft.length>500000&&<p>Reduce the snapshot to 500,000 characters.</p>}</>}
      </>}
    </>:<>
      <button onClick={()=>run(()=>refresh())}>All rooms</button><strong>{room.title}</strong>
      <label>Invitation code<input readOnly value={room.id} onFocus={e=>e.target.select()}/></label>
      <button className="secondary" onClick={()=>run(()=>navigator.clipboard.writeText(room.id))}>Copy code</button>
      <details><summary>Read notebook</summary><div className="snapshot">{room.content}</div></details>
      <div className="discussion">{posts.map(p=><p key={p.id}><b>{p.author===user.id?'You':p.author===room.owner?'Host':'Member '+p.author.slice(0,5)}</b> {p.message}</p>)}</div>
      <textarea aria-label="Message" maxLength={2000} placeholder="Discuss this notebook…" value={text} onChange={e=>edit(e.target.value)}/>
      <button className="primary" disabled={busy||!text.trim()} onClick={()=>run(async()=>{
        const {data,error}=await db.from('folio_posts').insert({room:room.id,message:text.trim()}).select('id,author,message').single()
        if(error)throw error
        edit('');read(old=>old.some(p=>p.id===data.id)?old:[...old,data])
      })}>Post message</button>
      <button disabled={busy} className="delete-link" onClick={()=>run(async()=>{
        if(!confirm(room.owner===user.id?'Delete this room and its discussion for everyone?':'Leave this room?'))return
        const {error}=room.owner===user.id?await db.from('folio_rooms').delete().eq('id',room.id):await db.from('folio_members').delete().eq('room',room.id)
        if(error)throw error
        await refresh()
      })}>{room.owner===user.id?'Delete room':'Leave room'}</button>
    </>}
  </div>
}

export function useIdentity(){
  const [user,set]=useState<User>()
  useEffect(()=>{
    const listener=client?.auth.onAuthStateChange((event,session)=>{
      if(event==='SIGNED_OUT'){disable();disconnect()}
      set(session?.user)
    })
    return ()=>listener?.data.subscription.unsubscribe()
  },[])
  return user
}
export function BackgroundSync(){
  const user=useIdentity()
  useEffect(()=>user?watchDrive(user.id):undefined,[user?.id])
  useEffect(()=>{
    if(!user||!client||!isBrowserMode())return
    let timer=0
    function schedule(){
      clearTimeout(timer)
      if(!state(user!.id).enabled)return
      timer=window.setTimeout(async()=>{
        try{localStorage.folioSyncStatus=await syncLibrary(client!,user!.id,'auto')}
        catch(e){localStorage.folioSyncStatus=message(e)}
        window.dispatchEvent(new Event('folio-cloud-status'))
      },1800)
    }
    schedule()
    window.addEventListener('online',schedule)
    window.addEventListener('folio-saved',schedule)
    const check=setInterval(schedule,90000)
    return ()=>{clearTimeout(timer);clearInterval(check);window.removeEventListener('online',schedule);window.removeEventListener('folio-saved',schedule)}
  },[user?.id])
  return null
}

function ShareFile({book}:{book:Notebook}){
  const [error,fail]=useState('')
  async function download(){
    try{
      const notes=book.entries.filter(e=>e.kind!=='chat').map(e=>'## '+e.title+'\n\n'+plain(e,book.sources))
      const lines=['# '+book.name,...notes]
      for(let i=0;i<book.sources.length;i+=100){
        const sources=book.sources.slice(i,i+100)
        const rows=await api<Reading[]>('/books/'+book.id+'/reading',{sources:sources.map(s=>s.id)})
        for(const row of rows)lines.push('## '+sources.find(s=>s.id===row.source)?.name+' · '+row.n+'\n\n'+row.text)
      }
      const link=document.createElement('a')
      link.download=book.name+'.md'
      link.href=URL.createObjectURL(new Blob([lines.join('\n\n')],{type:'text/markdown'}))
      link.click()
      setTimeout(()=>URL.revokeObjectURL(link.href),5000)
    }catch(e){fail(message(e))}
  }
  return <details className="cloud-ui">
    <summary>Share {book.name}</summary>
    <p>Download a Markdown copy with saved notes, highlights and source text. Check for private information before sharing.</p>
    <button className="secondary" onClick={download}>Download notebook</button>
    {error&&<p role="alert">{error}</p>}
  </details>
}

export function Cloud({book}:{book?:Notebook}){
  return <><AccountSync book={book}/>{!client&&<AnswerSettings/>}{book&&<ShareFile book={book}/>}</>
}
function AccountSync({book}:{book?:Notebook}){
  const user=useIdentity()
  const [status,report]=useState('')
  const [busy,wait]=useState(false)
  const [showRooms,openRooms]=useState(false)
  const [enabled,toggle]=useState(false)
  const [methods,setMethods]=useState({email:false,phone:false})
  const [expanded,setExpanded]=useState<'email'|'phone'|null>(null)
  const emailOpen=expanded==='email'
  const phoneOpen=expanded==='phone'
  const [phone,setPhone]=useState('')
  useEffect(()=>{
    if(!client||user)return
    const controller=new AbortController()
    fetch(url+'/auth/v1/settings',{headers:{apikey:key!},signal:controller.signal})
      .then(r=>r.ok?r.json():null)
      .then(data=>{if(data?.external)setMethods(data.external)})
      .catch(()=>{})
    return ()=>controller.abort()
  },[user])
  const active=useRef(false)
  useEffect(()=>{
    if(!user)return
    toggle(state(user.id).enabled)
    const refresh=()=>report(localStorage.folioSyncStatus||'')
    window.addEventListener('folio-cloud-status',refresh)
    return ()=>window.removeEventListener('folio-cloud-status',refresh)
  },[user?.id])
  async function run(action:()=>Promise<string>){
    if(active.current)return
    active.current=true;wait(true)
    try{report(await action())}catch(e){report(message(e))}
    finally{active.current=false;wait(false)}
  }
  if(!client)return <details className="cloud-ui"><summary>Set up Google sign-in</summary>
    <p>Local mode. Configure Google in Supabase Auth and allow this return URL</p>
    <code>{location.origin}/</code>
    <p>{!validURL?'Add your Supabase project URL':'Add your Supabase publishable key'} in .env.local. Run npm.cmd run check:google, then npm.cmd run build and refresh.</p>
    <a href="https://supabase.com/dashboard" target="_blank" rel="noreferrer">Open Supabase</a>
  </details>
  return <><div className="cloud-ui">
    {status&&<p role="status">{status}</p>}
    {!user?<><div className="signin-methods">{(['google','github'] as const).map(provider=>{
      const name=provider==='google'?'Google':'GitHub'
      return <button key={provider} disabled={busy} className="secondary" onClick={()=>run(async()=>{
        const {error}=await client.auth.signInWithOAuth({provider,options:{redirectTo:location.origin+'/'}})
        if(error)throw error
        return 'Opening '+name+'…'
      })}>Sign in with {name}</button>
    })}
    {methods.email&&<>
      <button type="button" className="secondary" disabled={busy} aria-expanded={emailOpen} aria-controls="email-sign-in" onClick={()=>setExpanded(emailOpen?null:'email')}>Sign in with email</button>
      {emailOpen&&<div id="email-sign-in">
      <form className="auth-fields" onSubmit={event=>{
        event.preventDefault()
        const email=String(new FormData(event.currentTarget).get('email')).trim()
        void run(async()=>{
          const {error}=await client.auth.signInWithOtp({email,options:{emailRedirectTo:location.origin+'/'}})
          if(error)throw error
          return 'Check your inbox. Open the sign-in link in this browser.'
        })
      }}>
        <input name="email" type="email" autoComplete="email" aria-label="Email address" required placeholder="Email address"/>
        <button disabled={busy} className="secondary">Send sign-in link</button>
      </form>
      </div>}
    </>}
    {methods.phone&&<>
      <button type="button" className="secondary" disabled={busy} aria-expanded={phoneOpen} aria-controls="phone-sign-in" onClick={()=>setExpanded(phoneOpen?null:'phone')}>Sign in with phone</button>
      {phoneOpen&&<form id="phone-sign-in" className="auth-fields" onSubmit={event=>{
        event.preventDefault()
        const value=String(new FormData(event.currentTarget).get('value')).trim()
        void run(async()=>{
          if(phone){
            const {error}=await client.auth.verifyOtp({phone,token:value,type:'sms'})
            if(error)throw error
            setPhone('')
            return 'Signed in'
          }
          const {error}=await client.auth.signInWithOtp({phone:value})
          if(error)throw error
          setPhone(value)
          return 'Enter the code sent by SMS.'
        })
      }}>
        {phone?<input key="sms" name="value" inputMode="numeric" autoComplete="one-time-code" required aria-label="SMS code" placeholder="SMS code"/>:
          <input key="phone" name="value" type="tel" autoComplete="tel" required aria-label="Phone number" placeholder="+1 555 123 4567"/>}
        <button disabled={busy} className="secondary">{phone?'Verify code':'Send SMS code'}</button>
        {phone&&<button type="button" disabled={busy} onClick={()=>setPhone('')}>Change number</button>}
      </form>}
    </>}
    </div>
    </>:<>
      <div className="account-identity">{user.email?<Mail/>:<Phone/>}<span>{user.email||user.phone}</span></div>
      <AnswerSettings key={'answers-'+user.id} id={user.id}/>
      <DrivePanel key={user.id} id={user.id} busy={busy} exit={()=>run(async()=>{
        disable();toggle(false)
        const {error}=await client.auth.signOut({scope:'local'})
        if(error)throw error
        return ''
      })}>

      {isBrowserMode()&&<details className="account-option">
        <summary><CloudUpload/>Private backups<ChevronDown/></summary>
        <div className="option-body">
        <button className="secondary" disabled={busy} onClick={()=>run(()=>syncLibrary(client,user.id,'push'))}>Upload this library</button>
        <button className="secondary" disabled={busy} onClick={()=>run(()=>syncLibrary(client,user.id,'pull'))}>Restore latest copy</button>
        <button disabled={busy} onClick={()=>run(()=>syncLibrary(client,user.id,'check'))}>Check cloud status</button>
        <label><input type="checkbox" checked={enabled} onChange={e=>{
          const on=e.target.checked
          if(on&&!confirm('Automatically upload this device’s entire browser library to this account, including offline changes when you reconnect?'))return
          remember(user.id,{...state(user.id),enabled:on});toggle(on)
          if(on)window.dispatchEvent(new Event('folio-saved'))
        }}/>Sync changes automatically</label>
        <p>Use Restore to apply another device’s updates. Conflicts pause uploads.</p>
        </div>
      </details>}
      <details className="account-option" onToggle={e=>openRooms(e.currentTarget.open)}>
        <summary><UsersRound/>Study rooms<ChevronDown/></summary>
        {showRooms&&<div className="option-body"><Rooms key={user.id} user={user} book={book}/></div>}
      </details>
      </DrivePanel>
    </>}
  </div>
    {!user&&<AnswerSettings/>}
  </>
}
