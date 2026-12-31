import {isBrowserMode} from './data'
import {revision,snapshot,restoreSnapshot} from './archive'

const scope='https://www.googleapis.com/auth/drive.file'
const api='https://www.googleapis.com/drive/v3'
const upload='https://www.googleapis.com/upload/drive/v3/files'
export const clientId=import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim()
export const mode=()=>isBrowserMode()?'browser':'desktop'
type ResponseToken={access_token:string,expires_in:number,error?:string,scope:string}
type GoogleAPI={accounts:{oauth2:{initTokenClient:(config:{
  client_id:string,scope:string,include_granted_scopes:boolean,callback:(data:ResponseToken)=>void,
  error_callback:()=>void
})=>{requestAccessToken:(options:{prompt:string})=>void}}}}
declare global {interface Window{google?:GoogleAPI}}

export type DriveFile={id:string,modifiedTime:string,size:string,appProperties:{revision:string}}
type Session={id:string,token:string,expires:number,email:string,owner:string,files:DriveFile[],auto:boolean,current?:string}
let session:Session|undefined
let pending:Promise<void>|undefined
let generation=0
let running=false
let status=''
let queued=false
const preferenceKey=(id:string)=>'folio-drive-auto:'+mode()+':'+id
const fingerprint=(file?:DriveFile)=>file?JSON.stringify([file.id,file.appProperties.revision,file.modifiedTime]):''
function preference(id:string){
  try{return JSON.parse(localStorage.getItem(preferenceKey(id))||'null') as {owner:string,head:string}|null}
  catch{return null}
}
function rememberDrive(s:Session){
  if(s.auto&&session===s)localStorage.setItem(preferenceKey(s.id),JSON.stringify({owner:s.owner,head:fingerprint(s.files[0])}))
}
function stopAuto(id:string){
  localStorage.removeItem(preferenceKey(id))
  if(session?.id===id)session.auto=false
  queued=false
}
const scheduleBackup=()=>window.dispatchEvent(new Event('folio-drive-queue'))
const notify=()=>window.dispatchEvent(new Event('folio-drive'))
export function info(id:string){
  const s=session?.id===id?session:undefined
  return {connected:!!s,resume:!s&&!!preference(id),queued,auto:s?.auto,email:s?.email,files:s?.files||[],status,running}
}
export function disconnect(forgetId?:string){
  if(forgetId)stopAuto(forgetId)
  queued=false
  generation++
  session=undefined
  status=''
  notify()
}
export function loadGoogle(){
  if(window.google?.accounts?.oauth2)return Promise.resolve()
  if(!pending)pending=new Promise<void>((resolve,reject)=>{
    const script=document.createElement('script')
    script.src='https://accounts.google.com/gsi/client'
    script.onload=()=>resolve()
    script.onerror=()=>{pending=undefined;reject(Error('Google could not load. Check your connection.'))}
    document.head.appendChild(script)
  })
  return pending
}
function authorize(){
  return new Promise<ResponseToken>((resolve,reject)=>{
    const auth=window.google!.accounts.oauth2.initTokenClient({
      client_id:clientId,scope,include_granted_scopes:false,
      callback:result=>{
        if(result.error||!result.access_token||!result.scope?.split(' ').includes(scope)){
          reject(Error('Drive permission was not granted.'))
        }else resolve(result)
      },
      error_callback:()=>reject(Error('Google sign-in was closed or blocked. Allow pop-ups and try again.'))
    })
    auth.requestAccessToken({prompt:'select_account'})
  })
}
function check(s:Session){
  if(s!==session)throw Error('Drive disconnected.')
  if(s.expires<=Date.now()){
    disconnect()
    throw Error('Drive access expired. Reconnect to continue.')
  }
  if(!navigator.onLine)throw Error('Offline. Local changes are safe. Reconnect before syncing.')
}
async function request(s:Session,url:string,options:RequestInit={}){
  check(s)
  const res=await fetch(url,{...options,headers:{...options.headers,Authorization:'Bearer '+s.token},signal:AbortSignal.timeout(180000)})
  if(res.status===401){
    disconnect()
    throw Error('Drive access expired. Please reconnect.')
  }
  if(!res.ok){
    const detail=await res.json().catch(()=>null)
    throw Error(detail?.error?.message||'Drive request failed ('+res.status+'). Please retry.')
  }
  check(s)
  return res
}
async function list(s:Session,folder=false){
  const kind=folder?'folder':mode()
  const params=new URLSearchParams({
    q:"trashed=false and 'me' in owners and appProperties has { key='folio' and value='"+kind+"' } and appProperties has { key='account' and value='"+s.id+"' }",
    fields:'files(id,size,modifiedTime,appProperties)',pageSize:'30',orderBy:'modifiedTime desc',spaces:'drive'
  })
  return (await (await request(s,api+'/files?'+params)).json()).files as DriveFile[]
}
async function folderId(s:Session){
  const [folder]=await list(s,true)
  if(folder)return folder.id
  const response=await request(s,api+'/files?fields=id',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({name:'Folio',mimeType:'application/vnd.google-apps.folder',appProperties:{folio:'folder',account:s.id}})})
  return (await response.json()).id
}
export async function driveAction(action:()=>Promise<string>){
  if(running)throw Error('Drive is busy.')
  running=true
  status='Working…'
  notify()
  try{status=await action();return true}
  catch(error){status=(error as Error).message;return false}
  finally{running=false;notify()}
}
export async function connect(id:string){
  const attempt=++generation
  const token=await authorize()
  if(attempt!==generation)throw Error('Account changed. Connect again.')
  const s:Session={id,token:token.access_token,expires:Date.now()+token.expires_in*1000-30000,email:'',owner:'',auto:false,files:[]}
  session=s
  try{
    const about=await (await request(s,api+'/about?fields=user(emailAddress,permissionId)')).json()
    s.email=about.user.emailAddress
    s.owner=about.user.permissionId
    if(!s.email||!s.owner)throw Error('Could not confirm the Drive account.')
    s.files=await list(s)
    const saved=preference(id)
    if(saved?.owner===s.owner){
      if(saved.head!==fingerprint(s.files[0])){
        stopAuto(id)
        return 'Drive changed while disconnected. Review the latest backup before enabling auto-sync again.'
      }
      s.auto=true
      scheduleBackup()
      return 'Auto-sync resumed.'
    }
    if(saved)return 'Different Drive account. Automatic uploads are off.'
    return s.files.length?'Backup found. You can restore it below.':'Connected. No backups found yet.'
  }catch(e){disconnect();throw e}
}
function connected(id:string){
  if(!session||session.id!==id)throw Error('Connect Google Drive first.')
  check(session)
  return session
}
export async function pushDrive(id:string,automatic=false){
  const s=connected(id)
  return navigator.locks.request('folio-drive-sync',async()=>{
    const version=await revision()
    if(automatic&&(!s.auto||preference(id)?.owner!==s.owner))return 'Automatic sync paused.'
    const files=await list(s)
    if(automatic&&files[0]?.appProperties.revision!==version&&fingerprint(files[0])!==preference(id)?.head){
      stopAuto(id)
      s.files=files
      s.current=undefined
      throw Error('Drive changed on another device. Automatic sync paused. Review the latest copy before continuing.')
    }
    if(files[0]?.appProperties.revision===version){
      s.files=files
      rememberDrive(s)
      return 'Already backed up.'
    }
    if(files[0]?.id!==s.current)s.current=undefined
    const blob=await snapshot()
    if(!blob.size||blob.size>1024**3)throw Error('Backup must be between 1 byte and 1 GB.')
    if(version!==await revision())throw Error('Library changed while preparing the backup. Try again.')
    const metadata={name:'Folio '+mode()+' '+new Date().toISOString().slice(0,10)+'.zip',
      appProperties:{folio:mode(),account:id,revision:version},
      ...(!s.current?{parents:[await folderId(s)]}:{})}
    if(automatic&&(!s.auto||preference(id)?.owner!==s.owner))return 'Automatic sync paused.'
    const start=await request(s,upload+(s.current?'/'+encodeURIComponent(s.current):'')+'?uploadType=resumable&fields=id,size,modifiedTime,appProperties',{
      method:s.current?'PATCH':'POST',
      headers:{'Content-Type':'application/json','X-Upload-Content-Type':'application/zip','X-Upload-Content-Length':String(blob.size)},
      body:JSON.stringify(metadata)
    })
    const location=start.headers.get('Location')
    if(!location||new URL(location).origin!=='https://www.googleapis.com')throw Error('Drive did not return an upload destination.')
    const saved:DriveFile=await (await request(s,location,{method:'PUT',body:blob,headers:{'Content-Type':'application/zip'}})).json()
    if(!saved.id||Number(saved.size)!==blob.size||saved.appProperties?.revision!==version)throw Error('Drive did not confirm the complete upload. Try again.')
    s.current=saved.id
    s.files=[saved,...files.filter(f=>f.id!==saved.id)]
    rememberDrive(s)
    if(version!==await revision())throw Error('More changes arrived during upload. Sync again before signing out.')
    return 'Saved to Google Drive.'
  })
}
export async function pullDrive(id:string,fileId:string){
  const s=connected(id)
  const file=s.files.find(f=>f.id===fileId)
  if(!file||Number(file.size)>1024**3)throw Error('Choose a valid backup under 1 GB.')
  const version=await revision()
  const response=await request(s,api+'/files/'+encodeURIComponent(fileId)+'?alt=media')
  const blob=await response.blob()
  if(blob.size!==Number(file.size))throw Error('Incomplete backup download.')
  check(s)
  stopAuto(id)
  await restoreSnapshot(new File([blob],'Folio.zip'),version)
  location.reload()
  return 'Restored.'
}
export function autoDrive(id:string,on:boolean){
  if(!on){
    stopAuto(id)
    status='Auto-sync is off.'
  }else{
    const s=session
    if(!s||s.id!==id)return
    s.auto=true
    rememberDrive(s)
    scheduleBackup()
  }
  notify()
}
export function watchDrive(id:string){
  let timer=0
  function schedule(){
    if(!session?.auto||session.id!==id)return
    clearTimeout(timer)
    queued=true
    status=navigator.onLine?'Changes queued for backup.':'Offline. Changes will sync when you reconnect.'
    notify()
    if(!navigator.onLine)return
    timer=window.setTimeout(async()=>{
      if(!session?.auto||session.id!==id)return
      if(running){schedule();return}
      queued=false
      await driveAction(()=>pushDrive(id,true))
    },3500)
  }
  function checkForChanges(){
    if(session?.auto&&session.id===id&&!queued&&!running)schedule()
  }
  function storageChanged(e:StorageEvent){
    if(e.key!==preferenceKey(id)||session?.id!==id)return
    const saved=preference(id)
    if(saved?.owner!==session.owner){
      session.auto=false
      queued=false
      status='Auto-sync paused in another tab.'
      notify()
    }
  }
  const interval=setInterval(checkForChanges,90000)
  const events=['online','offline','folio-saved','folio-drive-queue']
  events.forEach(event=>window.addEventListener(event,schedule))
  window.addEventListener('storage',storageChanged)
  return ()=>{
    clearTimeout(timer);clearInterval(interval)
    events.forEach(event=>window.removeEventListener(event,schedule))
    window.removeEventListener('storage',storageChanged)
  }
}
