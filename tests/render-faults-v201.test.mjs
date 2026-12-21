import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {createInterface} from 'node:readline'
import {existsSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,rmSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {pathToFileURL} from 'node:url'
import {setTimeout as delay} from 'node:timers/promises'
import {studioScore,library} from '../src/music.mjs'

async function until(read,accept){
  for(let i=0;i<220;i++){
    const value=await read()
    if(accept(value))return value
    await delay(25)
  }
  assert.fail('任务没有进入预期状态')
}

const studioPreload=`
const timer=globalThis.setTimeout
globalThis.setTimeout=(fn,ms,...args)=>timer(fn,ms===120000?450:ms===45000?180:ms,...args)
globalThis.fetch=async (url,{signal}={})=>{
  if(String(url).startsWith('https://bitmidi.com/api/midi/search'))return Response.json({result:{results:[{id:23,name:'Test Piano',slug:'Test'}]}})
  if(String(url)==='https://bitmidi.com/uploads/23.mid'){
    console.log('FETCH_WAITING')
    return new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}))
  }
  throw Error('unexpected fetch '+url)
}
`
const stageChild=`
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
const {options,taskId}=JSON.parse(readFileSync(0,'utf8'))
const out=process.env.PRISM_EXPORTS+'/.work/'+taskId
mkdirSync(out,{recursive:true})
writeFileSync(out+'/partial.mp4','partial')
console.log('STAGE 正在逐帧渲染')
if(options.zh==='首帧后' || options.zh==='迟到回调')console.log('FRAME 12')
if(options.zh==='重试'){
  console.log('COVER '+Buffer.from('new-cover').toString('base64'))
  process.disconnect()
}else{
  process.on('message',message=>{
    if(message!=='cancel')return
    console.log('FRAME 24')
    console.log('COVER '+Buffer.from('stale-cover').toString('base64'))
    process.disconnect()
    process.exitCode=1
  })
}
`
async function service(t){
  const dir=mkdtempSync(join(tmpdir(),'prism-stalls-'))
  const exports=join(dir,'out')
  const loader=join(dir,'inject.mjs')
  writeFileSync(loader,studioPreload)
  writeFileSync(join(dir,'render.mjs'),stageChild)
  writeFileSync(join(dir,'studio.html'),readFileSync('studio.html'))
  const server=spawn(process.execPath,['--import',pathToFileURL(loader).href,resolve('studio.mjs'),'--no-open'],{
    cwd:dir,windowsHide:true,env:{...process.env,PRISM_EXPORTS:exports}
  })
  const log=[]
  createInterface({input:server.stdout}).on('line',line=>log.push(line))
  t.after(async()=>{
    if(server.exitCode===null){const exit=once(server,'exit');server.kill();await exit}
    rmSync(dir,{recursive:true,force:true})
  })
  const url=(await until(()=>log.find(line=>line.startsWith('PRISM_URL ')),Boolean)).slice(10)
  const get=async()=> (await (await fetch(url+'status')).json()).job
  const post=(path,value={})=>fetch(url+path,{method:'POST',headers:{Origin:new URL(url).origin,'Content-Type':'application/json'},body:JSON.stringify(value)})
  return {dir,exports,url,get,post,log}
}

test('取谱阶段取消实际终止下载请求',async t=>{
  const {url,get,post,log,exports}=await service(t)
  const found=await fetch(url+'search?source=bit&q=piano',{headers:{'X-Prism':'search'}})
  assert.equal((await found.json())[0].id,'bit23')
  const {taskId}=await (await post('render/bit23/orbit')).json()
  await until(()=>log.includes('FETCH_WAITING'),Boolean)
  assert.equal((await post('cancel/'+taskId)).status,200)
  const job=await until(get,j=>j?.state==='cancelled')
  assert.equal(job.frame,0)
  assert.ok(!existsSync(join(exports,'.work',taskId)))
})

for(const [name,frames] of [['首帧前',0],['首帧后',12]])test(name+'停滞触发看门狗并清理半成品',async t=>{
  const {get,post,exports}=await service(t)
  const {taskId}=await (await post('render/cascade/orbit',{zh:name})).json()
  const job=await until(get,j=>j?.state==='error')
  assert.equal(job.frame,frames)
  assert.match(job.error,/任务停滞/)
  assert.ok(!job.cover)
  assert.ok(!existsSync(join(exports,'.work',taskId)))
})

test('忽略已取消任务迟到的帧和封面并立即重启',async t=>{
  const {get,post,exports,url}=await service(t)
  const {taskId}=await (await post('render/cascade/orbit',{zh:'迟到回调'})).json()
  await until(get,j=>j?.frame===12)
  assert.equal((await post('cancel/'+taskId)).status,200)
  const killed=await until(get,j=>j?.state==='cancelled')
  assert.equal(killed.frame,12)
  assert.ok(!killed.cover)
  assert.ok(!existsSync(join(exports,'.work',taskId)))
  const resumed=await (await post('cover/cascade/orbit',{zh:'重试'})).json()
  const job=await until(get,j=>j?.taskId===resumed.taskId&&j.state==='done')
  assert.equal(await (await fetch(url+job.cover)).text(),'new-cover')
})

const realPreload=`
import childProcess from 'node:child_process'
import fs from 'node:fs'
import {syncBuiltinESMExports} from 'node:module'
const scenario=process.env.PRISM_TEST_FAULT
const launch=childProcess.spawn
childProcess.spawn=(file,args,options)=>{
  const child=launch(file,args,options)
  const output=args?.at(-1)
  if(scenario!=='disk'&&String(file).endsWith('/ffmpeg.exe')&&args.includes('image2pipe')&&
    (scenario==='solo'||output.endsWith('/tiktok.mp4'))){
    const write=child.stdin.write.bind(child.stdin)
    let count=0
    child.stdin.write=(...values)=>{
      const success=write(...values)
      if(++count===14)child.kill()
      return success
    }
  }
  return child
}
const move=fs.renameSync
fs.renameSync=(from,to)=>{
  if(scenario==='disk'&&String(to).endsWith('-tiktok.mp4'))throw Object.assign(Error('ENOSPC 验收注入'),{code:'ENOSPC'})
  return move(from,to)
}
syncBuiltinESMExports()
`

for(const [caseName,display] of [['solo','真实 FFmpeg 中途退出'],['dual','双平台真实 FFmpeg 单路退出'],['disk','双平台发布写盘失败回滚']]){
  test(display,{timeout:120000},async t=>{
    const dir=mkdtempSync(join(tmpdir(),'prism-render-fault-'))
    const loader=join(dir,'inject.mjs')
    writeFileSync(loader,realPreload)
    t.after(()=>rmSync(dir,{recursive:true,force:true}))
    const output=join(dir,'out')
    mkdirSync(output)
    const child=spawn(process.execPath,['--import',pathToFileURL(loader).href,'render.mjs','--studio','orbit'],{
      windowsHide:true,env:{...process.env,PRISM_EXPORTS:output,PRISM_TEST_FAULT:caseName}
    })
    const log=[]
    for(const stream of [child.stdout,child.stderr])createInterface({input:stream}).on('line',line=>log.push(line))
    const song=library.find(item=>item.id==='cascade')
    const options={length:15,quality:'quick',platform:caseName==='solo'?'douyin':'both',intensity:0}
    const ended=once(child,'close')
    child.stdin.end(JSON.stringify({song,kind:'render',notes:studioScore(song.id,null,15),seconds:15,options,
      taskId:'01234567-abcd-abcd-abcd-0123456789ab'}))
    assert.equal((await ended)[0],1,log.join('\n'))
    const expected=caseName==='disk'?/FAIL ENOSPC/:/FAIL FFmpeg 编码中断/
    assert.match(log.join('\n'),expected)
    assert.ok(log.includes('FRAME 12'))
    assert.deepEqual(readdirSync(output),['.work'])
    assert.deepEqual(readdirSync(join(output,'.work')),[])
  })
}
