import {useState} from 'react'
import {backupLibrary,restoreLibrary} from './localEngine'
import {isBrowserMode} from './data'

export function Backup(){
  const [busy,setBusy]=useState(false)
  const [error,fail]=useState('')
  async function run(file?:File){
    setBusy(true)
    fail('')
    try{
      if(file){
        if(!confirm('Replace all browser notebooks with this backup? Export your current library first.'))return
        await restoreLibrary(file)
        location.reload()
      }else{
        const a=document.createElement('a')
        a.href=URL.createObjectURL(await backupLibrary())
        a.download='Folio-'+new Date().toISOString().slice(0,10)+'.zip'
        a.click()
        setTimeout(()=>URL.revokeObjectURL(a.href),30000)
      }
    }catch(e){fail((e as Error).message)}
    finally{setBusy(false)}
  }
  return isBrowserMode()?<div>
    <h3>Browser library</h3>
    <p>Back up all notebooks and available originals. Only restore ZIP files you created here.</p>
    <button className="secondary" disabled={busy} onClick={()=>run()}>Export library</button>
    <label>Restore library <input type="file" accept=".zip" disabled={busy} onChange={e=>{
      const f=e.target.files?.[0]
      if(f)run(f)
      e.target.value=''
    }}/></label>
    {error&&<p role="alert">{error}</p>}
  </div>:<p>For a full backup, stop Folio and run <code>python backup.py ../FolioBackup</code> in the project folder. See README for restore instructions.</p>
}
