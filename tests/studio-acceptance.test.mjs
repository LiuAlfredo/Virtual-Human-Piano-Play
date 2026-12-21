import assert from 'node:assert/strict'
import {execFile,spawn} from 'node:child_process'
import {once} from 'node:events'
import {existsSync,mkdtempSync,readFileSync,readdirSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {createInterface} from 'node:readline'
import {setTimeout as delay} from 'node:timers/promises'
import {promisify} from 'node:util'
import {test} from 'node:test'
import {chromium} from 'playwright-core'
import {midiBytes} from './midi-fixtures.mjs'

const executablePath=[process.env.ProgramFiles+'/Google/Chrome/Application/chrome.exe',
  process.env['ProgramFiles(x86)']+'/Microsoft/Edge/Application/msedge.exe',
  process.env.ProgramFiles+'/Microsoft/Edge/Application/msedge.exe',
  process.env.LOCALAPPDATA+'/Google/Chrome/Application/chrome.exe'].find(existsSync)
const probe=resolve('node_modules/@ffprobe-installer/win32-x64/ffprobe.exe')

async function waitFor(read,accept,ms=90000){
  const end=Date.now()+ms
  let item
  do{
    item=await read()
    if(item?.state==='error')assert.fail(item.error)
    if(accept(item))return item
    await delay(120)
  }while(Date.now()<end)
  assert.fail('等待超时：'+JSON.stringify(item))
}

async function assertVideo(path,{width,height,fps,seconds,frames}){
  const {stdout}=await promisify(execFile)(probe,['-v','error','-show_streams','-of','json',path],{windowsHide:true,timeout:10000})
  const [video,audio]=JSON.parse(stdout).streams
  assert.deepEqual([video.codec_name,video.pix_fmt,video.width,video.height,video.r_frame_rate,+video.duration,+video.nb_frames],
    ['h264','yuv420p',width,height,`${fps}/1`,seconds,frames])
  assert.deepEqual([audio.codec_name,+audio.sample_rate,audio.channels],['aac',48000,2])
  assert.ok(Math.abs(+audio.duration-seconds)<=.05)
}

test('实机浏览器导入 MIDI、试听、对比自动与手动、试片、取消与双平台重试',{
  skip:!executablePath?'未安装 Chrome 或 Edge':!existsSync(probe)?'缺少 Windows FFprobe':false,timeout:240000
},async t=>{
  const dir=mkdtempSync(join(tmpdir(),'prism-acceptance-'))
  const server=spawn(process.execPath,['studio.mjs','--no-open'],{windowsHide:true,env:{...process.env,PRISM_EXPORTS:dir}})
  const lines=createInterface({input:server.stdout})
  const log=[]
  lines.on('line',line=>log.push(line))
  server.stderr.on('data',bytes=>log.push(String(bytes)))
  let browser,url
  const status=async()=> (await fetch(url+'status',{signal:AbortSignal.timeout(5000)})).json()
  const cancel=id=>fetch(url+'cancel/'+id,{method:'POST',headers:{Origin:new URL(url).origin},signal:AbortSignal.timeout(5000)})
  t.after(async()=>{
    await Promise.race([browser?.close(),delay(8000)])
    if(server.exitCode===null){
      if(url)try{
        const {job}=await status()
        if(job?.state==='working'){
          await cancel(job.taskId)
          await waitFor(async()=> (await status()).job,j=>j.state!=='working',8000)
        }
      }catch{}
      if(server.exitCode===null){const exit=once(server,'exit');server.kill();await exit}
    }
    // mkdtemp created this isolated export root under the process's temporary directory.
    rmSync(dir,{recursive:true,force:true})
  })
  url=await waitFor(()=>log.find(line=>line.startsWith('PRISM_URL '))?.slice(10),Boolean,12000)
  browser=await chromium.launch({executablePath,headless:true})
  const page=await browser.newPage({viewport:{width:1280,height:800}})
  page.setDefaultTimeout(15000)
  page.setDefaultTimeout(15000)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.route(/^https?:\/\/(?!127\.0\.0\.1:)/,route=>route.abort())
  await page.goto(url)
  await page.waitForSelector('#themes button')

  const file={name:'中文 试弹.MIDI',mimeType:'audio/midi',buffer:Buffer.from(midiBytes('R1'))}
  async function upload(input){
    const pending=page.waitForResponse(r=>r.url()===url+'import'&&r.request().method()==='POST')
    await page.locator('#midiFile').setInputFiles(input)
    return pending
  }
  const response=await upload(file)
  assert.ok(response.ok(),await response.text())
  const {song}=await response.json()
  await page.waitForSelector('#candidates .candidate')
  assert.ok((await page.locator('#timeline').isVisible()))
  assert.ok((await page.locator('#importNote').innerText()).includes(file.name))
  const invalid=await upload({...file,buffer:Buffer.from('this file is not MIDI')})
  assert.equal(invalid.status(),400)
  assert.equal(await page.locator('.result.selected .pick').getAttribute('value'),song.id)

  async function listen(selector='#listen'){
    const pending=page.waitForResponse(r=>r.url().startsWith(url+'listen/'+song.id+'/'))
    await page.click(selector)
    const response=await pending
    assert.ok(response.ok(),await response.text())
    await page.waitForFunction(()=>!document.querySelector('#listen').disabled)
    return {request:response.request().postDataJSON(),plan:await response.json()}
  }
  const automatic=await listen()
  assert.equal(automatic.request.start,null)
  assert.ok(automatic.plan.notes.length>0)
  await page.click('#mode [value=manual]')
  assert.equal(Number(await page.locator('#from').inputValue()),automatic.plan.start)
  const manual=await listen()
  assert.equal(manual.request.start,automatic.plan.start)
  assert.deepEqual(manual.plan.notes,automatic.plan.notes)
  await page.click('#mode [value=auto]')
  assert.deepEqual((await listen()).plan.notes,automatic.plan.notes)
  const recommended=await listen('#candidates button[aria-label^=试听]')
  const start=recommended.request.start
  await page.click('#themes [value=sakura]')
  await page.click('#platform [value=both]')
  await page.selectOption('#previewPlatform','tiktok')
  await page.selectOption('#quality','quick')
  await page.click('#format [value=landscape]')
  assert.equal(Number(await page.locator('#from').inputValue()),start)

  async function launch(selector,action){
    const prior=(await status()).job?.taskId
    await page.click(selector)
    const accepted=await waitFor(job,j=>j?.taskId!==prior&&j?.kind===action,15000)
    assert.equal(accepted.song.id,song.id)
    return accepted.taskId
  }
  const job=async()=> (await status()).job
  const trialId=await launch('#trial','trial')
  const trial=await waitFor(job,j=>j?.taskId===trialId&&j.state==='done')
  console.log(`试片任务 ${trial.frame} 帧，${trial.elapsed} 秒`)
  assert.deepEqual([trial.frame,trial.totalFrames,trial.options.start,trial.options.previewPlatform],[72,72,start,'tiktok'])
  assert.equal((await status()).works.length,0)
  try{await page.waitForFunction(()=>document.querySelector('video').duration===3,null,{timeout:10000})}
  catch{
    assert.fail(await page.evaluate(()=>{
      const v=document.querySelector('video')
      return JSON.stringify({source:v.getAttribute('src'),duration:v.duration,mediaError:v.error?.message,note:document.querySelector('#note').textContent})
    }))
  }
  assert.ok(await page.locator('#save').isHidden())
  const ranged=await fetch(url+trial.trial,{headers:{Range:'bytes=0-23'},signal:AbortSignal.timeout(8000)})
  assert.equal(ranged.status,206)
  assert.equal((await ranged.arrayBuffer()).byteLength,24)
  await assertVideo(join(dir,'.work',trial.trial),{width:1280,height:720,fps:24,seconds:3,frames:72})
  console.log('试片媒体与 Range 校验通过')
  await page.click('#returnVideo')

  const suggestion=await launch('#recommend button:last-child','trial')
  const suggested=await waitFor(job,j=>j?.taskId===suggestion&&j.state==='done')
  assert.notEqual(suggested.options.scene,'classic')
  assert.equal(await page.inputValue('#opt-scene'),'classic')
  await page.waitForFunction(()=>document.querySelector('#note').textContent.includes('推荐场景和运镜'))
  await page.click('#returnVideo')

  const cancelledId=await launch('#render','render')
  console.log('开始实机取消验收')
  await waitFor(job,j=>j?.taskId===cancelledId&&j.frame>0)
  const cancelling=page.waitForResponse(r=>r.url()===url+'cancel/'+cancelledId)
  await page.click('#cancel')
  assert.equal((await cancelling).status(),200)
  assert.equal((await cancel(cancelledId)).status,200)
  await waitFor(job,j=>j?.taskId===cancelledId&&j.state==='cancelled')
  assert.equal((await status()).works.length,0)
  assert.ok(!existsSync(join(dir,'.work',cancelledId)))

  const completedId=await launch('#render','render')
  assert.notEqual(completedId,cancelledId)
  assert.equal((await cancel(cancelledId)).status,404)
  const completed=await waitFor(job,j=>j?.taskId===completedId&&j.state==='done')
  assert.equal(completed.frame,600)
  const {works}=await status()
  assert.equal(works.length,1)
  const [work]=works
  assert.equal(work.songId,song.id)
  assert.equal(work.options.start,start)
  assert.deepEqual(Object.keys(work.outputs).sort(),['douyin','tiktok'])
  assert.deepEqual(Object.keys(work.covers).sort(),['douyin','tiktok'])
  for(const platform of ['douyin','tiktok']){
    await page.selectOption('#previewPlatform',platform)
    await page.waitForFunction(file=>document.querySelector('#save').getAttribute('href')===file,work.outputs[platform].file)
    assert.ok(await page.locator('#save').isVisible())
    assert.ok(await page.locator('#'+platform).isVisible())
    assert.equal(await page.locator('#'+platform).getAttribute('href'),work.covers[platform])
    await assertVideo(join(dir,work.outputs[platform].file),{width:1920,height:1080,fps:30,seconds:20,frames:600})
  }
  assert.equal(work.outputs.douyin.audit,work.outputs.tiktok.audit)
  const audit=JSON.parse(readFileSync(join(dir,work.outputs.douyin.audit),'utf8'))
  assert.equal(audit.length,recommended.plan.notes.length)
  const noteById=new Map(recommended.plan.notes.map(n=>[n.id,n]))
  for(const hit of audit){
    const note=noteById.get(hit.id)
    assert.deepEqual([hit.pitch,hit.side,hit.ms],[note.pitch,note.side,note.onMs])
    assert.ok(hit.onKey&&hit.errorMm<3)
  }
  assert.deepEqual(readdirSync(dir).filter(file=>file.endsWith('.mp4')).sort(),Object.values(work.outputs).map(x=>x.file).sort())
  assert.equal(log.filter(x=>x==='DRAW_COUNT 600').length,1)
  assert.deepEqual(errors,[])
})
