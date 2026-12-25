import {chromium} from '@playwright/test'
import {pathToFileURL} from 'node:url'

// A standalone 1200 × 630 social preview using the same type and assets as the site.
const browser = await chromium.launch({channel:'msedge'})
try {
  const page = await browser.newPage({viewport:{width:1200,height:630}})
  await page.goto(pathToFileURL('docs/site/home.html').href)
  await page.setContent(`<style>
    @font-face{font-family:Outfit;src:url(../../node_modules/@fontsource-variable/outfit/files/outfit-latin-wght-normal.woff2)}
    body{margin:0;padding:70px 0 0 74px;font:32px Outfit;background:radial-gradient(ellipse at 87% 77%,#823c1e,transparent 65%),#0c0c0e;color:#faf9f7}
    header img{filter:invert(1)}
    header{font-weight:650;display:flex;align-items:center;gap:13px;letter-spacing:-1px}
    h1{margin:85px 0 38px;font:590 76px/1.02 Outfit;letter-spacing:-4px}
    em{font:italic 90px/1.12 Georgia,serif;color:#ff8854;letter-spacing:-5px}
    p{font-size:28px;color:#c4c0be}
    .preview{position:absolute;left:696px;top:86px;border:10px solid #ffffff20;border-radius:23px;box-shadow:0 22px 55px -15px #0009}
  </style>
  <header><img width="48" src="../../public/mark.svg">OpenSwitch</header>
  <h1>All your accounts,<br><em>side by side.</em></h1>
  <p>Multi-account manager for Windows</p>
  <img class="preview" width="1010" src="media/profiles.png">`)
  await page.evaluate(()=>document.fonts.ready)
  await page.screenshot({path:'docs/site/media/share.png'})
} finally {
  await browser.close()
}
