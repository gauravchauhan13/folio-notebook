import {chromium} from 'playwright-core'
import {preview} from 'vite'
import assert from 'node:assert/strict'

const app=await preview({preview:{host:'127.0.0.1',strictPort:true,port:4291,proxy:{}}})
const browser=await chromium.launch({channel:process.env.FOLIO_BROWSER||'chrome'})
try{
  const p=await browser.newPage()
  p.setDefaultTimeout(6000)
  await p.goto('http://127.0.0.1:4291')
  const rail=p.locator('.home-rail')
  await p.getByRole('button',{name:'Account',exact:true}).click()
  await p.getByTitle('Edit profile').click()
  await p.getByLabel('Display name').fill('Alex')
  await p.getByRole('button',{name:'Save profile'}).click()
  await p.locator('.student strong').getByText('Alex').waitFor()
  assert.equal(await rail.getByRole('button',{name:'Account',exact:true}).count(),1)
  assert.equal(await p.locator('dialog[open]').count(),1)
  await p.locator('.account-panel').getByText('Export library').waitFor()
  await p.locator('.account-panel').getByText('Restore library').waitFor()
  await p.locator('dialog[open] .model-shortcuts').waitFor()
  await p.keyboard.press('Escape')
  await rail.getByTitle('Add notebook').click()
  await p.getByPlaceholder('Notebook name').fill('Navigation')
  await p.getByText('Create notebook',{exact:true}).click()
  await p.locator('.welcome').waitFor()
  const node=await rail.elementHandle()
  async function aligned(container,button){
    await p.waitForTimeout(410)
    const a=await container.locator('.nav-bubble').boundingBox()
    const b=await button.boundingBox()
    for(const key of ['x','y','width','height'])assert(Math.abs(a[key]-b[key])<1.3,JSON.stringify({a,b}))
  }
  for(const width of [1280,375]){
    await p.setViewportSize({width,height:760})
    for(const title of ['Folio','Add notebook','Account and settings']){
      const option=rail.getByTitle(title,{exact:true})
      if(title==='Folio'&&width<480)continue
      await option.hover()
      await option.focus()
      await aligned(rail,rail.locator('[aria-current]'))
      if(title!=='Folio'){
        await option.click()
        await aligned(rail,option)
        await p.keyboard.press('Escape')
        await aligned(rail,rail.locator('[aria-current]'))
      }
    }
    await p.mouse.move(220,240)
    await aligned(rail,rail.locator('[aria-current]'))
    for(const title of ['Home','Study desk','Exam practice','Daily revision','My notebooks','Open notebook']){
      const option=rail.getByTitle(title,{exact:true})
      await option.click()
      await p.waitForFunction(el=>el.hasAttribute('aria-current'),await option.elementHandle())
      await aligned(rail,option)
      assert(await node.evaluate(el=>el.isConnected))
      if(title==='Study desk'){
        const tabs=p.locator('.desk-tabs')
        const search=tabs.getByText('Global search')
        await search.hover()
        await aligned(tabs,tabs.locator('[data-bubble]'))
        assert.equal(await search.getAttribute('data-bubble'),null)
        await search.click()
        await aligned(tabs,search)
      }
    }
    if(width===375){
      const tabs=p.locator('.workspace-tabs')
      const studio=tabs.getByText('Studio')
      await studio.click()
      await aligned(tabs,studio)
    }
    await p.screenshot({path:'.test-rail-'+width+'.png'})
  }
  await p.emulateMedia({reducedMotion:'reduce'})
  await rail.getByTitle('Home').focus()
  assert.equal(await rail.locator('.nav-bubble').evaluate(el=>getComputedStyle(el).transitionDuration),'0s')
  console.log('Persistent navigation and bubble alignment passed on desktop and mobile.')
}finally{
  await browser.close()
  app.httpServer.close()
}
