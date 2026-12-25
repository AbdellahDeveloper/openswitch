const film = document.getElementById('film')
const start = document.querySelector('.start-film')
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')

function play() {
  film.currentTime = 0
  film.play().catch(()=>{ start.hidden = true })
}
if (film.canPlayType('video/mp4') || film.canPlayType('video/webm')) {
  start.hidden = false
  film.addEventListener('play',()=>{ start.hidden = true })
  film.addEventListener('ended',()=>{ start.hidden = false })
  document.getElementById('play').onclick = event=>{
    event.preventDefault()
    film.scrollIntoView({block:'center',behavior:reducedMotion.matches?'instant':'smooth'})
    film.focus({preventScroll:true})
    play()
  }
  start.onclick = play
}

const stage = document.getElementById('sessions')
const sessions = [...stage.children]
const apps = [...document.querySelectorAll('.catalog button')]
const preview = document.getElementById('preview')
const enlarged = preview.querySelector('img')
const statusApp = document.querySelector('.status span')
preview.querySelector('button').onclick = ()=>preview.close()
preview.onclick = event=>{
  if(event.target===preview)preview.close()
}
function foreground(target) {
  for(const session of sessions)session.dataset.front=String(session===target)
}
function reveal() {
  if(reducedMotion.matches)return
  sessions.forEach((window,i)=>{
    window.animate([
      {opacity:0,translate:'0 28%',scale:'.84'},
      {opacity:1,translate:'0 0',scale:'1'}
    ],{duration:540,delay:i*120,fill:'backwards',easing:'cubic-bezier(.16,1,.3,1)'})
  })
}
for(const session of sessions)session.onclick = ()=>{
  foreground(session)
  document.getElementById('preview-title').textContent=statusApp.textContent+' · '+session.dataset.profile
  enlarged.src=session.querySelector('.screen').getAttribute('src')
  enlarged.alt=statusApp.textContent+' interface preview'
  preview.showModal()
}
for(const app of apps)app.onclick = ()=>{
  for(const button of apps)button.setAttribute('aria-pressed',String(button===app))
  stage.dataset.app=app.dataset.app
  for(const session of sessions){
    const file=app.dataset.app==='Chrome'?session.dataset.profile.toLowerCase():app.dataset.app
    session.querySelector('.screen').src='media/'+file+'.webp'
  }
  statusApp.textContent=app.textContent
  foreground(sessions[2])
  reveal()
}
const observer=new IntersectionObserver(entries=>{
  if(entries[0].isIntersecting){
    reveal()
    observer.disconnect()
  }
},{threshold:.25})
observer.observe(stage)

document.querySelector('.languages').onclick = ()=>{
  document.querySelector('#languages details').open = true
}
if(location.hash === '#languages') document.querySelector('#languages details').open = true
