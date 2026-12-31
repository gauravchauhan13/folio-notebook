import {ReactNode,useEffect,useReducer,useState} from 'react'
import {ChevronDown,CloudUpload,HardDrive,LogOut} from 'lucide-react'
import {autoDrive,clientId,connect,disconnect,driveAction,info,loadGoogle,mode,pullDrive,pushDrive} from './drive'

export function DrivePanel({id,exit,busy,children}:{children:ReactNode,id:string,exit:()=>void,busy:boolean}){
  const [leaving,ask]=useState(false)
  const [ready,prepare]=useState(false)
  const [selected,choose]=useState('')
  const [,refresh]=useReducer(x=>x+1,0)
  useEffect(()=>{
    window.addEventListener('folio-drive',refresh)
    return ()=>window.removeEventListener('folio-drive',refresh)
  },[])
  const state=info(id)
  const blocked=busy||state.running
  const file=state.files.find(f=>f.id===selected)||state.files[0]
  function signOut(){
    disconnect(id)
    exit()
  }
  async function backup(logout=false){
    if(!confirm('Upload the entire '+mode()+' library, including all notebooks, original files and personal notes, to '+state.email+'?'))return
    const saved=await driveAction(()=>pushDrive(id))
    if(saved&&logout)signOut()
  }
  return <>
    <details className="account-option">
      <summary><HardDrive/><span>Google Drive</span>{state.connected?<small>{state.auto?(state.running?'Syncing…':state.queued?'Pending':'Auto-sync on'):'Connected'}</small>:state.resume&&<small>Reconnect</small>}<ChevronDown/></summary>
      <div className="option-body drive-tools">
    {state.status&&<p role="status">{state.status}</p>}
    {!clientId?<p>Add the Google web client ID to enable Drive backups.</p>:!state.connected?
      <><p>Back up or restore this {mode()} library. Folio can only access files you open or create with it.</p>
        {state.resume&&<><p>Reconnect the same Google account to resume auto-sync on this device.</p>
          <button disabled={blocked} onClick={()=>autoDrive(id,false)}>Turn off auto-sync</button></>}
        {ready?<button disabled={blocked} className="primary" onClick={()=>driveAction(()=>connect(id))}>Choose Google account</button>:
          <button disabled={blocked} className="secondary" onClick={()=>driveAction(async()=>{
            await loadGoogle();prepare(true);return 'Ready to request Drive permission.'
          })}>Connect Google Drive</button>}
      </>:<>
        <strong>{state.email}</strong>
        <p>{mode()==='desktop'?'Desktop':'Browser'} library · Full ZIP backup in the Folio folder. Anyone you share the ZIP with can read its contents.</p>
        <button disabled={blocked} className="secondary" onClick={()=>backup()}><CloudUpload/>Back up now</button>
        <label><input type="checkbox" checked={!!state.auto} disabled={blocked} onChange={e=>{
          if(e.target.checked&&!confirm('Back up this entire library and future changes to '+state.email+' automatically on this device? Folio will remember this choice when you reconnect this Drive account.'))return
          autoDrive(id,e.target.checked)
        }}/>Auto-sync to Google Drive</label>
        <p>Saved changes back up while Folio is open and connected. Restore is manual.</p>
        {file&&<>
          <small>Last backup · {new Date(state.files[0].modifiedTime).toLocaleString()}</small>
          <select aria-label="Drive backups" value={file.id} disabled={blocked} onChange={e=>choose(e.target.value)}>
            {state.files.map(f=><option key={f.id} value={f.id}>{new Date(f.modifiedTime).toLocaleString()} · {Math.ceil(Number(f.size)/1024)} KB</option>)}
          </select>
          <button disabled={blocked} className="secondary" onClick={()=>{
            if(confirm('Replace all notebooks in this '+mode()+' library with the selected Drive backup? Export local changes first.'))void driveAction(()=>pullDrive(id,file.id))
          }}>Restore from Drive</button>
        </>}
        <button disabled={blocked} onClick={()=>{disconnect(id);choose('')}}>Disconnect Drive</button>
      </>}
      </div>
    </details>
    {children}
    {leaving?<div className="exit-choices">
      <strong>Before you sign out</strong>
      <p>{state.connected?'Save the latest copy to Drive before signing out?':clientId?'Connect Drive above to back up first.':''} Local files stay on this device.</p>
      {state.connected&&<button className="primary" disabled={blocked} onClick={()=>backup(true)}>Sync to Drive & sign out</button>}
      <button className="secondary" disabled={blocked} onClick={signOut}>Sign out without syncing</button>
      <button disabled={blocked} onClick={()=>ask(false)}>Cancel</button>
    </div>:<button className="account-logout" disabled={blocked} onClick={()=>ask(true)}><LogOut/>Sign out</button>}
  </>
}
