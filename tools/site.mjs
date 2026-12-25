import {copyFileSync, mkdirSync, writeFileSync} from 'node:fs'
import {languages,guide,escape,read,json,repo as defaultRepo} from './guides.mjs'

const repo = process.env.GITHUB_REPOSITORY ? 'https://github.com/'+process.env.GITHUB_REPOSITORY : defaultRepo
const base = new URL((process.env.SITE_URL || 'https://abdellahdeveloper.github.io/openswitch').replace(/\/+$/,'')+'/')
const releases = repo+'/releases'
const {version}=json('src-tauri/tauri.conf.json')
// Use the first public upload date, never the time of a preview or rebuild.
const uploadDate=process.env.TRAILER_UPLOAD_DATE || undefined
if(uploadDate && (!/^\d{4}-\d{2}-\d{2}$/.test(uploadDate) ||
  !Number.isFinite(Date.parse(uploadDate)) || new Date(uploadDate).toISOString().slice(0,10)!==uploadDate))
  throw Error('TRAILER_UPLOAD_DATE must be a valid YYYY-MM-DD date')
const dir = '.local/site/'
mkdirSync(dir+'media',{recursive:true})
const write=(name,content)=>writeFileSync(dir+name,content)
const copy=(from,to)=>copyFileSync(from,dir+to)
for(const file of ['style.css','tour.js','media/profiles.png','media/create.png','media/tour.mp4','media/tour.webm','media/poster.webp','media/studio.webp','media/personal.webp','media/research.webp','media/share.png'])
  copy('docs/site/'+file,file)
copy('public/mark.svg','mark.svg')
copy('LICENSE','LICENSE.txt')
copy('node_modules/@fontsource-variable/outfit/files/outfit-latin-wght-normal.woff2','outfit.woff2')
copy('public/notices/Outfit.txt','Outfit.txt')
copy('docs/showcase/Introducing-OpenSwitch.mp4','media/introducing-openswitch.mp4')
copy('docs/site/media/trailer-poster.jpg','media/trailer-poster.jpg')
// The upload kit is the single source for timed captions and their readable transcript.
const captions=read('docs/showcase/youtube/English.srt').trim().replaceAll('\r\n','\n')
  .replace(/^(\d\d:\d\d:\d\d),(\d{3}) --> (\d\d:\d\d:\d\d),(\d{3})$/gm,'$1.$2 --> $3.$4')
write('media/introducing-openswitch.vtt','WEBVTT\n\n'+captions+'\n')
const transcript=captions.split('\n\n').map(cue=>{
  const [,time,...lines]=cue.split('\n')
  const [,minutes,seconds]=time.match(/^00:(\d\d):(\d\d)\.\d{3} --> /)
  return `<p><time datetime="PT${minutes}M${seconds}S">${minutes}:${seconds}</time>${escape(lines.join(' '))}</p>`
}).join('\n')

const apps = {Codex:'Codex',Claude:'Claude',Chrome:'Google Chrome',Antigravity:'Google Antigravity',KimiCode:'Kimi Code',ZCode:'ZCode'}
const questions=[
  ['What do I need on my PC?','Use 64-bit Windows on an x64 processor with the Microsoft Edge WebView2 Runtime. Install each desktop app separately. Run OpenSwitch with your normal Windows permissions.'],
  ['Where does my account data go?','OpenSwitch stores profiles under %LOCALAPPDATA%\\OpenSwitch\\Windows. Sign in inside each app. Apps still communicate with their own services, and profiles share your Windows user permissions.'],
  ['Can I close OpenSwitch without stopping my apps?','Yes. Close the window to leave OpenSwitch in the system tray. Save your work before choosing Quit OpenSwitch because it stops every managed profile.'],
  ['Which accounts can I monitor?','Usage monitoring is available for Codex. Approve the local helper for each run to check limits once per minute. Readings stay in memory. Claude usage monitoring is unavailable.'],
  ['Can each profile use a different proxy?','Yes. Choose the Windows default, an HTTP, HTTPS or SOCKS5 proxy, or a saved VLESS connection. Route checks contact api.ipify.org. Applications may ignore proxy settings.'],
  ['What happens when I delete a profile?','The profile disappears from the list. Its files stay on disk unless you explicitly choose to permanently delete the data folder.'],
]
const icon=(paths,size=19,fill=false)=>`<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" fill="${fill?'currentColor':'none'}" stroke="${fill?'none':'currentColor'}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`
const icons={
  globe:icon('<circle cx="12" cy="12" r="10"/><ellipse cx="12" cy="12" rx="4.4" ry="10"/><path d="M2 12h20"/>',17),
  arrow:icon('<path d="M5 19 19 5M5 5h14v14"/>',15),
  chevron:icon('<path d="m6 9 6 6 6-6"/>',14),
  play:icon('<circle cx="12" cy="12" r="10"/><path fill="currentColor" d="m10 8 6 4-6 4z"/>',21),
  windows:icon('<path d="M1 1h10v10H1zm12 0h10v10H13zM1 13h10v10H1zm12 0h10v10H13z"/>',19,true),
  github:icon('<path d="M12 .6a11.7 11.7 0 0 0-3.7 22.8c.6.1.8-.25.8-.56v-2.2c-3.3.7-4-1.38-4-1.38-.5-1.35-1.3-1.7-1.3-1.7-1.06-.73.08-.71.08-.71 1.18.08 1.8 1.2 1.8 1.2 1.04 1.8 2.74 1.28 3.42.98.11-.76.41-1.28.75-1.57-2.61-.3-5.35-1.3-5.35-5.78 0-1.28.45-2.33 1.21-3.15-.12-.29-.52-1.49.12-3.1 0 0 .99-.32 3.23 1.2a11.4 11.4 0 0 1 5.88 0c2.24-1.52 3.23-1.2 3.23-1.2.64 1.61.24 2.81.12 3.1.76.82 1.21 1.87 1.21 3.15 0 4.49-2.75 5.48-5.37 5.77.43.36.8 1.08.8 2.18v3.21c0 .31.21.67.81.56A11.7 11.7 0 0 0 12 .6Z"/>',19,true),
}
const routes=languages.map(l=>({...l,route:'guide/'+l.code+'/'}))
const links=routes.map(l=>`<a href="${l.route}" lang="${l.code}" dir="${l.dir}">${escape(l.name)}</a>`).join('\n')
const alternates=routes.map(l=>`<link rel="alternate" hreflang="${l.code}" href="${base}${l.route}">`).join('\n')+
  `\n<link rel="alternate" hreflang="x-default" href="${base}guide/en/">`
const share=base+'media/share.png'
function page({title,description,body,structured,route='',code='en',dir='ltr'}) {
  const root=route?'../../':'./'
  const url=base+route
  return `<!doctype html>
<html lang="${code}" dir="${dir}">
<head>
<meta charset="utf-8">
<meta name="color-scheme" content="dark">
<meta name="theme-color" content="#0c0c0e">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)}</title>
<meta name="description" content="${escape(description)}">
<link rel="canonical" href="${url}">
${route?alternates:''}
<meta name="robots" content="index,follow,max-image-preview:large">
<meta property="og:type" content="${route?'article':'website'}">
<meta property="og:site_name" content="OpenSwitch">
<meta property="og:title" content="${escape(title)}">
<meta property="og:description" content="${escape(description)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${share}">
<meta property="og:image:alt" content="OpenSwitch · Windows x64">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
${route?'':`<link rel="preload" as="image" href="media/trailer-poster.jpg" fetchpriority="high">`}
<meta name="twitter:title" content="${escape(title)}">
<meta name="twitter:description" content="${escape(description)}">
<meta name="twitter:image" content="${share}">
<meta name="twitter:image:alt" content="OpenSwitch · Windows x64">
<link rel="icon" href="${root}mark.svg" type="image/svg+xml">
<link rel="preload" href="${root}outfit.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${root}style.css">
<script type="application/ld+json">${JSON.stringify({'@context':'https://schema.org',url,inLanguage:code,description,...structured}).replaceAll('<','\\u003c')}</script>
</head>
<body>
${body}
</body>
</html>
`
}
for(const file of Object.keys(apps)){
  copy('public/apps/'+file+'.png','media/icon-'+file+'.png')
  if(file!=='Chrome')copy('docs/site/media/'+file+'.webp','media/'+file+'.webp')
}
const positions=[['Codex',13.5,21.5,-12],['Antigravity',5.7,50,9],['KimiCode',18.4,80,-9],['Claude',86.5,21.5,11],['Chrome',94.3,50,-9],['ZCode',81.6,80,9]]
const values={
  ...icons,repo,releases,version,languages:links,transcript,
  tiles:positions.map(([file,x,y,angle])=>`<div class="tile" style="--x:${x}%;--y:${y}%;--angle:${angle}deg"><img src="media/icon-${file}.png" alt=""></div>`).join(''),
  apps:Object.entries(apps).map(([file,name])=>`<button data-app="${file}" aria-pressed="${file==='Codex'}" aria-controls="sessions"><img src="media/icon-${file}.png" width="26" height="26" alt="">${name}</button>`).join('\n'),
  sessions:['Personal','Research','Studio'].map(name=>`<button class="session" type="button" aria-label="Enlarge ${name} profile" aria-haspopup="dialog" data-profile="${name}" data-front="${name==='Studio'}">
    <span>${name}</span>
    <img class="screen" alt="" src="media/Codex.webp" width="1600" height="916" loading="lazy">
  </button>`).join('\n'),
  questions:questions.map(([q,a])=>`<details><summary>${q}</summary><p>${a}</p></details>`).join('\n')
}
write('index.html',page({
  title:'OpenSwitch — Open-source multi-account manager for Windows',
  description:'Run work and personal accounts side by side on Windows with OpenSwitch. Manage separate profiles for Codex, Claude, Chrome, Antigravity, Kimi Code and ZCode.',
  body:read('docs/site/home.html').replace(/\{\{(\w+)\}\}/g,(_,key)=>{
    if(!Object.hasOwn(values,key)) throw Error(key)
    return values[key]
  }),
  structured:{'@type':'SoftwareApplication',name:'OpenSwitch',operatingSystem:'Windows x64',applicationCategory:'UtilitiesApplication',
    softwareVersion:version,license:base+'LICENSE.txt',downloadUrl:releases,screenshot:base+'media/profiles.png',image:share,
    video:[
      {'@type':'VideoObject',name:'Introducing OpenSwitch',url:base+'#trailer',uploadDate,
        description:'Run work and personal profiles side by side in six Windows apps, check Codex usage and stop one ZCode session while another stays open.',
        thumbnailUrl:base+'media/trailer-poster.jpg',duration:'PT1M',contentUrl:base+'media/introducing-openswitch.mp4'},
      {'@type':'VideoObject',name:'OpenSwitch setup tour',url:base+'#tour',
        description:'Create and edit a Codex profile, run three profiles together, preview other supported apps and switch languages in OpenSwitch.',
        thumbnailUrl:base+'media/poster.webp',duration:'PT44S',contentUrl:base+'media/tour.mp4'}
    ],
    author:{'@type':'Person',name:'Abdellah El Idrissi'},sameAs:repo}
}))
for(const lang of routes){
  const {title,body,language,description}=guide(lang,true)
  const root='../../'
  mkdirSync(dir+lang.route,{recursive:true})
  write(lang.route+'index.html',page({...lang,title:title+' | OpenSwitch',description:`OpenSwitch · ${lang.name} — ${description}`,
    structured:{'@type':'TechArticle',headline:title,image:base+'media/profiles.png',about:{'@type':'SoftwareApplication',name:'OpenSwitch'}},
    body:`<header class="bar wrap">
<a class="logo" href="${root}"><img src="${root}mark.svg" width="35" height="35" alt="">OpenSwitch</a>
<a class="languages" href="${root}#languages">${icons.globe} ${escape(language)}</a>
</header>
<main class="guide">
<h1>${escape(title)}</h1>
<a class="primary" href="${releases}" style="margin-block-start:24px">${icons.windows} Windows x64 · GitHub Releases</a>
${body}
</main>
<footer class="wrap"><a href="${root}">OpenSwitch</a><a href="${repo}/blob/HEAD/docs/readme/README.${lang.code}.md">README</a><a href="${repo}">GitHub</a></footer>`
  }))
}
write('sitemap.xml',`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${['',...routes.map(l=>l.route)].map(r=>`<url><loc>${base}${r}</loc></url>`).join('\n')}
</urlset>
`)
write('robots.txt',`User-agent: *
Allow: /
Sitemap: ${base}sitemap.xml
`)
console.log(`Built ${routes.length+1} pages in ${dir} for ${base}`)
