// Local transport simulation. No real account, project or network calls.
import {createServer} from 'vite'
import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
process.env.VITE_GOOGLE_CLIENT_ID='test.apps.googleusercontent.com'
process.env.VITE_SUPABASE_URL='https://folio-test.supabase.co'
process.env.VITE_SUPABASE_PUBLISHABLE_KEY='public-test-fixture'
const app=await createServer({server:{port:4266,strictPort:true,host:'127.0.0.1',proxy:{}}})
await app.listen()
const browser=await chromium.launch({channel:process.env.FOLIO_BROWSER||'chrome'})
try{
  let unavailable=false
  const blobs=new Map()
  const rooms=[],posts=[]
  const user={id:'user-a',email:'student@example.test'}
  const session={access_token:'fixture',refresh_token:'fixture',expires_at:Math.floor(Date.now()/1000)+3600,token_type:'bearer',user}
  async function device(){
    const p=await browser.newPage()
    p.setDefaultTimeout(10000)
    p.on('dialog',d=>d.accept())
    p.on('pageerror',e=>console.error(e))
    await p.route('**/api/books',r=>r.fulfill({status:404}))
    await p.route('https://folio-test.supabase.co/**',async r=>{
      const req=r.request()
      const path=new URL(req.url()).pathname
      const send=(json)=>r.fulfill({json})
      if(path.includes('/object/list/'))return send([...blobs.keys()].sort().reverse().map(name=>({name,id:name,metadata:{size:100}})))
      if(path.includes('/object/')){
        const name=path.split('/').at(-1)
        if(req.method()==='GET')return r.fulfill({body:blobs.get(name),contentType:'application/zip'})
        if(req.method()==='POST'){
          const upload=await new Response(req.postDataBuffer(),{headers:{'Content-Type':req.headers()['content-type']}}).formData()
          const file=[...upload.values()].find(v=>typeof v!=='string')
          blobs.set(name,Buffer.from(await file.arrayBuffer()))
          return send({Key:name})
        }
      }
      if(path.endsWith('/folio_rooms')){
        if(unavailable)return r.fulfill({status:404,json:{code:'PGRST205',message:'missing public.folio_rooms in schema cache'}})
        if(req.method()==='GET')return send(rooms)
        const room={...req.postDataJSON(),id:'room-one',owner:user.id}
        rooms.push(room);return send(room)
      }
      if(path.endsWith('/folio_posts')){
        if(req.method()==='GET')return send(posts)
        const post={...req.postDataJSON(),id:1,author:user.id}
        posts.push(post);return send(post)
      }
      if(path.endsWith('/settings'))return send({external:{email:true,phone:true}})
      if(path.endsWith('/otp'))return send({})
      if(path.endsWith('/user'))return send(user)
      if(path.endsWith('/logout'))return send({})
      if(path.includes('/authorize'))return r.fulfill({body:'Provider redirect'})
      console.error('Unhandled simulated request',path)
      await r.abort()
    })
    await p.goto('http://127.0.0.1:4266')
    await p.locator('.first-steps').waitFor()
    await p.evaluate(s=>localStorage.setItem('sb-folio-test-auth-token',JSON.stringify(s)),session)
    await p.reload()
    return p
  }
  const account=async p=>{
    await p.getByRole('button',{name:'Account',exact:true}).click()
    await p.getByText(user.email).waitFor()
  }
  const first=await device()
  await first.getByRole('button',{name:'Start a new notebook',exact:true}).click()
  await first.getByPlaceholder('Notebook name').fill('Library A')
  await first.getByText('Create notebook',{exact:true}).click()
  await first.getByTitle('Library',{exact:true}).click()
  await account(first)
  await first.getByText('Private backups',{exact:true}).click()
  await first.getByText('Upload this library').click()
  await first.getByText('Backup saved').waitFor()
  assert.equal(blobs.size,1)
  await first.getByText('Study rooms',{exact:true}).click()
  await first.getByText('Preview sharing Library A').click()
  await first.getByText('Create shared room').click()
  await first.getByLabel('Message',{exact:true}).fill('Let us review the last chapter')
  await first.getByText('Post message').click()
  await first.locator('.discussion p').waitFor()
  assert.equal(posts.length,1)
  const second=await device()
  await account(second)
  await second.getByText('Private backups',{exact:true}).click()
  await second.getByText('Restore latest copy').click()
  await second.getByText('Open Library A').waitFor()
  await first.getByLabel('Sync changes automatically').check()
  await first.getByTitle('Close account').click()
  await first.getByText('Calendar',{exact:true}).click()
  await first.context().setOffline(true)
  await first.getByLabel('Task title').fill('Backup task')
  await first.getByText('Add task',{exact:true}).click()
  await first.waitForTimeout(2300)
  assert.equal(blobs.size,1)
  await first.context().setOffline(false)
  await first.waitForTimeout(3000)
  assert.equal(blobs.size,2)
  await account(second)
  await second.setViewportSize({width:375,height:740})
  unavailable=true
  await second.getByText('Study rooms',{exact:true}).click()
  await second.getByText(/haven’t been set up/).waitFor()
  assert.equal(await second.getByLabel('Invitation code').count(),0)
  assert.equal(await second.getByText(/schema cache/).count(),0)
  const panel=second.locator('.account-panel')
  assert(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth))
  await panel.locator('.home-side').evaluate(el=>el.scrollTop=0)
  await panel.screenshot({path:'.test-account.png'})
  await second.getByText('Study rooms',{exact:true}).click()
  unavailable=false
  await second.getByText('Private backups',{exact:true}).click()
  await second.getByText('Check cloud status').click()
  await second.getByText(/Cloud update available/).waitFor()
  await second.getByLabel('Sync changes automatically').check()
  await second.waitForTimeout(2400)
  assert.equal(blobs.size,2)
  await second.getByRole('button',{name:'Sign out',exact:true}).click()
  await second.locator('.exit-choices').getByText('Cancel',{exact:true}).click()
  let attempts=0,metadata,saved,driveZip
  async function mockDrive(page){
    await page.route('https://accounts.google.com/gsi/client',r=>r.fulfill({
      contentType:'application/javascript',
      body:"window.google={accounts:{oauth2:{initTokenClient:c=>({requestAccessToken:()=>c.callback({access_token:'fixture',scope:c.scope,expires_in:3600})})}}}"
    }))
    await page.route('https://www.googleapis.com/**',async r=>{
      const req=r.request(),path=new URL(req.url()).pathname
      if(path.endsWith('/about'))return r.fulfill({json:{user:{emailAddress:'drive@example.test',permissionId:'test-drive'}}})
      if(path.endsWith('/files/backup'))return r.fulfill({contentType:'application/zip',body:driveZip})
      if(req.method()==='GET')return r.fulfill({json:{files:saved?[saved]:[]}})
      if(req.method()==='PUT'){
        if(++attempts===1)return r.fulfill({status:403,json:{error:{message:'Backup rejected'}}})
        const data=req.postDataBuffer()
        assert.equal(data.subarray(0,2).toString(),'PK')
        driveZip=data
        saved={id:'backup',size:String(data.length),modifiedTime:new Date().toISOString(),appProperties:metadata.appProperties}
        return r.fulfill({json:saved})
      }
      if(path.startsWith('/upload/')){
        metadata=req.postDataJSON()
        return r.fulfill({headers:{location:'https://www.googleapis.com/upload/session','access-control-expose-headers':'Location'}})
      }
      return r.fulfill({json:{id:'folder'}})
    })
  }
  await mockDrive(second)
  if(!await second.getByText('Connect Google Drive',{exact:true}).isVisible())await second.getByText('Google Drive',{exact:true}).click()
  await second.getByText('Connect Google Drive',{exact:true}).click()
  await second.getByText('Choose Google account').click()
  await second.getByText('drive@example.test',{exact:true}).waitFor()
  await second.getByRole('button',{name:'Sign out',exact:true}).click()
  const sync=second.getByText('Sync to Drive & sign out',{exact:true})
  await sync.click()
  await second.getByText('Backup rejected').waitFor()
  await sync.click()
  await second.getByText('Sign in with Google').waitFor()
  assert.equal(attempts,2)
  const third=await device()
  await mockDrive(third)
  await account(third)
  await third.getByText('Google Drive',{exact:true}).click()
  await third.getByText('Connect Google Drive',{exact:true}).click()
  await third.getByText('Choose Google account').click()
  await third.getByText('Restore from Drive',{exact:true}).click()
  await third.getByText('Open Library A').waitFor()
  async function reconnect(){
    await account(third)
    await third.locator('.account-option summary').first().click()
    await third.getByText('Connect Google Drive',{exact:true}).click()
    await third.getByText('Choose Google account').click()
    await third.getByText('drive@example.test',{exact:true}).waitFor()
  }
  await reconnect()
  const auto=third.getByLabel('Auto-sync to Google Drive')
  await auto.check()
  await third.getByText('Saved to Google Drive.',{exact:true}).waitFor()
  assert.equal(attempts,3)
  await third.reload()
  await reconnect()
  assert(await auto.isChecked())
  await third.getByTitle('Close account').click()
  await third.getByText('Calendar',{exact:true}).click()
  await third.context().setOffline(true)
  await third.getByLabel('Task title').fill('Auto backup test')
  await third.getByText('Add task',{exact:true}).click()
  await third.waitForTimeout(3900)
  assert.equal(attempts,3)
  const synced=third.waitForResponse(r=>r.url().endsWith('/upload/session')&&r.request().method()==='PUT')
  await third.context().setOffline(false)
  await synced
  assert.equal(attempts,4)
  await third.waitForTimeout(350)
  saved={...saved,modifiedTime:'2030-01-01T00:00:00Z',appProperties:{...saved.appProperties,revision:'other-device'}}
  await third.evaluate(()=>window.dispatchEvent(new Event('folio-saved')))
  await third.waitForTimeout(4100)
  assert.equal(attempts,4)
  assert.equal(await third.evaluate(()=>localStorage.getItem('folio-drive-auto:browser:user-a')),null)
  console.log('Drive auto-sync remembered, queued offline, resumed and paused on conflict.')
  await third.close()
  console.log('Simulated Drive upload retry and restore in a fresh browser passed.')
  const emailLogin=second.getByRole('button',{name:'Sign in with email',exact:true})
  await emailLogin.waitFor()
  const loginSizes=await second.locator('.signin-methods > button').evaluateAll(buttons=>buttons.map(b=>[b.offsetWidth,b.offsetHeight]))
  assert.equal(await second.locator('.account-panel .model-picker').count(),1)
  assert.equal(loginSizes.length,4)
  assert.deepEqual(loginSizes[3],loginSizes[2])
  assert.deepEqual(loginSizes[0],loginSizes[2])
  assert.deepEqual(loginSizes[1],loginSizes[2])
  await second.locator('.home-side').evaluate(el=>el.scrollTop=0)
  await second.locator('.account-panel').screenshot({path:'.test-signin.png'})
  assert.equal(await emailLogin.getAttribute('aria-expanded'),'false')
  await emailLogin.click()
  assert.equal(await emailLogin.getAttribute('aria-expanded'),'true')
  await second.locator('.account-panel').screenshot({path:'.test-email.png'})
  await second.getByLabel('Email address').fill('student@example.test')
  await second.getByText('Send sign-in link').click()
  await second.getByText(/Check your inbox/).waitFor()
  await second.getByText('Sign in with phone').click()
  await second.getByLabel('Phone number').fill('+12025550123')
  await second.getByText('Send SMS code').click()
  await second.getByLabel('SMS code',{exact:true}).waitFor()
  for(const provider of ['Google','GitHub']){
    if(provider==='GitHub'){
      await second.goto('http://127.0.0.1:4266')
      await second.getByRole('button',{name:'Account',exact:true}).click()
    }
    await second.getByText('Sign in with '+provider).click()
    await second.waitForURL(/authorize.*provider=/)
    const params=new URL(second.url()).searchParams
    assert.equal(params.get('provider'),provider.toLowerCase())
    assert.equal(params.get('redirect_to'),'http://127.0.0.1:4266/')
    assert(params.has('code_challenge'))
  }
  console.log('Simulated cloud backup, second device restore, room, message and update detection passed.')
}finally{
  await browser.close()
  await app.close()
}
