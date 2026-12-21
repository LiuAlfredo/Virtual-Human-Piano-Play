import {createServer} from 'node:http'
import {createReadStream,readFileSync,readdirSync,statSync,mkdirSync,rmSync,existsSync} from 'node:fs'
import {spawn,execFile} from 'node:child_process'
import {createHash,randomUUID} from 'node:crypto'
import {createInterface} from 'node:readline'
import {basename,isAbsolute} from 'node:path'
import {Worker} from 'node:worker_threads'
import {library,score,studioScore} from './src/music.mjs'
import {models} from './src/models.mjs'
import {themes} from './src/themes.mjs'
import {settings,videoSpec,presetStyle} from './src/publish.mjs'
import {samplesFor} from './src/samples.mjs'
import {sources,search,download} from './src/online.mjs'
import {midiLimit} from './src/arrange.mjs'
import {openWorkspace} from './src/workspace.mjs'

const output=process.env.PRISM_EXPORTS||'exports'
const scratch=process.env.PRISM_EXPORTS?output+'/.work':'.work'
mkdirSync(output,{recursive:true})
const html=readFileSync('studio.html')
const results=new Map(),scores=new Map(),localScores=new Map(),snapshots=new Map()
const workspace=openWorkspace(output),{state}=workspace
let scoreWorker
const movieName=/^[a-z]+\d*-[a-z]+-(?:(?:portrait|landscape)-(?:douyin|tiktok)-[a-z]+-(?:loop|once)-(?:auto|\d+)-(?:title\d+-)?)?\d+\.mp4$/
const taskPattern='[\\da-f]{8}(?:-[\\da-f]{4}){3}-[\\da-f]{12}'
const manifestName=new RegExp('^prism-\\d+-'+taskPattern+'\\.work\\.json$')
const mediaName=new RegExp('^prism-\\d+-'+taskPattern+'-(douyin|tiktok)\\.(mp4|jpg)$')
const manifestCache=new Map()
let job=null,cover,task,trial

const scoreData=(bytes,contentId=createHash('sha256').update(bytes).digest('hex'))=>({bytes,contentId,plans:new Map()})
function workScore(song){
  const bytes=workspace.get(song.contentId)
  if(!snapshots.has(song.contentId)){
    snapshots.set(song.contentId,scoreData(bytes,song.contentId))
    if(snapshots.size>5)snapshots.delete(snapshots.keys().next().value)
  }
  return snapshots.get(song.contentId)
}
const librarySong=entry=>({...entry.song,favorite:entry.favorite,lastUsed:entry.lastUsed,
  storage:entry.reference?'reference':'copy',part:entry.reference?'引用原文件':'本机曲库副本'})
async function prepare(song,options,signal){
  if(!song.source)return {duration:20,seconds:options.length==='full'?20:options.length,maxStart:options.length==='full'?0:score(song.id).at(-1).onMs/1000,autoStart:0}
  if(options.snapshot)return {data:workScore(song),contentId:song.contentId}
  if(song.source==='local'){
    const saved=state.library[song.id],memory=localScores.get(song.id)
    try{
      const bytes=saved?workspace.getLibrary(saved):null
      const data=memory?.data??scoreData(bytes,song.contentId)
      localScores.set(song.id,{data,song})
      return {data,contentId:song.contentId}
    }catch{throw Error('找不到相同内容的本地曲谱，请重新选择原 MIDI。')}
  }
  // Reuse the downloaded score between listening, moving the slider and export.
  if(!scores.has(song.id)){
    const bytes=await download(song,signal)
    scores.set(song.id,scoreData(bytes))
    if(scores.size>5)scores.delete(scores.keys().next().value)
  }
  const data=scores.get(song.id)
  return {data,contentId:data.contentId}
}
async function solveScore(data,options,{range=false,start=null,signal,progress}={}){
  const mode=options.mode??'natural'
  const length=options.length??20
  const key=JSON.stringify([options.tracks??null,mode,length,range?'range':start])
  signal?.throwIfAborted()
  if(data.plans.has(key))return data.plans.get(key)
  const packaged=new URL('./score-worker.bundle.mjs',import.meta.url)
  const url=existsSync(packaged)?packaged:await (scoreWorker??=import('esbuild').then(async ({build})=>{
    const bundle=await build({entryPoints:['src/score-worker.mjs'],bundle:true,write:false,platform:'node',format:'esm',minify:true})
    return new URL('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
  }))
  signal?.throwIfAborted()
  const worker=new Worker(url,{workerData:{bytes:data.bytes,tracks:options.tracks,mode,start,range,length}})
  let stop
  try{
    const value=await new Promise((resolve,reject)=>{
      stop=()=>reject(signal.reason)
      signal?.addEventListener('abort',stop,{once:true})
      worker.on('message',answer=>{
        if(answer.progress)progress?.()
        else if(answer.error)reject(Error(answer.error))
        else resolve(answer.data)
      })
      worker.once('error',reject)
      worker.once('exit',()=>reject(Error('曲谱处理进程未返回结果')))
    })
    data.plans.set(key,value)
    if(range&&value.primary){
      data.plans.set(JSON.stringify([options.tracks??null,mode,length,null]),value.primary)
      data.plans.set(JSON.stringify([options.tracks??null,mode,length,value.primary.start]),value.primary)
    }
    while(data.plans.size>9)data.plans.delete(data.plans.keys().next().value)
    return value
  }finally{
    signal?.removeEventListener('abort',stop)
    await worker.terminate()
  }
}
async function arrangeSong(song,data,start,options,signal,progress){
  if(data)return solveScore(data,options,{start:options.length==='full'?0:start,signal,progress})
  const seconds=options.length==='full'?20:options.length??20
  const raw=score(song.id,start)
  return {notes:studioScore(song.id,start,seconds),start:start??0,firstNote:raw[0].onMs/1000,sourceEnd:20,scale:1,seconds}
}
async function importScore(req){
  if(req.headers['content-type']!=='application/octet-stream')throw Error('请选择 MIDI 文件')
  const name=decodeURIComponent(req.headers['x-prism-name']??'')
  if(!/^.{1,240}\.midi?$/iu.test(name)||/[\\/\u0000-\u001f]/u.test(name))throw Error('仅支持 .mid 或 .midi 文件')
  if(Number(req.headers['content-length'])>midiLimit)throw Error('MIDI 文件超过 2 MiB')
  const blocks=[]
  let length=0
  for await(const block of req.iterator({destroyOnReturn:false})){
    length+=block.length
    if(length>midiLimit)throw Error('MIDI 文件超过 2 MiB')
    blocks.push(block)
  }
  const bytes=Buffer.concat(blocks)
  const data=scoreData(bytes),id='local'+data.contentId
  if(!localScores.has(id)&&[...localScores.values()].reduce((sum,item)=>sum+item.data.bytes.length,length)>64*1024*1024)
    throw Error('本次会话中的本地曲谱超过 64 MiB')
  const entry=localScores.get(id)??{data,song:{id,source:'local',contentId:data.contentId,
    title:name,zh:name.replace(/\.midi?$/i,'').trim().slice(0,128)||name.slice(0,128),en:'Piano Solo',author:'本地 MIDI',part:'仅本次会话'}}
  const {info}=await solveScore(entry.data,{}, {range:true})
  localScores.set(id,entry)
  if(req.headers['x-prism-store']==='copy')workspace.track(entry.song,{bytes})
  const song=state.library[id]?librarySong(state.library[id]):{...entry.song,storage:'session',part:'仅本次会话'}
  return {song,info}
}
const reason=e=>e.name==='TimeoutError'||e.message==='fetch failed'?'取谱超时或网络异常':e.message.slice(0,120).replace(/[\r\n]/g,' ')

async function render(current,song){
  const {taskId,style,options,kind}=current
  const control=new AbortController()
  const {signal}=control
  let watchdog,termination
  const begin=Date.now()
  const arm=ms=>{
    clearTimeout(watchdog)
    watchdog=setTimeout(()=>{
      current.error='任务停滞：'+current.stage
      control.abort(Error(current.error))
    },ms)
  }
  task={control}
  arm(90000)
  if(process.env.PRISM_EXPORTS)console.log('PRISM_BUSY')
  try{
    const {data,contentId}=current.queueId&&song.source?{data:scoreData(workspace.get(song.contentId),song.contentId),contentId:song.contentId}:
      await prepare(song,options,signal)
    signal.throwIfAborted()
    current.song={...song,contentId}
    const {notes,start:actualStart,seconds}=await arrangeSong(song,data,options.start,options,signal,()=>arm(90000))
    current.totalFrames=videoSpec({...options,seconds},kind).frames
    signal.throwIfAborted()
    current.stage='正在准备画面和声音'
    if(kind==='render'&&data)workspace.remember(contentId,data.bytes)
    const child=spawn(process.execPath,['render.mjs','--studio',style],{windowsHide:true,stdio:['pipe','pipe','pipe','ipc']})
    const lines=createInterface({input:child.stdout})
    const stop=()=>{
      if(child.connected)child.send('cancel',()=>{})
      termination=setTimeout(()=>{
        if(child.exitCode!==null||!child.pid)return
        if(process.platform==='win32')execFile('taskkill.exe',['/PID',String(child.pid),'/T','/F'],{windowsHide:true},()=>{})
        else child.kill('SIGKILL')
      },5000)
    }
    signal.addEventListener('abort',stop,{once:true})
    let lastFrameAt
    const steps=new Set()
    lines.on('line',line=>{
      if(signal.aborted)return
      if(line.startsWith('COVER ')){
        cover=Buffer.from(line.slice(6),'base64')
        current.cover='preview-'+taskId+'.jpg'
      }else if(line.startsWith('TRIAL ')){
        trial={taskId,path:'trial-'+taskId+'.mp4'}
        current.trial=trial.path
      }else if(line.startsWith('BATCH ')){
        const metadata=JSON.parse(line.slice(6))
        current.outputs=metadata.outputs
        current.covers=metadata.covers
        current.encoder=metadata.encoder
        current.file=Object.values(metadata.outputs)[0].file
      }else if(line.startsWith('STAGE ')&&line.slice(6)!==current.stage){
        current.stage=line.slice(6)
        if(current.stage==='正在保存作品')task.committing=true
        arm(120000)
        console.log(line)
      }else if(line.startsWith('PROGRESS ')&&!steps.has(line)){
        steps.add(line)
        arm(120000)
      }else if(line.startsWith('FRAME ')){
        const frame=Number(line.slice(6))
        if(!Number.isInteger(frame)||frame<=current.frame||frame>current.totalFrames)return
        const now=Date.now()
        lastFrameAt??=now
        current.frame=frame
        if(frame>=24&&now>lastFrameAt)current.eta=Math.ceil((now-lastFrameAt)*(current.totalFrames-frame)/(frame-12)/1000)
        arm(45000)
        console.log(line)
      }else if(line.startsWith('FAIL ')){
        current.error=line.slice(5)
      }else if(line.startsWith('ENCODER_UNAVAILABLE ')){
        current.encoderWarnings??=[]
        current.encoderWarnings.push(line.slice(20))
        console.log(line)
      }else console.log(line)
    })
    child.stderr.on('data',data=>process.stderr.write(data))
    child.stdin.on('error',()=>{})
    const done=new Promise(resolve=>{
      child.once('error',error=>{current.error=reason(error)})
      child.once('close',resolve)
    })
    child.stdin.end(JSON.stringify({song:{...song,contentId},options,kind,notes,actualStart,seconds,taskId,queueId:current.queueId}))
    arm(120000)
    const code=await done
    signal.throwIfAborted()
    if(code!==0||!(current.file||current.cover||current.trial))throw Error('渲染失败，请检查本机浏览器和显卡')
    current.state='done'
    current.eta=0
  }catch(e){
    current.state=task.cancelled?'cancelled':'error'
    current.error??=reason(e)
  }finally{
    clearTimeout(watchdog)
    clearTimeout(termination)
    current.elapsed=(Date.now()-begin)/1000
    try{
      rmSync(scratch+'/'+taskId,{recursive:true,force:true})
      if(current.state!=='done'&&(kind==='trial'||kind==='preview'))rmSync(scratch+'/trial-'+taskId+'.mp4',{force:true})
    }catch(error){console.error(reason(error))}
    task=null
    if(process.env.PRISM_EXPORTS)console.log('PRISM_IDLE')
    if(current.queueId){
      const item=state.queue.find(item=>item.id===current.queueId)
      Object.assign(item,{status:current.state,ended:Date.now(),error:current.error})
      workspace.persist()
    }
    setImmediate(runQueue)
  }
}

function launch(song,style,options,kind,item){
  if(trial){try{rmSync(scratch+'/'+trial.path,{force:true})}catch{} trial=null}
  cover=null
  const taskId=randomUUID()
  if(item){
    Object.assign(item,{status:'working',taskId,error:undefined})
    workspace.persist()
  }
  job={taskId,id:song.id,song,style,options,kind,queueId:item?.id,preview:kind!=='render',state:'working',
    started:Date.now(),frame:0,totalFrames:videoSpec(options,kind).frames,eta:null,stage:song.source?'正在取谱':'正在编排双手指法'}
  void render(job,song)
  return taskId
}

function runQueue(){
  if(state.paused||job?.state==='working')return
  const item=state.queue.find(item=>item.status==='waiting')
  if(item)launch(item.song,item.style,item.options,'render',item)
}

function publishedWorks(){
  const manifests=new Set(readdirSync(output).filter(file=>manifestName.test(file)))
  for(const file of manifestCache.keys())if(!manifests.has(file))manifestCache.delete(file)
  for(const file of manifests){
    if(manifestCache.has(file))continue
    try{
      const value=JSON.parse(readFileSync(output+'/'+file,'utf8'))
      if(value.version===2&&Number.isFinite(value.stamp)&&value.options&&value.outputs&&value.covers)
        manifestCache.set(file,value)
    }catch(error){console.error(reason(error))}
  }
  return [...manifestCache.values()].sort((a,b)=>b.stamp-a.stamp)
}

function findWork(name){
  if(typeof name!=='string'||!mediaName.test(name)||!name.endsWith('.mp4'))return
  return publishedWorks().find(work=>Object.values(work.outputs).some(item=>item.file===name))
}

for(const item of state.queue.filter(item=>item.status==='working')){
  item.status=publishedWorks().some(work=>work.queueId===item.id)?'done':'interrupted'
  workspace.persist()
}

function sendMovie(req,res,path){
  const size=statSync(path).size
  const range=req.headers.range?.match(/^bytes=(\d*)-(\d*)$/)
  const start=range?(range[1]?Number(range[1]):Math.max(0,size-Number(range[2]))):0
  const end=range?.[1]&&range[2]?Math.min(size-1,Number(range[2])):size-1
  if((req.headers.range&&!range)||start>end){res.writeHead(416,{'Content-Range':'bytes */'+size}).end();return}
  res.setHeader('Content-Type','video/mp4')
  res.setHeader('Accept-Ranges','bytes')
  if(range)res.setHeader('Content-Range','bytes '+start+'-'+end+'/'+size)
  res.writeHead(range?206:200,{'Content-Length':end-start+1})
  const stream=createReadStream(path,{start,end})
  res.on('close',()=>stream.destroy())
  stream.on('error',()=>res.destroy())
  stream.pipe(res)
}
const server=createServer(async(req,res)=>{
  const fail=code=>res.writeHead(code).end()
  const json=value=>res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(value))
  if(req.headers.host!==server.address().address+':'+server.address().port)return fail(403)
  const path=req.url.slice(1)
  if(req.method==='POST'){
    if(req.headers.origin!=='http://'+req.headers.host)return fail(403)
    if(path==='import'){
      try{return json(await importScore(req))}
      catch(e){return res.writeHead(400,{'Content-Type':'text/plain;charset=utf-8'}).end(reason(e))}
    }
    if(path==='desktop-reference'){
      if(!process.env.PRISM_DESKTOP_TOKEN||req.headers['x-prism-desktop']!==process.env.PRISM_DESKTOP_TOKEN)return fail(403)
      try{
        let filename=''
        for await(const chunk of req){filename+=chunk;if(filename.length>4096)return fail(413)}
        if(!isAbsolute(filename)||!/\.midi?$/i.test(filename)||statSync(filename).size>midiLimit)throw Error('请选择 2 MiB 内的 MIDI 文件')
        const bytes=readFileSync(filename),data=scoreData(bytes),id='local'+data.contentId
        const expected=req.headers['x-prism-expected']
        if(expected&&expected!==data.contentId)throw Error('文件内容与原曲谱不同')
        const {info}=await solveScore(data,{}, {range:true})
        const name=basename(filename)
        const song={id,source:'local',contentId:data.contentId,title:name,zh:name.replace(/\.midi?$/i,'').trim().slice(0,128)||'本地 MIDI',en:'Piano Solo',author:'本地 MIDI',part:'引用原文件'}
        workspace.track(song,{reference:filename})
        localScores.set(id,{song,data})
        return json({song:librarySong(state.library[id]),info})
      }catch(e){return res.writeHead(400,{'Content-Type':'text/plain;charset=utf-8'}).end(reason(e))}
    }
    const [control,target,...extra]=path.split('/')
    if(control==='queue-control'&&extra.length<=1){
      if(target==='pause'||target==='resume')state.paused=target==='pause'
      else{
        const index=state.queue.findIndex(item=>item.id===extra[0])
        const item=state.queue[index]
        if(!item)return fail(404)
        if(target==='remove'&&item.status==='waiting')state.queue.splice(index,1)
        else if(target==='retry'&&['error','cancelled','interrupted'].includes(item.status))item.status='waiting'
        else return fail(409)
      }
      workspace.persist()
      setImmediate(runQueue)
      return json({ok:true})
    }
    if(control==='library'&&extra.length===1&&/^local[a-f\d]{64}$/.test(extra[0])){
      const id=extra[0],entry=state.library[id]
      if(!entry)return fail(404)
      if(target==='remove'){delete state.library[id];localScores.delete(id)}
      else if(target==='favorite')entry.favorite=!entry.favorite
      else return fail(400)
      workspace.persist()
      return json({ok:true})
    }
    if(control==='preset'&&extra.length===0){
      try{
        let text=''
        for await(const chunk of req){text+=chunk;if(text.length>4096)return fail(413)}
        const {id,name,style,options}=JSON.parse(text||'{}')
        const existing=state.presets.find(entry=>entry.id===id)
        if(target==='remove'&&existing)state.presets.splice(state.presets.indexOf(existing),1)
        else if(target==='rename'&&existing&&typeof name==='string'&&name.trim().length>0&&name.length<=64)existing.name=name.trim()
        else if(target==='save'&&state.presets.length<100&&typeof name==='string'&&name.trim().length>0&&name.length<=64&&models.some(m=>m.id===style)){
          const look=presetStyle(settings(library[0],options??{},themes))
          state.presets.push({id:randomUUID(),name:name.trim(),style,options:look})
        }else return fail(400)
        workspace.persist()
        return json({ok:true})
      }catch(e){return res.writeHead(400,{'Content-Type':'text/plain;charset=utf-8'}).end(reason(e))}
    }
    if(control==='restore-work'&&extra.length===0){
      const work=findWork(target)
      if(!work)return fail(404)
      const song=work.song??library.find(s=>s.id===work.songId)
      if(!song)return res.writeHead(409,{'Content-Type':'text/plain;charset=utf-8'}).end('该旧版作品缺少可恢复的曲谱来源。')
      if(song.source){
        try{workScore(song)}
        catch{return res.writeHead(409,{'Content-Type':'text/plain;charset=utf-8'}).end('曲谱快照缺失，请导入原 MIDI 并确认内容标识。')}
      }
      return json({song,style:work.style,options:{...work.options,snapshot:song.source?target:undefined}})
    }
    if(control==='cancel'&&extra.length===0){
      if(!job||job.taskId!==target)return fail(404)
      if(job.state==='cancelled'||task?.cancelled)return json({taskId:target})
      if(!task||task.committing||task.control.signal.aborted)return fail(409)
      task.cancelled=true
      job.stage='正在取消并清理临时文件'
      task.control.abort(Error('任务已取消'))
      return json({taskId:target})
    }
    if(control==='discard-trial'&&extra.length===0){
      if(trial?.taskId!==target)return fail(404)
      try{rmSync(scratch+'/'+trial.path,{force:true})}catch{return fail(409)}
      trial=null
      return json({taskId:target})
    }
    const [action,id,style]=path.split('/')
    if(!['range','listen','render','cover','trial','preview','enqueue'].includes(action)||path!==action+'/'+id+'/'+style||!models.some(m=>m.id===style))return fail(404)
    try{
      let body=''
      req.setEncoding('utf8')
      for await(const data of req){
        body+=data
        if(body.length>4096)return fail(413)
      }
      const input=JSON.parse(body||'{}')
      const song=input.snapshot!==undefined?findWork(input.snapshot)?.song:
        library.find(s=>s.id===id)||state.library[id]?.song||localScores.get(id)?.song||results.get(id)
      if(song?.id!==id)return fail(404)
      const options=settings(song,input,themes)
      if(action==='enqueue'){
        const {data,contentId}=await prepare(song,options)
        if(options.start!==null)await arrangeSong(song,data,options.start,options)
        const queueId=workspace.queue({...song,contentId},style,options,data?.bytes)
        setImmediate(runQueue)
        return json({queueId})
      }
      if(action==='range'||action==='listen'){
        const control=new AbortController()
        res.once('close',()=>control.abort(Error('选段请求已结束')))
        const {data,...info}=await prepare(song,options,control.signal)
        if(action==='range'){
          const entry=state.library[song.id]
          if(entry&&Date.now()-entry.lastUsed>10000){entry.lastUsed=Date.now();workspace.persist()}
          return json(data?{...(await solveScore(data,options,{range:true,signal:control.signal})).info,contentId:data.contentId}:info)
        }
        const take=await arrangeSong(song,data,options.start,options,control.signal)
        return json({...take,samples:samplesFor(take.notes),loop:options.loop,tone:options.tone})
      }
      if(job?.state==='working')return fail(409)
      const taskId=launch(song,style,options,action)
      return res.writeHead(202,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify({taskId}))
    }catch(e){return res.writeHead(400,{'Content-Type':'text/plain;charset=utf-8'}).end(reason(e))}
  }
  if(path==='')return res.writeHead(200,{'Content-Type':'text/html;charset=utf-8'}).end(html)
  if(path==='audio.js'||path==='publish.mjs')return res.writeHead(200,{'Content-Type':'text/javascript'}).end(readFileSync('src/'+path))
  if(path.startsWith('search?')){
    if(req.headers['x-prism']!=='search')return fail(403)
    const params=new URLSearchParams(path.slice(7))
    const source=params.get('source'),q=params.get('q')?.trim()
    if(!Object.hasOwn(sources,source)||!q||q.length>80)return fail(400)
    try{
      const rows=await search(source,q)
      for(const row of rows){
        results.delete(row.id)
        results.set(row.id,row)
        if(results.size>800)results.delete(results.keys().next().value)
      }
      return res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(rows))
    }catch(e){console.error(source,e.message);return fail(502)}
  }
  if(path==='status'){
    const works=publishedWorks()
    const files=[...works.flatMap(work=>Object.values(work.outputs).map(item=>item.file)),
      ...readdirSync(output).filter(f=>movieName.test(f)).sort().reverse()]
    const progress=job?.state==='working'?{...job,elapsed:(Date.now()-job.started)/1000}:job
    const saved=Object.values(state.library).map(librarySong)
      .sort((a,b)=>Number(b.favorite)-Number(a.favorite)||b.lastUsed-a.lastUsed)
    const temp=[...localScores.values()].filter(entry=>!state.library[entry.song.id]).map(entry=>({...entry.song,storage:'session',part:'仅本次会话'}))
    return json({songs:library,localSongs:[...saved,...temp],job:progress,models,files,sources,themes,works,queue:state.queue,paused:state.paused,presets:state.presets})
  }
  if(path===job?.cover&&cover)return res.writeHead(200,{'Content-Type':'image/jpeg'}).end(cover)
  if(path===trial?.path){try{return sendMovie(req,res,scratch+'/'+path)}catch{return fail(404)}}
  if(mediaName.test(path)){
    const manifest=path.replace(/-(douyin|tiktok)\.(mp4|jpg)$/,'.work.json')
    try{
      const work=JSON.parse(readFileSync(output+'/'+manifest,'utf8'))
      if(path.endsWith('.mp4')&&Object.values(work.outputs).some(item=>item.file===path))return sendMovie(req,res,output+'/'+path)
      if(Object.values(work.covers).includes(path))return res.writeHead(200,{'Content-Type':'image/jpeg'}).end(readFileSync(output+'/'+path))
    }catch{return fail(404)}
    return fail(404)
  }
  if(/-(douyin|tiktok)\.jpg$/.test(path)&&movieName.test(path.replace(/-(douyin|tiktok)\.jpg$/,'.mp4'))){
    let bytes
    try{bytes=readFileSync(output+'/'+path)}catch{return fail(404)}
    return res.writeHead(200,{'Content-Type':'image/jpeg'}).end(bytes)
  }
  if(themes.some(t=>path==='themes/'+t.id+'.jpg')){
    if(!readdirSync('assets/themes').includes(path.slice(7)))return fail(404)
    return res.writeHead(200,{'Content-Type':'image/jpeg'}).end(readFileSync('assets/'+path))
  }
  if(/^[a-z]+-[a-z]+\.jpg$/.test(path)&&readdirSync('assets/covers').includes(path)){
    return res.writeHead(200,{'Content-Type':'image/jpeg'}).end(readFileSync('assets/covers/'+path))
  }
  if(movieName.test(path)&&readdirSync(output).includes(path)){
    try{return sendMovie(req,res,output+'/'+path)}catch{return fail(404)}
  }
  return fail(404)
})
server.listen(0,'127.0.0.1',()=>{
  const url='http://127.0.0.1:'+server.address().port+'/'
  if(process.env.PRISM_EXPORTS)console.log('PRISM_URL '+url)
  else console.log('钢琴影室已启动  '+url+'   关闭此窗口可停止服务')
  if(!process.argv.includes('--no-open'))spawn('explorer.exe',[url],{windowsHide:true})
  runQueue()
})
