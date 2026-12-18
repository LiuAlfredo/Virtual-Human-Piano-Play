import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {existsSync,mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {chromium} from 'playwright-core'
import {settings,edition,dimensions} from '../src/publish.mjs'
import {themes} from '../src/themes.mjs'
import {library,score,performance} from '../src/music.mjs'

test('横竖画幅、平台、选段和标题独立匹配成片，非法配置拒绝渲染',()=>{
  const song=library[0]
  const key=opts=>edition(song,'orbit',settings(song,opts,themes))
  assert.deepEqual(dimensions('portrait'),[1440,2560])
  assert.deepEqual(dimensions('landscape'),[2560,1440])
  assert.deepEqual(dimensions('portrait',true),[720,1280])
  const versions=[{},{platform:'tiktok'},{format:'portrait'},{start:0},{start:4.5},{theme:'ocean'},{loop:true},{zh:'卡农'}]
  assert.equal(new Set(versions.map(key)).size,versions.length)
  for(const bad of [{format:'square'},{platform:'x'},{theme:'../'},{loop:'no'},{start:-1},{zh:' '},{en:'a\nb'}]){
    assert.throws(()=>key(bad))
  }
})

const executablePath=[process.env.ProgramFiles+'/Google/Chrome/Application/chrome.exe',
  process.env['ProgramFiles(x86)']+'/Microsoft/Edge/Application/msedge.exe',
  process.env.ProgramFiles+'/Microsoft/Edge/Application/msedge.exe',
  process.env.LOCALAPPDATA+'/Google/Chrome/Application/chrome.exe'].find(existsSync)

test('影室试听与手动起点同步，切歌后清除旧片段',{skip:!executablePath,timeout:45000},async t=>{
  const dir=mkdtempSync(join(tmpdir(),'prism-studio-'))
  const server=spawn(process.execPath,['studio.mjs','--no-open'],{windowsHide:true,env:{...process.env,PRISM_EXPORTS:dir}})
  t.after(async()=>{
    if(server.exitCode===null){server.kill();await once(server,'exit')}
    rmSync(dir,{recursive:true,force:true})
  })
  const url=(await once(server.stdout,'data'))[0].toString().match(/http:\/\/127.0.0.1:\d+\//)[0]
  const browser=await chromium.launch({executablePath,headless:true})
  t.after(()=>browser.close())
  const page=await browser.newPage({viewport:{width:1280,height:800}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.goto(url)
  await page.waitForSelector('#themes button')
  assert.equal(await page.locator('#themes button').count(),themes.length)
  assert.equal(await page.locator('#format [aria-pressed=true]').getAttribute('value'),'portrait')
  await page.click('#mode [value=manual]')
  await page.fill('#from','6.2')
  await page.press('#from','Tab')
  assert.equal(await page.inputValue('#start'),'6.2')
  const response=page.waitForResponse(r=>r.url().includes('/listen/cascade/orbit'))
  await page.click('#listen')
  const expected=JSON.parse(JSON.stringify(performance(score('cascade',6.2))))
  assert.deepEqual((await (await response).json()).notes,expected)
  await page.waitForFunction(()=>document.querySelector('audio').currentTime>0)
  assert.equal(await page.locator('audio').evaluate(a=>a.duration),20)
  await page.click('#platform [value=tiktok]')
  await page.click('#themes [value=sakura]')
  await page.click('#format [value=landscape]')
  assert.ok((await page.innerText('#spec')).includes('2560 × 1440'))
  await page.click('.pick[value=joy]')
  assert.ok(await page.locator('audio').isHidden())
  assert.ok(await page.locator('#clip').isHidden())
  assert.equal(await page.inputValue('#en'),'Ode to Joy')
  assert.deepEqual(errors,[])
})
