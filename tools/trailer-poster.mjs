import {chromium} from '@playwright/test'
import {pathToFileURL} from 'node:url'

// Capture the title card from the approved cut. Pages only needs the resulting JPEG.
const browser = await chromium.launch({channel:'msedge'})
try {
  const page = await browser.newPage({viewport:{width:1920,height:1080}})
  await page.goto(pathToFileURL('docs/site/home.html').href)
  const apps = ['Claude','KimiCode','Chrome','Antigravity','Codex','ZCode']
  await page.setContent(`<style>
    @font-face{font-family:Outfit;src:url(../../node_modules/@fontsource-variable/outfit/files/outfit-latin-wght-normal.woff2)}
    body{margin:0}
    video{display:block;width:100%}
    header,span{position:absolute;left:50%;transform:translateX(-50%);display:flex;align-items:center}
    header{top:125px;gap:32px}
    img{width:80px;height:80px;padding:17px;background:#fff;border-radius:29px;box-shadow:0 9px 25px #35304020}
    img:nth-child(odd){rotate:-6deg}img:nth-child(even){rotate:6deg}
    span{top:735px;background:#141419;color:white;border-radius:80px;font:600 66px/1 Outfit;gap:27px;padding:27px 57px}
    span:before{content:"";border-block:25px solid transparent;border-left:40px solid #ff925e}
  </style>
  <video muted preload="auto" src="../showcase/Introducing-OpenSwitch.mp4"></video>
  <header>${apps.map(app=>`<img src="../../public/apps/${app}.png">`).join('')}</header>
  <span>1:00</span>`)
  await page.evaluate(async()=>{
    await document.fonts.ready
    document.querySelector('video').currentTime = 5.95
  })
  await page.waitForFunction(()=>{
    const video = document.querySelector('video')
    return !video.seeking && video.readyState >= 2 && video.currentTime > 5.9
  })
  await page.screenshot({path:'docs/site/media/trailer-poster.jpg',quality:93})
} finally {
  await browser.close()
}
