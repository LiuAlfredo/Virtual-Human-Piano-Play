import {chromium} from 'playwright-core'
import {readFileSync,writeFileSync,appendFileSync,existsSync,renameSync,mkdirSync,rmSync,statfsSync} from 'node:fs'
import {createServer} from 'node:http'
import {spawn,execFile} from 'node:child_process'
import {once} from 'node:events'
import {randomUUID} from 'node:crypto'
import {promisify} from 'node:util'
import {library,studioScore,performance as perform} from './src/music.mjs'
import {models} from './src/models.mjs'
import {themes} from './src/themes.mjs'
import {edition,platforms,settings,videoSpec} from './src/publish.mjs'
import {samplesFor} from './src/samples.mjs'
import {download} from './src/online.mjs'
import {arrange} from './src/arrange.mjs'

const controller=new AbortController()
const {signal}=controller
process.on('message',msg=>{if(msg==='cancel')controller.abort(Error('任务已取消'))})
const [, ,id,style='orbit',...args]=process.argv
const studio=id==='--studio'
const input=studio||id==='--online'?JSON.parse(readFileSync(0,'utf8')):null
const song=studio?input.song:input||library.find(s=>s.id===id)
const taskId=studio?input.taskId:randomUUID()
const taskIdPattern=/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/
let scratch,browser,work,receiver
const encoders=[]
const exec=promisify(execFile)
const metrics={load:0,solve:0,mix:0,posters:0,transport:0,encoderWrites:0,encoderDrain:0,probe:0,publish:0}
const begin=performance.now()
try{
  if(!song)throw Error('请选择 '+library.map(s=>s.id).join(' / '))
  if(!library.some(s=>s.id===song.id)&&!/^(?:(?:cloud|bit|ham)\d{1,16}|local[\da-f]{64})$/.test(song.id))throw Error('无效曲目')
  if(!taskIdPattern.test(taskId))throw Error('无效任务')
  if(!models.some(m=>m.id===style))throw Error('未知琴型')
  const param=key=>args.includes(key)?args[args.indexOf(key)+1]:undefined
  const options=settings(song,studio?input.options:{
    format:args.includes('--portrait')?'portrait':'landscape',loop:args.includes('--loop'),
    theme:param('--theme'),platform:param('--platform'),quality:param('--quality'),start:args.includes('--start')?Number(param('--start')):null,
    camera:param('--camera'),scene:param('--scene'),hand:param('--hand'),mode:param('--mode'),motion:param('--motion'),tone:param('--tone'),
    intensity:args.includes('--intensity')?Number(param('--intensity')):undefined,titleStyle:param('--title-style'),
    length:param('--length')?(param('--length')==='full'?'full':Number(param('--length'))):undefined,encoder:param('--encoder')
  },themes)
  options.seconds=studio?(input.seconds??20):typeof options.length==='number'?options.length:20
  const notes=studio?input.notes:id==='--online'?perform(arrange(await download(song,signal),options.start),options.seconds):studioScore(id,options.start,options.seconds)
  const still=args.includes('--still')
  const kind=still?'cover':studio?input.kind:'render'
  const {width,height,fps,seconds,frames,crf,preset}=videoSpec(options,kind)
  const active=kind==='render'?(options.platform==='both'?platforms:[options.platform]):[options.previewPlatform]
  const executablePath=[process.env.ProgramFiles+'/Google/Chrome/Application/chrome.exe',process.env['ProgramFiles(x86)']+'/Microsoft/Edge/Application/msedge.exe',process.env.ProgramFiles+'/Microsoft/Edge/Application/msedge.exe',process.env.LOCALAPPDATA+'/Google/Chrome/Application/chrome.exe'].find(existsSync)
  if(!executablePath)throw Error('未找到 Chrome 或 Edge')
  const ffmpeg='node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe'
  const probe='node_modules/@ffprobe-installer/win32-x64/ffprobe.exe'
  const blob=path=>readFileSync(path,'base64')
  const output=process.env.PRISM_EXPORTS||'exports'
  scratch=process.env.PRISM_EXPORTS?output+'/.work':'.work'
  mkdirSync(scratch,{recursive:true})
  mkdirSync(output,{recursive:true})
  if(options.quality==='ultra'&&kind==='render'){
    const disk=statfsSync(output)
    if(disk.bavail*disk.bsize<Math.max(512*1024**2,seconds*20*1024**2*active.length))
      throw Error('4K 导出磁盘空间不足。清理空间或手动选择 2K / 1080p。')
  }
  work=scratch+'/'+taskId
  mkdirSync(work,{recursive:true})
  const script=existsSync('film.bundle.js')?readFileSync('film.bundle.js','utf8'):
    (await (await import('esbuild')).build({entryPoints:['src/film.js'],bundle:true,write:false,format:'iife'})).outputFiles[0].text
  signal.throwIfAborted()
  console.log('STAGE 正在启动三维渲染器')
  browser=await chromium.launch({executablePath,headless:true,args:['--enable-gpu','--ignore-gpu-blocklist','--use-angle=d3d11']})
  const stopBrowser=()=>{browser.close().catch(()=>{})}
  signal.addEventListener('abort',stopBrowser,{once:true})
  signal.throwIfAborted()
  const page=await browser.newPage()
  const binary=process.env.PRISM_FRAME_TRANSPORT!=='base64'
  const framesReceived=[]
  if(binary){
    const receiverPath='/'+randomUUID()
    receiver=createServer(async(req,res)=>{
      const host='127.0.0.1:'+receiver.address().port
      if(req.url!==receiverPath||req.headers.host!==host)return res.writeHead(404).end()
      if(req.method==='GET')return res.writeHead(200,{'Content-Type':'text/html'}).end('<!doctype html><link rel="icon" href="data:,">')
      const length=Number(req.headers['content-length'])
      if(req.method!=='POST'||req.headers.origin!=='http://'+host||req.headers['content-type']!=='image/jpeg'||
        !(length>0&&length<=width*height*4)||framesReceived.length>=2)return res.writeHead(400).end()
      try{
        const chunks=[]
        for await(const chunk of req)chunks.push(chunk)
        framesReceived.push(Buffer.concat(chunks,length))
        res.writeHead(204).end()
      }catch{res.destroy()}
    })
    receiver.listen(0,'127.0.0.1')
    await once(receiver,'listening')
    await page.goto('http://127.0.0.1:'+receiver.address().port+receiverPath)
  }
  let drawError
  page.on('console',m=>{
    console.log(m.text())
    if(m.type()==='error')drawError=new Error(m.text())
  })
  page.on('pageerror',err=>{drawError=err})
  await page.addScriptTag({content:script})
  const fonts={Brush:blob('assets/fonts/mashanzheng-MaShanZheng-Regular.ttf'),Script:blob('assets/fonts/greatvibes-GreatVibes-Regular.ttf')}
  metrics.load=performance.now()-begin
  console.log('STAGE 正在求解手部运动并检查触键')
  const solveAt=performance.now()
  const audit=await page.evaluate(args=>window.setup(args),{notes,width,height,style,fonts,options,model:blob('assets/hand.glb'),kernel:blob('vendor/etude/kernel.wasm')})
  metrics.solve=performance.now()-solveAt
  console.log('落键',audit.length,'最大误差 mm',audit.reduce((max,a)=>Math.max(max,a.errorMm),0))
  verifyTouches(notes,audit)
  const frame=async(t,channels,cover=false)=>{
    signal.throwIfAborted()
    const at=performance.now()
    const data=await page.evaluate(args=>window.frames(...args),[t,channels,cover,binary])
    if(drawError)throw drawError
    const buffers=binary?framesReceived.splice(0):data.map(jpeg=>Buffer.from(jpeg,'base64'))
    if(!buffers.length)throw Error('渲染帧未到达编码器')
    metrics.transport+=performance.now()-at
    return buffers
  }
  // Each poster keeps its platform's emphasis, independently of the video title.
  const poster=async platform=>{
    if(options.coverTimes[platform]!==null)return (await frame(Math.min(options.seconds,options.coverTimes[platform]),[platform],true))[0]
    const target=(platform==='douyin'?.49:.725)*options.seconds*1000
    const energy=n=>notes.reduce((sum,k)=>sum+(Math.abs(n.onMs-k.onMs)<45?k.velocity:0),0)/(1+Math.abs(n.onMs-target)/5100)
    const candidates=notes.filter(n=>Math.abs(n.onMs-target)<5100)
    const peak=candidates.sort((a,b)=>energy(b)-energy(a))[0]
    return (await frame(Math.min(options.seconds,(Math.ceil((peak?.onMs??target)*60/1000)+4)/60),[platform],true))[0]
  }
  if(still){
    for(const arg of args.slice(args.indexOf('--still')+1)){
      if(arg.startsWith('--'))break
      const t=Number(arg)
      if(!Number.isFinite(t)||t<0||t>options.seconds)throw Error('预览时间超出视频时长')
      writeFileSync(scratch+'/'+song.id+'-'+style+t+'.jpg',(await frame(t,active))[0])
    }
  }else if(kind==='cover'){
    console.log('STAGE 正在绘制封面')
    console.log('COVER '+(await poster(active[0])).toString('base64'))
  }else{
    console.log('STAGE 正在混合钢琴录音')
    const mixAt=performance.now()
    const audioFile=work+'/audio.pcm'
    if(options.seconds>60){
      let chunks=0
      await page.exposeFunction('writePcm',pcm=>{
        signal.throwIfAborted()
        appendFileSync(audioFile,Buffer.from(pcm,'base64'))
        console.log('PROGRESS 音频写入 '+ ++chunks)
      })
    }
    const pcm=await page.evaluate(x=>window.sound(x,window.writePcm),{samples:samplesFor(notes),notes,loop:options.loop,tone:options.tone,seconds:options.seconds})
    if(pcm)writeFileSync(audioFile,Buffer.from(pcm,'base64'))
    metrics.mix=performance.now()-mixAt
    if(kind==='render'){
      console.log('STAGE 正在绘制平台封面')
      const at=performance.now()
      for(const platform of platforms)writeFileSync(work+'/'+platform+'.jpg',await poster(platform))
      metrics.posters=performance.now()-at
    }
    const {args:videoEncoder,name:encoder}=await encoderFor(ffmpeg,{width,height,fps,preset,crf,requested:options.encoder})
    const writers=active.map(platform=>{
      const title=platform==='douyin'?options.zh+' / '+options.en:options.en+' / '+options.zh
      const child=spawn(ffmpeg,['-loglevel','error','-y','-f','image2pipe','-framerate',String(fps),'-vcodec','mjpeg','-i','pipe:0',
        '-f','s16le','-ar','48000','-ac','2','-i',work+'/audio.pcm',...videoEncoder,'-pix_fmt','yuv420p',
        '-c:a','aac','-b:a','256k','-metadata','title='+title,
        '-metadata','comment=Salamander Grand Piano by Alexander Holm, CC BY 3.0 https://creativecommons.org/licenses/by/3.0/ via Tone.js, resampled and mixed. Hands from Etude / MHR.'+(song.url?' MIDI: '+song.url:''),
        '-movflags','+faststart','-t',String(seconds),work+'/'+platform+'.mp4'],{stdio:['pipe','ignore','inherit'],windowsHide:true,signal})
      let closed=false,ending=false
      const interrupted=error=>controller.abort(Error('FFmpeg 编码中断 '+platform+(error?.message?'：'+error.message:'')))
      const done=new Promise(resolve=>child.once('close',code=>{
        closed=true
        resolve(code)
        if(code!==0||!ending)interrupted()
      }))
      child.on('error',interrupted)
      child.stdin.on('error',interrupted)
      encoders.push({child,done})
      return {done,platform,finish(){ending=true;child.stdin.end()},async write(bytes){
        signal.throwIfAborted()
        if(closed||child.stdin.destroyed)throw Error('FFmpeg 编码中断 '+platform)
        if(!child.stdin.write(bytes)){
          const drain=new AbortController()
          try{
            const wait={signal:AbortSignal.any([signal,drain.signal])}
            await Promise.race([once(child.stdin,'drain',wait),once(child.stdin,'close',wait).then(()=>{
              throw Error('FFmpeg 编码中断 '+platform)
            })])
          }finally{drain.abort()}
        }
      }}
    })
    console.log('STAGE 正在逐帧渲染')
    for(let i=0;i<frames;i++){
      const images=await frame(i/fps,active)
      const writeAt=performance.now()
      await Promise.all(writers.map(({write},index)=>write(images[index]??images[0])))
      metrics.encoderWrites+=performance.now()-writeAt
      if((i+1)%Math.min(fps,12)===0||i+1===frames)console.log('FRAME',i+1)
    }
    console.log('DRAW_COUNT',frames)
    console.log('STAGE 正在完成编码')
    const drainAt=performance.now()
    for(const writer of writers)writer.finish()
    await Promise.all(writers.map(async({platform,done})=>{
      if(await done!==0)throw Error('FFmpeg 编码失败 '+platform)
    }))
    metrics.encoderDrain=performance.now()-drainAt
    console.log('STAGE 正在校验音视频轨道')
    const probeAt=performance.now()
    for(const platform of active){
      const {stdout}=await promisify(execFile)(probe,['-v','error','-show_streams','-of','json',work+'/'+platform+'.mp4'],{windowsHide:true,signal})
      const {streams}=JSON.parse(stdout)
      const [v,a]=streams
      if(v?.codec_name!=='h264'||v.pix_fmt!=='yuv420p'||v.width!==width||v.height!==height||+v.nb_frames!==frames||
        v.r_frame_rate!==fps+'/1'||+v.duration!==seconds||a?.codec_name!=='aac'||+a.sample_rate!==48000||
        a.channels!==2||!(Math.abs(+a.duration-seconds)<=.05))throw Error('音视频轨道校验失败 '+platform)
    }
    signal.throwIfAborted()
    metrics.probe=performance.now()-probeAt
    const publishAt=performance.now()
    if(kind==='trial'||kind==='preview'){
      renameSync(work+'/'+active[0]+'.mp4',scratch+'/trial-'+taskId+'.mp4')
      console.log('TRIAL trial-'+taskId+'.mp4')
    }else{
      console.log('STAGE 正在保存作品')
      const stamp=Date.now()
      const base='prism-'+stamp+'-'+taskId
      const auditFile=base+'.json'
      const covers=Object.fromEntries(platforms.map(platform=>[platform,base+'-'+platform+'.jpg']))
      const outputs=Object.fromEntries(active.map(platform=>[platform,{file:base+'-'+platform+'.mp4',cover:covers[platform],audit:auditFile}]))
      const metadata={version:2,stamp,key:edition(song,style,options),songId:song.id,song,contentId:song.contentId,queueId:input?.queueId,
        actualStart:input?.actualStart,style,options,outputs,covers,encoder}
      const moved=[]
      function move(src,dest){
        renameSync(work+'/'+src,output+'/'+dest)
        moved.push(dest)
      }
      try{
        writeFileSync(work+'/hits.json',JSON.stringify(audit,null,2))
        writeFileSync(work+'/work.json',JSON.stringify(metadata,null,2))
        for(const platform of platforms)move(platform+'.jpg',covers[platform])
        for(const platform of active)move(platform+'.mp4',outputs[platform].file)
        move('hits.json',auditFile)
        // The manifest is the commit marker for a complete batch.
        move('work.json',base+'.work.json')
      }catch(error){
        for(const file of moved)rmSync(output+'/'+file,{force:true})
        throw error
      }
      console.log('BATCH '+JSON.stringify(metadata))
      for(const {file} of Object.values(outputs))console.log('DONE',file)
    }
    metrics.publish=performance.now()-publishAt
    const browserMetrics=await page.evaluate(()=>window.prismMetrics)
    console.log('TIMINGS '+JSON.stringify({...metrics,...browserMetrics,wall:performance.now()-begin,encoder}))
  }
}catch(e){
  console.log('FAIL '+(signal.aborted?signal.reason.message:e.message).split('\n')[0].slice(0,120))
  process.exitCode=1
}finally{
  for(const {child} of encoders)if(child.exitCode===null&&!child.killed)child.kill()
  await Promise.all(encoders.map(({done})=>done))
  await browser?.close()
  if(receiver){receiver.close();receiver.closeAllConnections()}
  if(work)rmSync(work,{recursive:true,force:true})
  if(process.connected)process.disconnect()
}

async function encoderFor(ffmpeg,{width,height,fps,preset,crf,requested}){
  const fallback={name:'libx264',args:['-c:v','libx264','-preset',preset,'-crf',String(crf)]}
  if(requested!=='auto')return fallback
  console.log('STAGE 正在试编码并检查硬件')
  for(const [name,tune] of [['h264_nvenc',['-preset','slow','-rc','vbr','-cq',String(crf)]],
    ['h264_qsv',['-global_quality',String(crf)]],['h264_amf',['-rc','cqp','-qp_i',String(crf),'-qp_p',String(crf)]]]){
    const args=['-c:v',name,...tune]
    try{
      await exec(ffmpeg,['-v','error','-f','lavfi','-i',`color=c=black:s=${width}x${height}:r=${fps}`,
        '-frames:v','6',...args,'-pix_fmt','yuv420p','-f','null','-'],{windowsHide:true,timeout:12000,signal})
      console.log('ENCODER '+name)
      return {name,args}
    }catch(e){signal.throwIfAborted();console.log('ENCODER_UNAVAILABLE '+name+' '+(e.stderr?.trim().split(/\r?\n/)[0]||e.message.split(/\r?\n/)[0]))}
  }
  console.log('ENCODER libx264')
  return fallback
}

function verifyTouches(notes,audit){
  const expected=new Map(notes.map(n=>[n.id,n]))
  const fingers=new Map()
  if(audit.length!==notes.length)throw Error('触键检查失败：音符数量不一致')
  for(const hit of [...audit].sort((a,b)=>a.ms-b.ms)){
    const note=expected.get(hit.id)
    if(!note||hit.side!==note.side||hit.pitch!==note.pitch||hit.ms!==note.onMs||!hit.onKey||!(hit.errorMm<3)||
      (note.printed&&note.printed!==hit.finger))throw Error('触键检查失败：'+JSON.stringify(hit))
    expected.delete(hit.id)
    const finger=hit.side+hit.finger
    if(fingers.get(finger)>hit.ms)throw Error('触键检查失败：同指占用 '+finger+' '+hit.ms)
    fingers.set(finger,note.keyOffMs??note.offMs)
  }
}
