import {chromium} from 'playwright-core'
import {readFileSync,writeFileSync,existsSync,renameSync,mkdirSync,rmSync} from 'node:fs'
import {spawn,execFileSync} from 'node:child_process'
import {once} from 'node:events'
import {library,score,performance as perform} from './src/music.mjs'
import {models} from './src/models.mjs'
import {themes} from './src/themes.mjs'
import {dimensions,edition,settings} from './src/publish.mjs'
import {samplesFor} from './src/samples.mjs'
import {download} from './src/online.mjs'
import {arrange} from './src/arrange.mjs'

const [, ,id,style='orbit',...args]=process.argv
const studio=id==='--studio'
const input=studio||id==='--online'?JSON.parse(readFileSync(0,'utf8')):null
const song=studio?input.song:input||library.find(s=>s.id===id)
if(!song)throw Error('请选择 '+library.map(s=>s.id).join(' / '))
if(!library.some(s=>s.id===song.id)&&!/^(cloud|bit|ham)\d{1,16}$/.test(song.id))throw Error('无效曲目')
if(!models.some(m=>m.id===style))throw Error('未知琴型')
const param=key=>args.includes(key)?args[args.indexOf(key)+1]:undefined
const options=settings(song,studio?input.options:{
  format:args.includes('--portrait')?'portrait':'landscape',loop:args.includes('--loop'),
  theme:param('--theme'),platform:param('--platform'),start:args.includes('--start')?Number(param('--start')):null
},themes)
const notes=studio?input.notes:perform(id==='--online'?arrange(await download(song),options.start):score(id,options.start))
const still=args.includes('--still'),preview=studio&&input.preview
const [width,height]=dimensions(options.format,still||preview),fps=60
const executablePath=[process.env.ProgramFiles+'/Google/Chrome/Application/chrome.exe',process.env['ProgramFiles(x86)']+'/Microsoft/Edge/Application/msedge.exe',process.env.ProgramFiles+'/Microsoft/Edge/Application/msedge.exe',process.env.LOCALAPPDATA+'/Google/Chrome/Application/chrome.exe'].find(existsSync)
if(!executablePath)throw Error('未找到 Chrome 或 Edge')
const ffmpeg='node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe'
const probe='node_modules/@ffprobe-installer/win32-x64/ffprobe.exe'
const blob=path=>readFileSync(path,'base64')
const output=process.env.PRISM_EXPORTS||'exports'
const scratch=process.env.PRISM_EXPORTS?output+'/.work':'.work'
mkdirSync(scratch,{recursive:true})
mkdirSync(output,{recursive:true})
const tmp=scratch+'/'+song.id+'-'+process.pid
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
  const audit=await page.evaluate(args=>window.setup(args),{notes,width,height,style,fonts,options,model:blob('assets/hand.glb'),kernel:blob('vendor/etude/kernel.wasm')})
  console.log('落键',audit.length,'最大误差 mm',Math.max(...audit.map(a=>a.errorMm)))
  if(audit.length!==notes.length||audit.some(r=>!r.onKey||!(r.errorMm<3)))throw Error('触键检查失败')
  const frame=async (t,cover)=>{
    const data=await page.evaluate(([time,platform])=>window.frame(time,platform),[t,cover])
    if(drawError)throw drawError
    return Buffer.from(data,'base64')
  }
  // Favour a strong chord, with enough falling notes still visible above the keyboard.
  const poster=platform=>{
    const target=platform==='douyin'?9800:14500
    const energy=n=>notes.reduce((sum,k)=>sum+(Math.abs(n.onMs-k.onMs)<45?k.velocity:0),0)/(1+Math.abs(n.onMs-target)/5100)
    const peak=notes.filter(n=>n.onMs>=4800&&n.onMs<16600).sort((a,b)=>energy(b)-energy(a))[0]
    return frame((Math.ceil((peak?.onMs??target)*fps/1000)+4)/fps,platform)
  }
  if(still){
    for(const arg of args.slice(args.indexOf('--still')+1)){
      if(arg.startsWith('--'))break
      const t=Number(arg)
      if(!Number.isFinite(t)||t<0||t>20)throw Error('预览时间超出 0 至 20 秒')
      writeFileSync(scratch+'/'+song.id+'-'+style+t+'.jpg',await frame(t))
    }
  }else if(preview){
    console.log('COVER '+(await poster(options.platform)).toString('base64'))
  }else{
    const pcm=await page.evaluate(x=>window.sound(x),{samples:samplesFor(notes),notes,loop:options.loop})
    writeFileSync(tmp+'.pcm',Buffer.from(pcm,'base64'))
    const covers={}
    for(const platform of ['douyin','tiktok'])covers[platform]=await poster(platform)
    const title=options.platform==='douyin'?options.zh+' / '+options.en:options.en+' / '+options.zh
    const enc=spawn(ffmpeg,['-loglevel','error','-y','-f','image2pipe','-framerate',String(fps),'-vcodec','mjpeg','-i','pipe:0',
      '-f','s16le','-ar','48000','-ac','2','-i',tmp+'.pcm','-c:v','libx264','-preset','fast','-crf','15','-pix_fmt','yuv420p',
      '-c:a','aac','-b:a','256k','-metadata','title='+title,
      '-metadata','comment=Salamander Grand Piano by Alexander Holm, CC BY 3.0 https://creativecommons.org/licenses/by/3.0/ via Tone.js, resampled and mixed. Hands from Etude / MHR.'+(song.url?' MIDI: '+song.url:''),
      '-movflags','+faststart','-t','20',tmp+'.mp4'],{stdio:['pipe','ignore','inherit'],windowsHide:true})
    const done=once(enc,'close')
    enc.stdin.on('error',e=>console.error(e.message))
    try{
      for(let i=0;i<fps*20;i++){
        const jpeg=await frame(i/fps)
        if(enc.stdin.destroyed)throw Error('FFmpeg 编码中断')
        if(!enc.stdin.write(jpeg))await once(enc.stdin,'drain')
        if(i%fps===0)console.log('FRAME',i)
      }
    }finally{enc.stdin.end();await done}
    if((await done)[0]!==0)throw Error('FFmpeg 编码失败')
    const {streams}=JSON.parse(execFileSync(probe,['-v','error','-show_streams','-of','json',tmp+'.mp4'],{windowsHide:true}))
    const [v,a]=streams
    if(v.width!==width||v.height!==height||+v.nb_frames!==fps*20||v.r_frame_rate!==fps+'/1'||+v.duration!==20||a.codec_name!=='aac'||+a.sample_rate!==48000||a.channels!==2||Math.abs(+a.duration-20)>.05)throw Error('音视频轨道校验失败')
    const name=edition(song,style,options)+'-'+Date.now()
    const base=output+'/'+name
    for(const [platform,bytes] of Object.entries(covers))writeFileSync(base+'-'+platform+'.jpg',bytes)
    writeFileSync(base+'.json',JSON.stringify(audit,null,2))
    renameSync(tmp+'.mp4',base+'.mp4')
    console.log('DONE',name+'.mp4')
  }
}catch(e){
  console.log('FAIL '+e.message.split('\n')[0].slice(0,120))
  throw e
}finally{
  await browser.close()
  for(const ext of ['.pcm','.mp4'])rmSync(tmp+ext,{force:true})
}
