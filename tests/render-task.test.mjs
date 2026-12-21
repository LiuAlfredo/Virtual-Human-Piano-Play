import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdirSync,mkdtempSync,readFileSync,writeFileSync,rmSync,readdirSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {setTimeout as wait} from 'node:timers/promises'
import {settings,edition,videoSpec} from '../src/publish.mjs'
import {library} from '../src/music.mjs'
import {themes} from '../src/themes.mjs'

test('画质、三秒规格、轨道、精确选段及谱面内容分开记录',()=>{
  const song=library[0]
  for(const [quality,width,height,fps,frames] of [
    ['quick',1080,1920,30,600],['standard',1080,1920,60,1200],
    ['high',1440,2560,60,1200],['original',1440,2560,60,1200],['ultra',2160,3840,60,1200]
  ]){
    const options=settings(song,{format:'portrait',quality,platform:'both'},themes)
    const spec=videoSpec(options)
    assert.deepEqual([spec.width,spec.height,spec.fps,spec.frames],[width,height,fps,frames])
    const trial=videoSpec(options,'trial')
    assert.deepEqual([trial.width,trial.height,trial.fps,trial.frames],[720,1280,24,72])
  }
  const key=(opts={},contentId)=>edition({...song,contentId},'orbit',settings(song,opts,themes))
  assert.notEqual(key({start:3.7501}),key({start:3.7502}))
  assert.notEqual(key({start:0}),key({start:null}))
  assert.notEqual(key({},'first'),key({},'second'))
  assert.equal(key({tracks:[2,1,2]}),key({tracks:[1,2]}))
  assert.notEqual(key({tracks:[1,2]}),key({tracks:[1]}))
  assert.equal(key({platform:'both'}),key({platform:'both',previewPlatform:'tiktok'}))
  assert.throws(()=>settings(song,{tracks:[-1]},themes),/音轨/)
  const long=settings(song,{length:60,quality:'quick'},themes)
  assert.equal(videoSpec(long).frames,1800)
  assert.equal(videoSpec(long,'preview').frames,1800)
  assert.equal(videoSpec(long,'trial').frames,72)
})

const worker=`
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
const {kind,taskId,options,song,queueId}=JSON.parse(readFileSync(0,'utf8'))
const output=process.env.PRISM_EXPORTS
const tmp=output+'/.work/'+taskId
mkdirSync(tmp,{recursive:true})
writeFileSync(tmp+'/video.mp4','partial')
process.on('message',message=>{
  if(message==='cancel'){console.log('FAIL 任务已取消');process.disconnect();process.exitCode=1}
})
console.log('STAGE 正在逐帧渲染')
if(options.zh==='编码失败'){console.log('FAIL FFmpeg 编码中断 tiktok');process.disconnect();process.exitCode=1}
else if(options.zh==='磁盘失败'){console.log('FAIL ENOSPC: no space left on device');process.disconnect();process.exitCode=1}
else if(kind==='trial'){
  writeFileSync(output+'/.work/trial-'+taskId+'.mp4','0123456789')
  console.log('TRIAL trial-'+taskId+'.mp4')
  process.disconnect()
}else{
  console.log('FRAME 12')
  if(options.zh==='取消成功')setTimeout(()=>{},2000).unref()
  else{
    const stamp=Date.now(),base='prism-'+stamp+'-'+taskId
    const outputs={douyin:{file:base+'-douyin.mp4',cover:base+'-douyin.jpg',audit:base+'.json'}}
    const covers={douyin:base+'-douyin.jpg',tiktok:base+'-tiktok.jpg'}
    for(const path of [outputs.douyin.file,...Object.values(covers)])writeFileSync(output+'/'+path,'sample')
    const metadata={version:2,stamp,songId:song.id,style:'orbit',options,outputs,covers,queueId}
    writeFileSync(output+'/'+base+'.work.json',JSON.stringify(metadata))
    console.log('BATCH '+JSON.stringify(metadata))
    process.disconnect()
  }
}
`

test('取消后可继续重试，过期取消和异常不会污染成功作品，试片可按字节读取',{timeout:20000},async t=>{
  mkdirSync('.work',{recursive:true})
  const cwd=mkdtempSync(resolve('.work','task-test-'))
  const output=join(cwd,'out')
  const service=resolve('studio.mjs')
  writeFileSync(join(cwd,'studio.html'),readFileSync('studio.html'))
  writeFileSync(join(cwd,'render.mjs'),worker)
  let server
  async function start(){
    server=spawn(process.execPath,[service,'--no-open'],{cwd,windowsHide:true,env:{...process.env,PRISM_EXPORTS:output}})
    const [data]=await once(server.stdout,'data')
    return data.toString().match(/http:\/\/127\.0\.0\.1:\d+\//)[0]
  }
  async function stop(){
    if(server?.exitCode===null){const exited=once(server,'exit');server.kill();await exited}
  }
  t.after(async()=>{await stop();rmSync(cwd,{recursive:true,force:true})})
  let url=await start()
  const status=async()=>await (await fetch(url+'status')).json()
  const post=(path,options={})=>fetch(url+path,{
    method:'POST',headers:{Origin:new URL(url).origin,'Content-Type':'application/json'},body:JSON.stringify(options)
  })
  const begin=async(kind,zh)=>{
    const response=await post(kind+'/cascade/orbit',{zh})
    assert.equal(response.status,202)
    return (await response.json()).taskId
  }
  async function until(predicate){
    for(let i=0;i<120;i++){
      const state=await status()
      if(predicate(state))return state
      await wait(25)
    }
    assert.fail(JSON.stringify(await status()))
  }
  const first=await begin('render','取消成功')
  await until(({job})=>job.frame===12)
  for(let i=0;i<2;i++)assert.equal((await post('cancel/'+first)).status,200)
  await until(({job})=>job.state==='cancelled')
  assert.deepEqual(readdirSync(join(output,'.work')),[])
  const trial=await begin('trial','试片')
  const trialJob=(await until(({job})=>job.state==='done')).job
  const response=await fetch(url+trialJob.trial,{headers:{Range:'bytes=4-7'}})
  assert.equal(response.status,206)
  assert.equal(response.headers.get('Content-Range'),'bytes 4-7/10')
  assert.equal(await response.text(),'4567')
  assert.equal((await status()).works.length,0)
  assert.equal((await post('discard-trial/'+trial)).status,200)
  assert.equal((await fetch(url+trialJob.trial)).status,404)
  const published=await begin('render','新作品')
  assert.notEqual(first,published)
  assert.equal((await post('cancel/'+first)).status,404)
  const good=await until(({job})=>job.state==='done')
  assert.equal(good.works[0].outputs.douyin.file,good.job.file)
  for(const [title,pattern] of [['编码失败',/FFmpeg 编码中断/],['磁盘失败',/ENOSPC/]]){
    await begin('render',title)
    const failed=await until(({job})=>job.state==='error')
    assert.match(failed.job.error,pattern)
    assert.deepEqual(failed.works,good.works)
    assert.deepEqual(readdirSync(join(output,'.work')),[])
  }
  await stop()
  url=await start()
  assert.deepEqual((await status()).works,good.works)
  assert.equal((await post('queue-control/pause')).status,200)
  for(const zh of ['批次第一项','编码失败','批次第三项'])assert.equal((await post('enqueue/cascade/orbit',{zh})).status,200)
  assert.equal((await status()).queue.filter(item=>item.status==='waiting').length,3)
  await stop()
  url=await start()
  assert.equal((await status()).paused,true)
  assert.equal((await post('queue-control/resume')).status,200)
  const finished=await until(s=>s.queue.length===3&&s.queue.every(item=>['done','error'].includes(item.status)))
  assert.deepEqual(finished.queue.map(item=>[item.options.zh,item.status]),[['批次第一项','done'],['编码失败','error'],['批次第三项','done']])
  await stop()
  url=await start()
  assert.equal((await status()).works.length,finished.works.length)
  assert.equal((await (await fetch(url+good.job.file)).text()),'sample')
})
