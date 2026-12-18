import {chromium} from 'playwright-core'
import {readFileSync,writeFileSync,existsSync,renameSync,mkdirSync,unlinkSync} from 'node:fs'
import {spawn,execFileSync} from 'node:child_process'
import {once} from 'node:events'
import {library,score} from './src/music.mjs'
import {models} from './src/models.mjs'
import {download} from './src/online.mjs'
import {arrange} from './src/arrange.mjs'

const online=process.argv[2]==='--online'
const song=online?JSON.parse(readFileSync(0,'utf8')):library.find(s=>s.id===process.argv[2])
if(!song)throw Error('请选择 '+library.map(s=>s.id).join(' / '))
if(online&&!/^(cloud|bit|ham)\d{1,16}$/.test(song.id))throw Error('无效曲目')
let notes
if(online){
  try{
    const data=await download(song)
    console.log('STAGE 编排双手指法')
    notes=arrange(data)
  }catch(e){
    console.log('FAIL '+(e.name==='TimeoutError'||e.message==='fetch failed'?'取谱超时或网络异常':e.message.slice(0,80).replace(/[\r\n]/g,' ')))
    throw e
  }
}else notes=score(song.id)
const style=process.argv[3]??'orbit'
if(!models.some(m=>m.id===style))throw Error('未知琴型')
const still=process.argv[4]==='--still'
const width=still?1280:1920, fps=60
const executablePath=[process.env.ProgramFiles+'/Google/Chrome/Application/chrome.exe',process.env['ProgramFiles(x86)']+'/Microsoft/Edge/Application/msedge.exe',process.env.ProgramFiles+'/Microsoft/Edge/Application/msedge.exe',process.env.LOCALAPPDATA+'/Google/Chrome/Application/chrome.exe'].find(existsSync)
if(!executablePath)throw Error('未找到 Chrome 或 Edge')
const ffmpeg='node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe'
const probe='node_modules/@ffprobe-installer/win32-x64/ffprobe.exe'
const blob=path=>readFileSync(path,'base64')
const output=process.env.PRISM_EXPORTS||'exports'
const scratch=process.env.PRISM_EXPORTS?output+'/.work':'.work'
mkdirSync(scratch,{recursive:true})
mkdirSync(output,{recursive:true})
const script=existsSync('film.bundle.js')?readFileSync('film.bundle.js','utf8'):
  (await (await import('esbuild')).build({entryPoints:['src/film.js'],bundle:true,write:false,format:'iife'})).outputFiles[0].text
const browser=await chromium.launch({executablePath,headless:true,args:['--enable-gpu','--ignore-gpu-blocklist','--use-angle=d3d11']})
try{
  const page=await browser.newPage()
  let drawError
  page.on('console',m=>{
    console.log(m.text())
    if(m.type()==='error')drawError=new Error(m.text())
  })
  page.on('pageerror',err=>{drawError=err})
  await page.addScriptTag({content:script})
  const fonts={Brush:blob('assets/fonts/mashanzheng-MaShanZheng-Regular.ttf'),Script:blob('assets/fonts/greatvibes-GreatVibes-Regular.ttf')}
  const audit=await page.evaluate(args=>window.setup(args),{song,notes,width,style,fonts,model:blob('assets/hand.glb'),kernel:blob('vendor/etude/kernel.wasm')})
  console.log('落键',audit.length,'最大误差 mm',Math.max(...audit.map(a=>a.errorMm)))
  if(audit.length!==notes.length||audit.some(r=>!r.onKey||!(r.errorMm<3)))throw Error('触键检查失败')
  const frame=async t=>{
    const data=await page.evaluate(x=>window.frame(x),t)
    if(drawError)throw drawError
    return Buffer.from(data,'base64')
  }
  if(still){
    for(const t of process.argv.slice(5).map(Number)){
      writeFileSync(scratch+'/'+song.id+'-'+style+t+'.jpg',await frame(t))
    }
  } else {
    const samples={}
    for(const {pitch} of notes){
      const k=Math.round(pitch/3)*3
      const file=['C','Ds','Fs','A'][k%12/3]+(Math.floor(k/12)-1)
      samples[k]??=blob('assets/piano/'+file+'.mp3')
    }
    const tmp=scratch+'/'+song.id+'-'+process.pid
    const pcm=await page.evaluate(x=>window.sound(x),{samples,notes})
    writeFileSync(tmp+'.pcm',Buffer.from(pcm,'base64'))
    const enc=spawn(ffmpeg,['-loglevel','error','-y','-f','image2pipe','-framerate',String(fps),'-vcodec','mjpeg','-i','pipe:0',
      '-f','s16le','-ar','48000','-ac','2','-i',tmp+'.pcm','-c:v','libx264','-preset','fast','-crf','15','-pix_fmt','yuv420p',
      '-c:a','aac','-b:a','256k','-metadata','title='+song.zh+' / '+song.en,
      '-metadata','comment=Salamander Grand Piano by Alexander Holm, CC BY 3.0 https://creativecommons.org/licenses/by/3.0/ via Tone.js, resampled and mixed. Hands from Etude / MHR.'+(online?' MIDI: '+song.url:''),
      '-movflags','+faststart','-t','20',tmp+'.mp4'],{stdio:['pipe','ignore','inherit'],windowsHide:true})
    const done=once(enc,'close')
    enc.stdin.on('error',e=>console.error(e.message))
    try{
      for(let i=0;i<fps*20;i++){
        const jpeg=await frame(i/fps)
        if(i===fps*11)writeFileSync(output+'/'+song.id+'-'+style+'.jpg',jpeg)
        if(enc.stdin.destroyed)throw Error('FFmpeg 编码中断')
        if(!enc.stdin.write(jpeg)) await once(enc.stdin,'drain')
        if(i%fps===0)console.log('FRAME',i)
      }
    }finally{enc.stdin.end()}
    if((await done)[0]!==0)throw Error('FFmpeg 编码失败')
    const {streams}=JSON.parse(execFileSync(probe,['-v','error','-show_streams','-of','json',tmp+'.mp4'],{windowsHide:true}))
    const [v,a]=streams
    if(v.width!==width||v.height!==1080||+v.nb_frames!==fps*20||v.r_frame_rate!==fps+'/1'||+v.duration!==20||a.codec_name!=='aac'||Math.abs(+a.duration-20)>.05)throw Error('音视频轨道校验失败')
    const name=song.id+'-'+style+'-'+Date.now()+'.mp4'
    renameSync(tmp+'.mp4',output+'/'+name)
    unlinkSync(tmp+'.pcm')
    writeFileSync(output+'/'+song.id+'.json',JSON.stringify(audit,null,2))
    console.log('DONE',name)
  }
}finally{await browser.close()}

