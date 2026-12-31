import {createServer} from 'vite'
import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import answer from '../api/answer.js'
process.env.VITE_SUPABASE_URL='https://folio-test.supabase.co'
process.env.VITE_SUPABASE_PUBLISHABLE_KEY='public-test-fixture'
const realFetch=global.fetch
try{
  for(const provider of ['openai','claude']){
    const auth='Bearer test'
    const apiKey='sk-placeholder'
    let status,body
    const res={setHeader(){},status(code){status=code;return this},json(data){body=data}}
    const req={method:'POST',headers:{'content-type':'application/json'},body:{provider,apiKey,model:'test',prompt:'test',instructions:'test'}}
    await answer(req,res)
    assert.equal(status,401)
    req.headers.authorization=auth
    global.fetch=async(url,opts)=>{
      if(String(url).endsWith('/auth/v1/user')){
        assert.equal(opts.headers.Authorization,auth)
        return Response.json({id:'test'})
      }
      assert.equal(new URL(url).hostname,provider==='claude'?'api.anthropic.com':'api.openai.com')
      assert(!opts.body.includes(apiKey))
      return Response.json(provider==='claude'?{content:[{type:'text',text:'sample'}]}:{output:[{content:[{type:'output_text',text:'sample'}]}]})
    }
    await answer(req,res)
    assert.equal(status,200)
    assert.deepEqual(body,{text:'sample'})
  }
}finally{global.fetch=realFetch}
const app=await createServer({server:{port:4269,strictPort:true,host:'127.0.0.1',proxy:{}}})
await app.listen()
const browser=await chromium.launch({channel:'chrome'})
try{
  const p=await browser.newPage()
  p.setDefaultTimeout(9000)
  const user={id:'learner',email:'student@example.test'}
  const session={access_token:'fixture',refresh_token:'fixture',expires_at:Math.floor(Date.now()/1000)+3600,token_type:'bearer',user}
  await p.route('**/api/books',r=>r.fulfill({status:404}))
  await p.route('https://folio-test.supabase.co/**',r=>r.fulfill({json:user}))
  const calls=[]
  for(const url of ['https://generativelanguage.googleapis.com/**','http://127.0.0.1:11434/api/chat','**/api/answer']){
    await p.route(url,async r=>{
      const req=r.request()
      const input=req.postDataJSON()
      const vendor=input.provider||(input.messages?'ollama':'gemini')
      calls.push(vendor)
      assert(req.postData().includes('genetic'))
      if(vendor==='gemini')assert.equal(req.headers()['x-goog-api-key'],'test-private-value')
      if(input.provider)assert.equal(req.headers().authorization,'Bearer fixture')
      const text=JSON.stringify({points:[{text:'Response from '+vendor,source:1},{text:'invalid reference',source:99}]})
      return r.fulfill({json:vendor==='gemini'?{candidates:[{content:{parts:[{text}]}}]}:vendor==='ollama'?{message:{content:text}}:{text}})
    })
  }
  const home='http://127.0.0.1:4269/'
  const click=name=>p.getByRole('button',{name,exact:true}).first().click()
  await p.goto(home)
  await p.evaluate(s=>localStorage.setItem('sb-folio-test-auth-token',JSON.stringify(s)),session)
  await p.reload()
  await click('Start a new notebook')
  await p.getByPlaceholder('Notebook name').fill('Biology')
  await click('Create notebook')
  await p.locator('.welcome').waitFor()
  await p.locator('input[type=file]').first().setInputFiles({name:'Cell.md',mimeType:'text/plain',buffer:Buffer.from('Cells contain the genetic material required to grow and reproduce.')})
  await p.locator('button.source').first().waitFor()
  for(const provider of ['gemini','openai','claude','ollama','chatgptWeb','claudeWeb','geminiWeb']){
    await p.getByTitle('Library',{exact:true}).click()
    await click('Account')
    await p.getByText('Answer settings',{exact:true}).click()
    await p.locator('.model-options select').selectOption(provider)
    if(['gemini','openai','claude'].includes(provider))await p.locator('.model-options input[type=password]').fill(provider==='gemini'?'test-private-value':provider==='openai'?'sk-openai-test-value':'sk-ant-test-value')
    await click('Save answer settings')
    await p.getByText(/Saved on this device/).waitFor()
    await p.reload()
    await p.getByTitle('Open notebook',{exact:true}).click()
    await p.getByLabel('Ask a question').fill('What do cells contain?')
    await p.getByTitle('Send question').click()
    if(provider.endsWith('Web')){
      assert((await p.getByLabel('Prompt to share').inputValue()).includes('genetic'))
      assert.equal(await p.locator('dialog[open] a').getAttribute('href'),{chatgptWeb:'https://chatgpt.com/',claudeWeb:'https://claude.ai/new',geminiWeb:'https://gemini.google.com/app'}[provider])
      await p.keyboard.press('Escape')
    }else{
      await p.getByText('Response from '+provider).waitFor()
      assert.equal(await p.getByText('invalid reference').count(),0)
    }
  }
  assert.deepEqual(calls,['gemini','openai','claude','ollama'])
  console.log('Provider persistence, citations, chat handoffs and authenticated relay mocks passed.')
}finally{await browser.close();await app.close()}
