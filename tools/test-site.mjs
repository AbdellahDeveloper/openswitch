import assert from 'node:assert/strict'
import { chromium } from '@playwright/test'
import { preview } from 'vite'
import { languages } from './guides.mjs'

const server = await preview({
  configFile:false,base:'/openswitch/',build:{outDir:'.local/site'},
  preview:{host:'127.0.0.1',port:4196,strictPort:true},
})
const browser = await chromium.launch({channel:'msedge'})
try {
  const page = await browser.newPage({reducedMotion:'reduce'})
  const errors=[]
  page.setDefaultTimeout(9000)
  page.on('pageerror',error=>errors.push(error.message))
  page.on('response',response=>{
    if(response.status()>=400) errors.push(response.url())
  })
  const base=server.resolvedUrls.local[0]
  await page.goto(base)
  async function checkLayout() {
    await page.evaluate(()=>document.fonts.ready)
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),page.url())
    await page.evaluate(()=>Promise.all([...document.images].filter(i=>i.hasAttribute('src')).map(i=>{
      i.loading='eager'
      return i.decode()
    })))
  }
  for(const width of [320,390,768,1024,1440]){
    await page.setViewportSize({width,height:850})
    await checkLayout()
  }
  assert.equal(await page.evaluate(()=>getComputedStyle(document.documentElement).colorScheme),'dark')
  await page.click('#play')
  await page.waitForFunction(()=>document.querySelector('video').currentTime>0)
  assert.equal(await page.locator('video').evaluate(v=>v.duration),44)
  assert.equal(await page.locator('.chapters').count(),0)
  await page.locator('video').evaluate(v=>v.pause())
  for(const t of [11,22,27,33,39]){
    await page.locator('video').evaluate((v,time)=>new Promise(resolve=>{
      v.addEventListener('seeked',()=>resolve(),{once:true})
      v.currentTime=time
    }),t)
  }
  assert.equal(await page.getAttribute('#sessions','data-app'),'Codex')
  for (const app of await page.locator('.catalog button').all()){
    await app.click()
    await checkLayout()
    assert.equal(await page.getAttribute('#sessions','data-app'),await app.getAttribute('data-app'))
    assert.equal(await page.locator('.session:visible').count(),3)
    const file=await app.getAttribute('data-app')
    const screen=page.locator('.session .screen').first()
    assert.equal(await screen.getAttribute('src'),'media/'+(file==='Chrome'?'personal':file)+'.webp')
    await page.locator('.session').first().click({position:{x:45,y:70}})
    assert.equal(await page.locator('.session').first().getAttribute('data-front'),'true')
    assert.ok(await page.locator('#preview[open]').isVisible())
    assert.equal(await page.locator('#preview img').getAttribute('src'),await screen.getAttribute('src'))
    await page.keyboard.press('Escape')
  }
  await page.locator('#faq summary').first().click()
  assert.ok(await page.locator('#faq details[open] p').isVisible())
  await page.setViewportSize({width:375,height:820})
  await page.click('.languages')
  assert.equal(await page.locator('.directory a:visible').count(),languages.length)
  await page.locator('.directory a[lang=ar]').click()
  await page.waitForURL(base+'guide/ar/')
  assert.equal(await page.getAttribute('html','dir'),'rtl')
  await page.click('.languages')
  await page.waitForURL(base+'#languages')
  assert.ok(await page.locator('.directory').isVisible())
  for (const {code} of languages) {
    await page.goto(base+'guide/'+code+'/')
    assert.equal(await page.getAttribute('html','lang'),code)
    await checkLayout()
  }
  assert.deepEqual(errors,[])
  console.log(`Passed tour, FAQ, language switch, responsive layout and ${languages.length} guides under /openswitch/.`)
} finally {
  await browser.close()
  server.httpServer.close()
}
