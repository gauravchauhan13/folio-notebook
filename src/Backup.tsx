import {useRef,useState} from 'react'
import {Download,FolderOpen} from 'lucide-react'
import {revision,snapshot,restoreSnapshot} from './archive'
import {isBrowserMode} from './data'

export function Backup(){
  const input=useRef<HTMLInputElement>(null)
  const [busy,setBusy]=useState('')
  const [error,fail]=useState('')
  const mode=isBrowserMode()?'browser':'desktop'
  async function run(file?:File){
    setBusy(file?'Restoring library…':'Preparing backup…')
    fail('')
    try{
      if(file){
        const version=await revision()
        if(!confirm('Replace all notebooks in this '+mode+' library with “'+file.name+'”? This cannot be undone. Export your current library first.'))return
        await restoreSnapshot(file,version)
        location.reload()
      }else{
        const a=document.createElement('a')
        a.href=URL.createObjectURL(await snapshot())
        a.download='Folio-'+mode+'-'+new Date().toISOString().slice(0,10)+'.zip'
        a.click()
        setTimeout(()=>URL.revokeObjectURL(a.href),30000)
      }
    }catch(e){fail(e instanceof Error?e.message:'Could not complete the backup operation.')}
    finally{setBusy('')}
  }
  return <section className="library-backup" aria-label="Library backup">
    <h3>Backup and restore</h3>
    <p>Save all notebooks, notes and original files from this {mode} library in one ZIP.</p>
    <div className="backup-actions">
      <button disabled={!!busy} onClick={()=>run()}><Download/>Export library</button>
      <button disabled={!!busy} onClick={()=>input.current?.click()}><FolderOpen/>Restore library</button>
    </div>
    <input hidden ref={input} type="file" accept=".zip,application/zip" aria-label="Choose a backup" disabled={!!busy} onChange={e=>{
      const f=e.target.files?.[0]
      e.target.value=''
      if(f)void run(f)
    }}/>
    {error?<p role="alert">{error}</p>:<p role="status">{busy||'Restore replaces this library. Only use a trusted Folio '+mode+' backup.'}</p>}
  </section>
}
