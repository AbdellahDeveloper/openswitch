import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {createRequire} from 'node:module'
import {readFileSync,writeFileSync} from 'node:fs'
const require=createRequire(new URL('../../.local/tour-tools/package.json',import.meta.url))
const {loadImage,createCanvas}=require('@napi-rs/canvas')
const ffmpeg=require.resolve('@ffmpeg-installer/win32-x64/ffmpeg.exe')
const folder='.local/tour/',dest='docs/site/media/'
const track=JSON.parse(readFileSync(folder+'timeline.json'))
const moves=[{t:1.5,pointer:[130,185]},...track.filter(f=>f.pointer)]
const profiles={Work:'#ff9156',Studio:'#ff9156',Personal:'#79aafa',Research:'#62d3bb'}
const gallery=[['Claude','Claude'],['Antigravity','Google Antigravity'],['KimiCode','Kimi Code'],['ZCode','ZCode']]
const apps={}
for(const app of ['Codex',...gallery.map(([app])=>app)])apps[app]=await loadImage(dest+app+'.webp')
const mark=await loadImage('public/mark.svg')
const canvas=createCanvas(1600,900)
const c=canvas.getContext('2d')
const bg=createCanvas(1600,900),b=bg.getContext('2d')
const grad=b.createRadialGradient(800,810,100,800,750,980)
grad.addColorStop(0,'#83391e')
grad.addColorStop(.6,'#361d16')
grad.addColorStop(1,'#101012')
b.fillStyle=grad;b.fillRect(0,0,1600,900)
b.fillStyle='#ffceb224'
for(let x=0;x<1600;x+=25)for(let y=0;y<900;y+=25)b.fillRect(x,y,2,2)
const ease=t=>t<=0?0:t>=1?1:t*t*t*(t*(6*t-15)+10)
const lerp=(a,b,t)=>a+(b-a)*ease(t)
const keys=[
  [0,590,380,1],[1.25,590,380,1],[1.9,496,345,1.19],[2.68,412,290,1.83],
  [3.24,590,380,1.66],[4.07,590,380,1.66],[4.6,567,295,2.21],[5.35,567,295,2.21],
  [6.04,590,410,1.48],[6.3,590,390,1.55],[7.35,590,380,1.85],[8.65,590,380,1.85],
  [9.23,590,357,1.29],[10.03,585,377,1.82],[10.54,590,380,1],[12.44,590,380,1],
  [13.2,651,380,1.65],[14.06,590,380,1.9],[14.78,824,372,1.78],[15.4,680,312,1.87],
  [15.99,680,312,1.87],[16.9,663,424,1.58],[17.58,590,380,1.07],
  [18.3,538,347,1.84],[19.42,538,347,1.84],[20.04,590,380,1],
  [23.24,590,380,1],[23.86,365,325,1.51],[24.19,590,380,1.11],[25,878,293,1.68],
  [25.48,590,265,1.86],[25.92,590,243,2.62],[26.75,590,243,2.62],
  [27.12,724,283,1.52],[28.65,724,283,1.52],[28.91,467,283,1.52],[29.67,467,283,1.52],
  [29.96,724,283,1.52],[30.73,724,283,1.52],[31,590,320,1.12],[33.85,590,280,1.32],[34.32,488,290,1.26],
  [35.18,643,360,1.41],[36.22,643,360,1.41],[37,590,380,1],[38,590,380,1]
]
const callouts=[
 [1.52,'Choose an installed app'],[4.15,'Give the profile a name and color'],[6.31,'Review the route and create the profile'],
 [8.99,'Start the new Codex profile'],[12.65,'Stop a profile before editing it'],[14.53,'Rename it, then save and launch'],
 [17.62,'Start two more profiles'],[20.01,'Three Codex profiles running together'],
 [23.48,'Open Settings to switch languages'],[25.45,'Find a language by name'],[26.84,''],[31,'Supports 54 languages'],[34.42,'See every running profile in Overview']
]
const rounded=(x,y,w,h,r,fill)=>{
  c.beginPath();c.roundRect(x,y,w,h,r)
  if(fill){c.fillStyle=fill;c.fill()}
}
function layer(image,x,y,w,h,alpha=1){
  c.save();c.globalAlpha*=alpha
  c.translate(x,y)
  rounded(-w/2,-h/2,w,h,16,'#121215')
  c.save();c.clip()
  c.drawImage(image,-w/2,-h/2,w,h)
  c.restore()
  c.strokeStyle='#ffffff45';c.lineWidth=2;c.stroke()
  c.restore()
}
function windowAt(name,progress,x,y,width,offset=0){
  if(progress<=0)return
  c.save()
  c.translate(x+offset*(1-progress),y+110*(1-progress))
  c.scale(.76+progress*.24,.76+progress*.24)
  c.shadowColor='#000a';c.shadowBlur=44;c.shadowOffsetY=24
  const screen=apps.Codex
  const h=width*screen.height/screen.width
  rounded(-width/2,-h/2-56,width,h+56,17,'#101012')
  c.shadowColor='transparent'
  c.strokeStyle=profiles[name];c.lineWidth=2;c.stroke()
  layer(screen,0,0,width,h)
  c.translate(-width/2+16,-h/2-20)
  c.textAlign='left';c.font='600 27px "Segoe UI"'
  c.fillStyle=profiles[name];c.fillText(name,0,0)
  const labelWidth=c.measureText(name).width
  c.fillStyle='#dfdfdf';c.font='24px "Segoe UI"'
  c.fillText('  /  Codex',labelWidth,0)
  c.restore()
}
function stack(t){
  const enter=(delay)=>ease((t-19.84-delay)/.68)-ease((t-22.75+delay*.45)/.56)
  const p=enter(0)
  if(p<=0)return
  c.fillStyle='rgba(10,8,8,'+p*.68+')';c.fillRect(0,0,1600,900)
  windowAt('Personal',enter(.14),383,318,702,-340)
  windowAt('Research',enter(.29),1217,318,702,340)
  windowAt('Studio',p,800,565,758)
}
function pointer(t){
  const target=moves.findIndex(m=>m.t>=t)
  if(target<1 || (t>26.84&&t<33.94))return
  const m=moves[target],last=moves[target-1]
  const f=1+(t-m.t)/Math.min(.65,m.t-last.t)
  const [x,y]=last.pointer.map((v,i)=>lerp(v,m.pointer[i],f))
  c.save();c.translate(x,y-10*Math.sin(Math.PI*ease(f)))
  const age=t-last.t
  if(age<.42&&last.kind==='click'){
    c.save();c.globalAlpha=1-age/.42
    c.beginPath();c.arc(0,0,6+age*80,0,2*Math.PI)
    c.strokeStyle='#ff8b52';c.lineWidth=2;c.stroke();c.restore()
  }
  const scale=age<.22?1-.22*Math.sin(Math.PI*age/.22):1
  c.scale(scale,scale)
  c.beginPath();c.moveTo(0,0)
  for(const [x,y] of [[2,24],[8,18],[14,29],[19,26],[13,16],[22,16]])c.lineTo(x,y)
  c.closePath();c.lineJoin='round';c.lineWidth=2;c.strokeStyle='#151515';c.stroke();c.fillStyle='#fff';c.fill()
  c.restore()
}
function caption(t){
  const i=callouts.findLastIndex(([time])=>time<=t)
  if(i<0)return
  const [start,title]=callouts[i]
  const p=ease((t-start)/.21)-ease((t-(callouts[i+1]?.[0]??36.45)+.16)/.16)
  if(p<=0||!title)return
  c.save();c.globalAlpha=p
  lowerThird()
  c.textAlign='center';c.fillStyle='white'
  c.font=t>=31&&t<34.42?'bold 55px "Segoe UI"':'600 35px "Segoe UI"'
  c.fillText(title,800,839+(1-p)*18)
  c.restore()
}
function lowerThird(){
  const gradient=c.createLinearGradient(0,730,0,900)
  gradient.addColorStop(0,'#09090900')
  gradient.addColorStop(.66,'#090909ee')
  gradient.addColorStop(1,'#090909')
  c.fillStyle=gradient;c.fillRect(0,730,1600,170)
}
function focusLanguage(t){
  if(t<26.84||t>=31)return
  const index=Math.floor((t-26.84)/1.04)
  const label=['Japanese','French','Arabic','German'][index]
  const age=t-26.84-index*1.04
  const lock=ease(age/.29)
  c.save()
  lowerThird()
  const x=index===2?238:1333
  c.translate(x,401)
  c.strokeStyle='#ff985e';c.lineWidth=4
  for(const i of [-1,1])for(const j of [-1,1]){
    c.save();c.scale(i,j)
    c.translate(lerp(181,100,age/.29),lerp(92,40,age/.29))
    c.beginPath();c.moveTo(-26,0);c.lineTo(0,0);c.lineTo(0,-22);c.stroke();c.restore()
  }
  c.restore()
  c.save()
  c.fillStyle='rgba(255,236,221,'+(.15*(1-lock))+')';c.fillRect(0,0,1600,900)
  c.textAlign='center';c.font='600 53px "Segoe UI"';c.fillStyle='#ff985e'
  const typed=label.slice(0,Math.max(0,Math.floor((age-.05)*17)))
  c.fillText(typed,800,838)
  if(age<.78)c.fillRect(807+c.measureText(typed).width/2,794,3,54)
  c.restore()
}
// Insert four product views while the desktop timeline is paused.
function showcase(elapsed){
  c.save()
  c.globalAlpha=ease(elapsed/.22)-ease((elapsed-5.78)/.22)
  c.drawImage(bg,0,0)
  for(const [i,[key,label]] of gallery.entries()){
    const age=elapsed-1.5*i
    if(age<-.18||age>1.68)continue
    const img=apps[key],h=630+age*20,w=h*img.width/img.height
    const x=800+1600*(1-ease((age+.18)/.36)-ease((age-1.32)/.36))
    c.save()
    c.textAlign='center';c.font='600 54px "Segoe UI"';c.fillStyle='#fff'
    c.fillText(label,x,105)
    layer(img,x,485,w,h)
    c.restore()
  }
  c.restore()
}
function brand(t){
  const alpha=t<2?1-ease((t-1)/.65):ease((t-36.1)/.67)
  if(alpha<=0)return
  c.save();c.globalAlpha=alpha;c.drawImage(bg,0,0)
  const z=1+Math.min(t,1.5)*.022
  c.translate(800,448+20*(1-alpha));c.scale(z,z)
  c.drawImage(mark,-62,-190,124,124)
  c.textAlign='center';c.font='bold 100px "Segoe UI"';c.fillStyle='#fff';c.fillText('OpenSwitch',0,48)
  c.font='italic 53px Georgia';c.fillStyle='#ff9a66';c.fillText('All your accounts, side by side.',0,134)
  c.restore()
}
const proc=spawn(ffmpeg,['-loglevel','error','-y','-f','rawvideo','-pix_fmt','rgba','-s','1600x900','-r','30','-i','pipe:0',
 '-an','-c:v','libx264','-threads','3','-crf','17','-preset','veryfast','-pix_fmt','yuv420p','-movflags','+faststart',dest+'tour.mp4'],{stdio:['pipe','inherit','inherit'],windowsHide:true})
const end=once(proc,'close')
let current,source
for(let frame=0;frame<44*30;frame++){
  const time=frame/30
  const t=time-Math.max(0,Math.min(6,time-23.35))
  const state=track.findLast(s=>s.t<=t+.00001)
  if(current!==state.id){
    source=await loadImage(folder+state.id+'.png')
    current=state.id
  }
  const k=keys.findIndex(key=>key[0]>t)
  const [a,b1]=[keys[k-1],keys[k]]
  const [,x,y,zoom]=a.map((v,i)=>lerp(v,b1[i],(t-a[0])/(b1[0]-a[0])))
  c.drawImage(bg,0,0)
  c.save();c.translate(800,412);c.scale(zoom,zoom);c.translate(-x,-y)
  layer(source,590,380,1180,760)
  pointer(t)
  c.restore()
  const open=ease((t-10.32)/.58)-ease((t-12.12)/.47)
  if(open>0){
    c.fillStyle='rgba(0,0,0,'+open*.74+')';c.fillRect(0,0,1600,900)
    windowAt('Work',open,800,425,1100)
  }
  stack(t)
  if(frame===652)writeFileSync(dest+'poster.webp',canvas.toBuffer('image/webp',95))
  caption(t)
  focusLanguage(t)
  if(time>=23.35&&time<29.35)showcase(time-23.35)
  brand(t)
  if(!proc.stdin.write(canvas.data()))await once(proc.stdin,'drain')
  if(frame%90===0)console.log(time+'s')
}
proc.stdin.end()
if((await end)[0]!==0)throw Error('Video encoding failed')
const webm=spawn(ffmpeg,['-loglevel','error','-y','-i',dest+'tour.mp4','-vf','scale=1280:720','-c:v','libvpx-vp9',
  '-threads','4','-row-mt','1','-deadline','realtime','-cpu-used','5','-b:v','0','-crf','24','-an',dest+'tour.webm'],
  {stdio:'inherit',windowsHide:true})
if((await once(webm,'close'))[0]!==0)throw Error('WebM encoding failed')
