import assert from 'node:assert/strict'
import { chromium } from '@playwright/test'
import { preview } from 'vite'
import { languages } from './guides.mjs'
import sitePreview from './site-preview.mjs'

const server = await preview({
  ...sitePreview,configFile:false,
  preview:{...sitePreview.preview,port:4196,strictPort:true},
})
const browser = await chromium.launch({channel:'msedge'})
try {
  const page = await browser.newPage({reducedMotion:'reduce'})
  const errors=[]
  page.setDefaultTimeout(15000)
  page.on('pageerror',error=>errors.push(error.message))
  page.on('response',response=>{
    if(response.status()>=400) errors.push(response.url())
  })
  const base=server.resolvedUrls.local[0]
  const expectedPath=process.env.SITE_URL ? new URL(process.env.SITE_URL).pathname.replace(/\/+$/,'')+'/' : '/openswitch/'
  assert.equal(new URL(base).pathname,expectedPath)
  assert.equal((await page.request.get(base+'missing.css')).status(),404)
  for(const [path,mime] of [
    ['style.css','text/css'],['mark.svg','image/svg+xml'],['tour.js','text/javascript'],
    ['media/trailer-poster.jpg','image/jpeg'],['media/introducing-openswitch.vtt','text/vtt']
  ]){
    const response=await page.request.get(base+path)
    assert.equal(response.status(),200,path)
    assert.equal(response.headers()['content-type'].split(';')[0],mime,path)
  }
  const requested=[]
  page.on('request',request=>{if(/\.(mp4|webm)$/.test(request.url()))requested.push(request.url())})
  await page.goto(base+'#trailer')
  await page.reload()
  assert.equal(await page.locator('.bar .logo').evaluate(el=>getComputedStyle(el).display),'flex')
  assert.ok(await page.locator('.bar .logo img').evaluate(img=>img.naturalWidth>0))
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
  assert.deepEqual(requested,[],'No video downloads before a play action')
  const trailer=page.locator('#trailer video')
  const tour=page.locator('#tour video')
  assert.equal(await page.locator('video').count(),2)
  for(const film of [trailer,tour]){
    assert.ok(await film.evaluate(v=>v.paused && v.controls && v.playsInline && v.preload==='none' && !v.autoplay))
    assert.ok(await film.evaluate(v=>v.width/v.height===16/9 && !!v.getAttribute('aria-describedby')))
  }
  const poster=await trailer.evaluate(async v=>{
    const image=new Image()
    image.src=v.poster
    await image.decode()
    return [image.naturalWidth,image.naturalHeight]
  })
  assert.deepEqual(poster,[1920,1080])
  const direct=page.locator('#trailer .film-links a').first()
  assert.equal(await direct.getAttribute('href'),'media/introducing-openswitch.mp4')
  for(const file of ['introducing-openswitch.mp4','tour.mp4','tour.webm']){
    const response=await page.request.get(base+'media/'+file,{headers:{Range:'bytes=0-63'}})
    assert.equal(response.status(),206)
    assert.match(response.headers()['content-range'],/^bytes 0-63\/\d+$/)
    assert.equal((await response.body()).length,64)
  }
  await page.setViewportSize({width:375,height:820})
  await page.locator('#trailer summary').click()
  assert.equal(await page.locator('#trailer time:visible').count(),23)
  await checkLayout()
  await page.locator('#trailer summary').click()
  await page.locator('#trailer a[href="#tour"]').click()
  await page.waitForURL(base+'#tour')
  assert.deepEqual(requested,[])
  await page.locator('#play').focus()
  await page.keyboard.press('Enter')
  await page.waitForURL(base+'#trailer')
  await page.waitForFunction(()=>document.querySelector('#trailer-film').currentTime>0)
  assert.ok(await trailer.evaluate(v=>v===document.activeElement),'Keyboard focus should follow the trailer link')
  assert.ok(await trailer.evaluate(v=>Math.abs(v.duration-60)<0.1 && !v.muted && v.volume>0 && v.videoWidth===1920))
  assert.ok(await tour.evaluate(v=>v.paused))
  await trailer.evaluate(v=>{v.textTracks[0].mode='showing'})
  await page.waitForFunction(()=>document.querySelector('track').readyState===2)
  assert.equal(await trailer.evaluate(v=>v.textTracks[0].cues.length),23)
  await trailer.evaluate(v=>{v.pause();v.currentTime=38.6})
  await page.waitForFunction(()=>document.querySelector('#trailer-film').textTracks[0].activeCues[0]?.text.includes('Client B'))
  await trailer.evaluate(v=>v.play())
  await page.locator('#tour .start-film').click()
  await page.waitForFunction(()=>document.querySelector('#film').currentTime>0)
  assert.ok(await trailer.evaluate(v=>v.paused))
  assert.equal(await tour.evaluate(v=>v.duration),44)
  assert.equal(await page.locator('.chapters').count(),0)
  await tour.evaluate(v=>v.pause())
  for(const t of [11,22,27,33,39]){
    await tour.evaluate((v,time)=>new Promise(resolve=>{
      v.addEventListener('seeked',()=>resolve(),{once:true})
      v.currentTime=time
    }),t)
  }
  await page.reload()
  await page.locator('#trailer .start-film').click()
  await page.waitForFunction(()=>document.querySelector('#trailer-film').currentTime>0)
  await page.keyboard.press('Space')
  await page.waitForFunction(()=>document.querySelector('#trailer-film').paused)
  await page.setViewportSize({width:1440,height:850})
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
  console.log(`Passed trailer, captions, ranges, setup tour, FAQ, language switch, responsive layout and ${languages.length} guides under ${expectedPath}.`)
} finally {
  await browser.close()
  server.httpServer.close()
}
