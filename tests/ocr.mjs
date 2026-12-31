import {chromium} from 'playwright-core'
import {preview} from 'vite'
import {spawn} from 'node:child_process'
import {mkdtemp,rm} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {resolve} from 'node:path'

const data=await mkdtemp(resolve('.test-ocr-'))
const python=process.platform==='win32'?'.venv/Scripts/python.exe':'.venv/bin/python'
const child=spawn(python,['-m','uvicorn','folio.server:app','--port','8797','--log-level','warning'],
  {env:{...process.env,FOLIO_EXTRACT_ONLY:'true',FOLIO_DATA:data},windowsHide:true,stdio:'inherit'})
const server=await preview({preview:{host:'127.0.0.1',port:4298,strictPort:true,proxy:{}}})
const browser=await chromium.launch({channel:process.env.FOLIO_BROWSER||'chrome'})
try{
  const maker=await browser.newPage()
  await maker.setContent('<canvas width="1500" height="1800" style="width:650px"></canvas>')
  await maker.evaluate(()=>{
    const ctx=document.querySelector('canvas').getContext('2d')
    ctx.fillStyle='white';ctx.fillRect(0,0,1500,1800)
    ctx.font='48px Arial';ctx.fillStyle='black'
    ctx.fillText('Photosynthesis and chlorophyll',100,180)
    ctx.fillText('Green leaves convert sunlight into energy.',100,300)
    ctx.fillText('Plants release oxygen during this process.',100,380)
  })
  const buffer=await maker.pdf()
  for(const port of [4298,8797]){
    const p=await browser.newPage()
    p.setDefaultTimeout(16000)
    p.on('pageerror',e=>console.error(e))
    p.on('console',m=>{if(['warning','error'].includes(m.type()))console.log(m.text().slice(0,250))})
    await p.goto('http://127.0.0.1:'+port)
    await p.getByRole('button',{name:'Start a new notebook',exact:true}).click()
    await p.getByPlaceholder('Notebook name').fill('Scans')
    await p.getByText('Create notebook',{exact:true}).click()
    await p.locator('.welcome').waitFor()
    await p.locator('input[type=file]').first().setInputFiles({name:'scan.pdf',mimeType:'application/pdf',buffer})
    await p.locator('button.source').waitFor({timeout:60000})
    if(await p.locator('dialog[open]').count())throw Error(await p.locator('dialog[open]').innerText())
    await p.reload()
    await p.locator('button.source').click()
    await p.getByText('Extracted text',{exact:true}).click()
    const text=await p.locator('.reading').innerText()
    assert.match(text,/chlorophyll/i)
    assert.match(text,/sunlight/i)
    await p.getByText(/Recognized text/).waitFor()
    await p.getByTitle('Close',{exact:true}).click()
    await p.keyboard.press('Control+k')
    await p.getByLabel('Search all notebooks').fill('chlorophyll')
    await p.locator('.found').first().waitFor()
    if(port===8797){
      const ok=await p.evaluate(async()=>{
        const book=(await (await fetch('/api/books')).json()).books[0]
        const sources=(await (await fetch('/api/books/'+book.id)).json()).sources
        const response=await fetch('/api/books/'+book.id+'/study/search',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({question:'chlorophyll',sources:[sources[0].id]})})
        return (await response.json()).length>0
      })
      assert(ok)
    }
    console.log('Scanned PDF recognized and indexed on '+port)
  }
}finally{
  await browser.close()
  server.httpServer.close()
  child.kill()
  if(child.exitCode===null&&child.signalCode===null)await new Promise(done=>child.once('exit',done))
  await rm(data,{recursive:true,force:true,maxRetries:2})
}
