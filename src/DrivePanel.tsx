import {useEffect,useReducer,useState} from 'react'
import {CloudUpload,HardDrive,LogOut} from 'lucide-react'
import {autoDrive,clientId,connect,disconnect,driveAction,info,loadGoogle,mode,pullDrive,pushDrive} from './drive'

export function DrivePanel({id,exit,busy}:{id:string,exit:()=>void,busy:boolean}){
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
    disconnect()
    exit()
  }
  async function backup(logout=false){
    if(!confirm('Upload the entire '+mode()+' library, including all notebooks, original files and personal notes, to '+state.email+'?'))return
    const saved=await driveAction(()=>pushDrive(id))
    if(saved&&logout)signOut()
  }
  return <div className="drive-tools">
    <h3><HardDrive/>Google Drive</h3>
    {state.status&&<p role="status">{state.status}</p>}
    {!clientId?<p>Add the Google web client ID to enable Drive backups.</p>:!state.connected?
      <><p>Choose a Drive account to back up or restore this {mode()} library. Only files created or opened with Folio are accessible.</p>
        {ready?<button disabled={blocked} className="primary" onClick={()=>driveAction(()=>connect(id))}>Choose Google account</button>:
          <button disabled={blocked} className="secondary" onClick={()=>driveAction(async()=>{
            await loadGoogle();prepare(true);return 'Ready to request Drive permission.'
          })}>Connect Google Drive</button>}
      </>:<>
        <strong>{state.email}</strong>
        <p>{mode()==='desktop'?'Desktop':'Browser'} library · Full ZIP backup in the Folio folder. Anyone you share the ZIP with can read its contents.</p>
        <button disabled={blocked} className="secondary" onClick={()=>backup()}><CloudUpload/>Back up now</button>
        <label><input type="checkbox" checked={!!state.auto} disabled={blocked} onChange={e=>{
          if(e.target.checked&&!confirm('Back up this entire library and future changes to '+state.email+' while this tab stays connected?'))return
          autoDrive(id,e.target.checked)
        }}/>Auto-sync this session</label>
        {file&&<>
          <small>Last backup · {new Date(state.files[0].modifiedTime).toLocaleString()}</small>
          <select aria-label="Drive backups" value={file.id} disabled={blocked} onChange={e=>choose(e.target.value)}>
            {state.files.map(f=><option key={f.id} value={f.id}>{new Date(f.modifiedTime).toLocaleString()} · {Math.ceil(Number(f.size)/1024)} KB</option>)}
          </select>
          <button disabled={blocked} className="secondary" onClick={()=>{
            if(confirm('Replace all notebooks in this '+mode()+' library with the selected Drive backup? Export local changes first.'))void driveAction(()=>pullDrive(id,file.id))
          }}>Restore from Drive</button>
        </>}
        <button disabled={blocked} onClick={()=>{disconnect();choose('')}}>Disconnect Drive</button>
      </>}
    {leaving?<div className="exit-choices">
      <strong>Before you sign out</strong>
      <p>{state.connected?'Save the latest copy to Drive before signing out?':'Connect Drive above to save your work before signing out.'} Local files stay on this device.</p>
      {state.connected&&<button className="primary" disabled={blocked} onClick={()=>backup(true)}>Sync to Drive & sign out</button>}
      <button className="secondary" disabled={blocked} onClick={signOut}>Sign out without syncing</button>
      <button disabled={blocked} onClick={()=>ask(false)}>Cancel</button>
    </div>:<button disabled={blocked} onClick={()=>clientId?ask(true):signOut()}><LogOut/>Sign out</button>}
  </div>
}
