import {backupLibrary,libraryRevision,restoreLibrary} from './localEngine'
import {isBrowserMode} from './data'

export async function revision(){
  if(isBrowserMode())return libraryRevision()
  const res=await fetch('/api/archive/revision')
  if(!res.ok)throw Error('Could not check the local library.')
  const version=(await res.json()).revision
  if(!version)throw Error('Could not check the local library.')
  return version as string
}
export async function snapshot(){
  if(isBrowserMode())return backupLibrary()
  const response=await fetch('/api/archive')
  if(response.status===413)throw Error('This library exceeds the 1 GB backup limit.')
  if(!response.ok||!response.headers.get('content-type')?.includes('application/zip'))throw Error('Could not prepare the local library backup. Check files and disk space.')
  return response.blob()
}
export async function restoreSnapshot(file:File,version:string){
  if(isBrowserMode())await restoreLibrary(file,version)
  else{
    const form=new FormData()
    form.append('file',file)
    const result=await fetch('/api/archive?expected='+encodeURIComponent(version),{method:'POST',body:form})
    const data=await result.json().catch(()=>null)
    if(!result.ok||!data?.revision)throw Error(typeof data?.detail==='string'?data.detail:'Could not restore this desktop backup.')
  }
}
