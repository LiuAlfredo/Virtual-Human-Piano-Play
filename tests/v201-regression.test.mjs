import {test} from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import {existsSync,mkdtempSync,writeFileSync,renameSync,readFileSync,rmSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {chromium} from 'playwright-core'
import midi from '@tonejs/midi'
import {midiBytes} from './midi-fixtures.mjs'
import {openWorkspace} from '../src/workspace.mjs'
import {library} from '../src/music.mjs'
import {edition,settings} from '../src/publish.mjs'
import {themes} from '../src/themes.mjs'

const browserPath=[process.env.ProgramFiles+'/Google/Chrome/Application/chrome.exe',
  process.env['ProgramFiles(x86)']+'/Microsoft/Edge/Application/msedge.exe'].find(existsSync)

async function studio(t,seed){
  const dir=mkdtempSync(join(tmpdir(),'prism-v201-'))
  seed?.(dir)
  const token='prism-acceptance-desktop'
  const server=spawn(process.execPath,['studio.mjs','--no-open'],{windowsHide:true,
    env:{...process.env,PRISM_EXPORTS:dir,PRISM_DESKTOP_TOKEN:token}})
  const lines=createInterface({input:server.stdout})
  const base=await new Promise((resolve,reject)=>{
    lines.on('line',line=>{if(line.startsWith('PRISM_URL '))resolve(line.slice(10,-1))})
    server.once('exit',code=>reject(Error('验收服务启动失败 '+code)))
  })
  t.after(async()=>{
    if(server.exitCode===null){const exited=once(server,'exit');server.kill();await exited}
    rmSync(dir,{recursive:true,force:true})
  })
  const status=async()=> (await fetch(base+'/status')).json()
  const post=(route,body,headers={})=>fetch(base+route,{method:'POST',headers:{Origin:base,...headers},body,signal:AbortSignal.timeout(25000)})
  const json=(route,body={})=>post(route,JSON.stringify(body),{'Content-Type':'application/json'})
  const upload=(bytes,store='session')=>post('/import',bytes,{'Content-Type':'application/octet-stream','X-Prism-Name':'R1.mid','X-Prism-Store':store})
  const reference=(path,expected)=>post('/desktop-reference',path,{'X-Prism-Desktop':token,
    ...(expected?{'X-Prism-Expected':expected}:{})})
  return {dir,base,status,json,upload,reference}
}
async function browserTest(t,seed){
  const service=await studio(t,seed)
  const browser=await chromium.launch({executablePath:browserPath,headless:true})
  t.after(()=>browser.close())
  const page=await browser.newPage({viewport:{width:1440,height:960}})
  page.setDefaultTimeout(15000)
  await page.goto(service.base)
  await page.waitForSelector('#themes button')
  return {...service,page}
}
async function dropMidi(page,bytes){
  await page.locator('#dropMidi').evaluate((target,content)=>{
    const dataTransfer=new DataTransfer()
    dataTransfer.items.add(new File([Uint8Array.from(content)],'R1-拖放.mid',{type:'audio/midi'}))
    for(const type of ['dragover','drop'])target.dispatchEvent(new DragEvent(type,{dataTransfer,bubbles:true,cancelable:true}))
  },[...bytes])
  await page.waitForSelector('#timeline:not([hidden])')
}
async function chooseStart(page,value){
  await page.locator('#mode [value=manual]').click()
  await page.locator('#from').fill(String(value))
  await page.locator('#from').press('Tab')
}
async function listen(page){
  const response=page.waitForResponse(res=>res.url().includes('/listen/'))
  await page.locator('#listen').click()
  const res=await response
  assert.equal(res.status(),200,await res.text())
  return res.json()
}

test('R1 拖放后由 15 秒切换为 20 秒，起点在提示后落在有效边界',{skip:!browserPath},async t=>{
  const {page}=await browserTest(t)
  await dropMidi(page,midiBytes('R1'))
  await page.selectOption('#length','15')
  await chooseStart(page,6)
  assert.equal((await listen(page)).start,6)
  await page.selectOption('#length','20')
  await page.waitForFunction(()=>document.querySelector('#selectionNote').textContent.includes('4.15'))
  assert.equal(Number(await page.inputValue('#from')),Number(await page.locator('#from').getAttribute('max')))
  assert.equal(+((await listen(page)).start.toFixed(2)),4.15)
})

test('缩小音轨范围时同步显示调整后的起点与试听范围',{skip:!browserPath},async t=>{
  const {page}=await browserTest(t)
  const score=new midi.Midi(midiBytes('R1'))
  const extra=score.addTrack()
  for(let n=0;n<28;n++)extra.addNote({midi:60+n%5,time:20+n*.5,duration:.4,velocity:.7})
  await dropMidi(page,score.toArray())
  await chooseStart(page,6)
  await page.locator('#tracks input').last().uncheck()
  await page.waitForFunction(()=>document.querySelector('#selectionNote').textContent.includes('4.15'))
  assert.equal(+((await listen(page)).start.toFixed(2)),4.15)
})

test('新旧风格预设均保留 15 秒、标题、曲目和手动位置',{skip:!browserPath},async t=>{
  const {page,status}=await browserTest(t,dir=>{
    const ws=openWorkspace(dir)
    ws.state.presets.push({id:'old',name:'旧整曲预设',style:'orbit',options:{length:'full',tone:'felt',start:0,zh:'旧标题'}})
    ws.persist()
  })
  await dropMidi(page,midiBytes('R1'))
  await page.selectOption('#length','full')
  await page.getByText('我的预设',{exact:true}).click()
  await page.fill('#presetName','整曲保存')
  await page.click('#savePreset')
  await page.getByText('整曲保存',{exact:true}).waitFor()
  assert.equal((await status()).presets.find(p=>p.name==='整曲保存').options.length,undefined)
  await page.selectOption('#length','15')
  await chooseStart(page,6)
  await page.fill('#zh','当前标题')
  for(const preset of ['旧整曲预设','整曲保存']){
    await page.locator('#presetList .item',{hasText:preset}).getByRole('button',{name:'应用',exact:true}).click()
    assert.equal(await page.inputValue('#length'),'15')
    assert.equal(await page.inputValue('#zh'),'当前标题')
    assert.equal(await page.inputValue('#from'),'6')
    assert.equal((await listen(page)).start,6)
  }
})

test('旧成片仍可从历史播放，默认与自定义封面都走新版渲染',{skip:!browserPath},async t=>{
  const song=library.find(song=>song.id==='cascade')
  const config=settings(song,{format:'portrait',loop:true},themes)
  const base='cascade-orbit-portrait-douyin-original-loop-auto-600'
  const id='prism-1-01234567-abcd-abcd-abcd-0123456789ab'
  const byOldRenderer=id+'-douyin.mp4'
  const key=edition(song,'orbit',config)
  const oldKey=JSON.stringify([3,...JSON.parse(key).slice(1)])
  const {page}=await browserTest(t,dir=>{
    writeFileSync(join(dir,base+'.mp4'),'legacy sample')
    writeFileSync(join(dir,base+'-douyin.jpg'),'legacy cover')
    writeFileSync(join(dir,byOldRenderer),'sample')
    writeFileSync(join(dir,id+'.work.json'),JSON.stringify({
      version:2,key:oldKey,stamp:1,songId:song.id,song,style:'orbit',options:config,
      outputs:{douyin:{file:byOldRenderer,cover:byOldRenderer.replace('.mp4','.jpg')}},covers:{}
    }))
  })
  assert.equal(await page.locator('article video').getAttribute('src'),null)
  const history=page.locator('#workList')
  assert.equal(await history.getByText(base+'.mp4',{exact:false}).count(),1)
  const links=history.getByRole('link',{includeHidden:true})
  assert.ok(await links.evaluateAll((items,name)=>items.some(link=>link.getAttribute('href')===name),byOldRenderer))
  await page.route('**/cover/cascade/orbit',route=>route.fulfill({status:202}))
  const initialCover=page.waitForRequest('**/cover/cascade/orbit')
  await page.locator('#preview').click()
  assert.equal((await initialCover).postDataJSON().length,20)
  await page.selectOption('#length','60')
  await page.locator('#cinema summary').click()
  await page.fill('#cover-douyin','1')
  await page.locator('#cover-douyin').press('Tab')
  await page.waitForFunction(()=>!document.querySelector('video').getAttribute('src'))
  const rendered=page.waitForRequest('**/cover/cascade/orbit')
  await page.locator('#preview').click()
  assert.equal((await rendered).postDataJSON().coverTimes.douyin,1)
  assert.equal((await rendered).postDataJSON().length,60)
})

test('同一曲谱的 session 导入保持 reference，明确复制才切换到 copy',async t=>{
  const {dir,reference,upload,status}=await studio(t)
  const path=join(dir,'original.mid'),bytes=midiBytes('R1')
  writeFileSync(path,bytes)
  const saved=await reference(path)
  assert.equal(saved.status,200,await saved.clone().text())
  const {song}=await saved.json()
  assert.equal(song.storage,'reference')
  assert.equal((await (await upload(bytes)).json()).song.storage,'reference')
  const state=JSON.parse(readFileSync(join(dir,'.prism','workspace.json')))
  assert.equal(state.library[song.id].reference,path)
  assert.equal((await (await upload(bytes,'copy')).json()).song.storage,'copy')
  assert.equal((await status()).localSongs[0].storage,'copy')
  assert.equal((await (await upload(bytes)).json()).song.storage,'copy')
  assert.ok(existsSync(path))
  assert.ok(existsSync(join(dir,'.prism','library-midi',song.contentId+'.mid')))
})

test('移动原文件后引用报错，恢复工程从快照独立读取 range、listen、enqueue',async t=>{
  const {dir,reference,json,status}=await studio(t)
  const path=join(dir,'original.mid'),bytes=midiBytes('R3')
  writeFileSync(path,bytes)
  const saved=await reference(path)
  assert.equal(saved.status,200,await saved.clone().text())
  const {song}=await saved.json()
  const name='prism-1-01234567-abcd-abcd-abcd-0123456789ab'
  const file=name+'-douyin.mp4'
  const pathFor=action=>'/'+action+'/'+song.id+'/orbit'
  openWorkspace(dir).remember(song.contentId,bytes)
  writeFileSync(join(dir,name+'.work.json'),JSON.stringify({version:2,stamp:1,song,options:{length:20},style:'orbit',
    outputs:{douyin:{file}},covers:{}}))
  const moved=join(dir,'moved.mid')
  renameSync(path,moved)
  for(const action of ['range','listen','enqueue'])assert.equal((await json(pathFor(action))).status,400)
  const restored=await json('/restore-work/'+file)
  assert.equal(restored.status,200)
  const {options}=await restored.json()
  assert.equal(options.snapshot,file)
  assert.equal((await json(pathFor('range'),options)).status,200)
  const plan=await (await json(pathFor('listen'),options)).json()
  assert.equal(plan.report.retained,152)
  await json('/queue-control/pause')
  assert.equal((await json(pathFor('enqueue'),options)).status,200)
  assert.equal((await status()).localSongs[0].storage,'reference')
  assert.equal((await json(pathFor('listen'))).status,400)
  const wrong=join(dir,'wrong.mid')
  writeFileSync(wrong,midiBytes('R1'))
  assert.equal((await reference(wrong,song.contentId)).status,400)
  assert.equal((await json(pathFor('range'))).status,400)
  assert.equal((await reference(moved,song.contentId)).status,200)
  assert.equal((await json(pathFor('range'))).status,200)
  assert.equal((await status()).localSongs[0].storage,'reference')
  assert.equal((await (await json(pathFor('listen'),options)).json()).report.retained,152)
})
