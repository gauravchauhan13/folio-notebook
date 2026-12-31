import type {SupabaseClient} from '@supabase/supabase-js'
import {backupLibrary,libraryRevision,restoreLibrary} from './localEngine'

export type SyncState={enabled:boolean,base:string,revision:string}
const key='folio-sync-v1'
export function state(id:string):SyncState{
  const saved=JSON.parse(localStorage.getItem(key)||'{}')
  return saved.id===id?saved:{enabled:false,base:'',revision:''}
}
export function remember(id:string,next:SyncState){
  localStorage.setItem(key,JSON.stringify({...next,id}))
}
export function disable(){localStorage.removeItem(key)}

export async function syncLibrary(client:SupabaseClient,id:string,action:'auto'|'push'|'pull'|'check'){
  return navigator.locks.request('folio-sync',async()=>{
    const {data:{session}}=await client.auth.getSession()
    if(session?.user.id!==id)throw Error('Sign in again to sync.')
    const folder=client.storage.from('folio-private')
    const before=state(id)
    if(action==='auto'&&!before.enabled)return 'Sync paused'
    if(!navigator.onLine)return 'Offline · changes stay on this device'
    const {data,error}=await folder.list(id,{limit:20,sortBy:{column:'name',order:'desc'}})
    if(error)throw error
    const files=data.filter(f=>/^\d{12}\.zip$/.test(f.name))
    const latest=files[0]?.name||''
    const revision=await libraryRevision()
    if(action==='pull'){
      if(!latest)return 'No cloud backup yet.'
      if(!confirm('Replace this browser library with the latest cloud copy? Export a local backup first to keep device changes.'))return 'Restore cancelled'
      const response=await folder.download(id+'/'+latest)
      if(response.error)throw response.error
      if(await libraryRevision()!==revision)throw Error('Local changes during download. Try again.')
      const restored=await restoreLibrary(new File([response.data],latest),revision)
      remember(id,{enabled:before.enabled,base:latest,revision:restored})
      location.reload()
      return 'Restored'
    }
    if(action!=='push'&&latest!==before.base){
      return (before.revision!==revision?'Different copies. ':'Cloud update available. ')+'Restore to load it or upload to keep this device.'
    }
    if(action==='check')return latest?'Backup available':'No cloud backup yet.'
    if(action==='auto'&&revision===before.revision)return 'Up to date'
    if(action==='push'&&!confirm('Upload the entire browser library, including original files, to your signed-in account? This device will become the latest copy.'))return 'Upload cancelled'
    const next=String(Number(latest.split('.')[0]||0)+1).padStart(12,'0')+'.zip'
    const blob=await backupLibrary()
    if(await libraryRevision()!==revision)throw Error('Local changes during backup. Try again.')
    if(action==='auto'&&!state(id).enabled)return 'Sync paused'
    const sent=await folder.upload(id+'/'+next,blob,{upsert:false,contentType:'application/zip'})
    if(sent.error)throw Error('Upload failed. Check the storage limit and refresh cloud status before retrying. '+sent.error.message)
    remember(id,{enabled:before.enabled&&state(id).enabled,base:next,revision})
    if(files.length>2)await folder.remove(files.slice(2).map(f=>id+'/'+f.name))
    return 'Backup saved'
  })
}
