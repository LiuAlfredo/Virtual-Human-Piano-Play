import {test} from 'node:test'
import assert from 'node:assert/strict'
import {existsSync,readFileSync} from 'node:fs'
import midi from '@tonejs/midi'
import {chromium} from 'playwright-core'
import {score,performance,library,studioScore} from '../src/music.mjs'
import {arrange,inspectMidi,arrangeMidi,readMidi,selectMidi} from '../src/arrange.mjs'
import {sound} from '../src/audio.js'
import {midiBytes,longMidi} from './midi-fixtures.mjs'
import {strikeAge} from '../src/accents.mjs'

test('15、20、30、60 秒及整曲触键波纹按实际周期计算',()=>{
  const whole=selectMidi(readMidi(longMidi(180)),undefined,'full').seconds
  for(const length of [15,20,30,60,whole]){
    assert.ok(Math.abs(strikeAge(1,1200,false,length)+.2)<1e-10)
    assert.ok(Math.abs(strikeAge(length+.1,100,false,length)-length)<1e-10)
    assert.ok(Math.abs(strikeAge(.1,(length-.2)*1000,true,length)-.3)<1e-10)
    assert.equal(strikeAge(.1,(length-.2)*1000,false,length)<0,true)
    assert.ok(strikeAge(1,1200,true,length)>.55)
    assert.ok(strikeAge(length-.2,(length-.2)*1000,false,length)<1e-10)
  }
})

test('网络谱的自动选段可复现，手动设为 0、指定秒数与末段均有效',()=>{
  const midiFile=new midi.Midi()
  const track=midiFile.addTrack()
  for(let i=0;i<80;i++)track.addNote({midi:60+Math.floor(i/20),time:i*.5,duration:.5,velocity:.5+i/200})
  const bytes=midiFile.toArray()
  const {duration,maxStart,autoStart}=inspectMidi(bytes)
  assert.equal(duration,40)
  assert.equal(maxStart,21)
  assert.ok(autoStart>0&&autoStart<=maxStart)
  assert.deepEqual(arrange(bytes),arrange(bytes,autoStart))
  for(const [start,pitch] of [[0,60],[10.1,61],[maxStart,62]]){
    const notes=performance(arrange(bytes,start))
    assert.equal(notes[0].onMs,100)
    assert.equal(notes.find(n=>n.side==='right').pitch,pitch)
    assert.ok(notes.every(n=>n.onMs<n.offMs&&n.offMs<=19480))
  }
  for(const start of [-1,21.1,NaN,Infinity,'1'])assert.throws(()=>arrange(bytes,start),/起点/)
})

test('内置曲目以完整和弦为起点，回绕时所有触键和两手时钟仍有效',()=>{
  for(const {id} of library){
    const original=score(id)
    assert.deepEqual(score(id,0),original)
    for(const start of [0,5.5,original.at(-1).onMs/1000]){
      const segment=score(id,start)
      const notes=performance(segment)
      assert.equal(notes.length,original.length)
      assert.equal(notes[0].onMs,100)
      assert.ok(notes.every((n,i)=>n.onMs<n.offMs&&n.offMs<=19480&&n.velocity>0&&n.velocity<=1&&(!i||n.onMs>=notes[i-1].onMs)))
      assert.ok(notes.some((n,i)=>n.velocity!==segment[i].velocity))
      assert.deepEqual(notes.map(n=>n.pitch).sort(),original.map(n=>n.pitch).sort())
    }
    assert.throws(()=>score(id,-.5),/起点/)
  }
  const canon=score('canon')
  const final=score('canon',canon.at(-1).onMs/1000)
  assert.deepEqual(final.slice(0,5).map(n=>n.pitch),[50,54,57,69,74])
})

test('固定时长与整曲保持唯一事件、真实起音及 CC64 释放',()=>{
  for(const length of [15,30,60]){
    const notes=studioScore('cascade',null,length)
    assert.equal(new Set(notes.map(n=>n.id)).size,notes.length)
    assert.ok(notes.every(n=>n.onMs<n.offMs&&n.offMs<length*1000))
    assert.ok(notes.at(-1).onMs>(length-3)*1000)
  }
  const midiFile=new midi.Midi(midiBytes('R3'))
  midiFile.tracks[0].addCC({number:64,ticks:0,value:1})
  midiFile.tracks[0].addCC({number:64,ticks:1440,value:0})
  const take=arrangeMidi(selectMidi(readMidi(midiFile.toArray()),undefined,'full'),0,{mode:'original'})
  assert.equal(take.notes.length,152)
  assert.equal(take.scale,1)
  assert.equal(take.notes[0].explicitPedal,true)
  assert.ok(take.notes[0].pedalEndMs>take.notes[0].offMs)
  assert.equal(take.notes.at(-1).sourceTime,18.5)
})

const executablePath=[process.env.ProgramFiles+'/Google/Chrome/Application/chrome.exe',
  process.env['ProgramFiles(x86)']+'/Microsoft/Edge/Application/msedge.exe',
  process.env.ProgramFiles+'/Microsoft/Edge/Application/msedge.exe',
  process.env.LOCALAPPDATA+'/Google/Chrome/Application/chrome.exe'].find(existsSync)

test('长曲音频跨 12 秒分段保留踏板余音与后续起音',{skip:!executablePath},async()=>{
  const browser=await chromium.launch({executablePath,headless:true})
  try{
    const page=await browser.newPage()
    const samples={60:readFileSync('assets/piano/C4.mp3','base64')}
    const notes=[{side:'right',pitch:60,onMs:11900,offMs:11980,velocity:.8,explicitPedal:true,pedalEndMs:12400},
      {side:'right',pitch:60,onMs:12700,offMs:13000,velocity:.8}]
    const continuous=Buffer.from(await page.evaluate(sound,{samples,notes,seconds:20}),'base64')
    const chunks=await page.evaluate(sound,{samples,notes,seconds:61})
    assert.equal(chunks.length,6)
    const segmented=Buffer.concat(chunks.map(chunk=>Buffer.from(chunk,'base64')))
    assert.equal(segmented.length,61*48000*4)
    const begin=11900*48*4,end=13300*48*4
    let signal=0,difference=0
    for(let i=begin;i<end;i+=2){
      const a=continuous.readInt16LE(i),b=segmented.readInt16LE(i)
      signal+=a*a
      difference+=(a-b)**2
    }
    assert.ok(signal>0&&difference/signal<.0001)
  }finally{await browser.close()}
})

test('真实钢琴采样的循环版本保留首尾余音，普通版本正常淡出',{skip:!executablePath},async()=>{
  const browser=await chromium.launch({executablePath,headless:true})
  try{
    const page=await browser.newPage()
    const samples={60:readFileSync('assets/piano/C4.mp3','base64')}
    const notes=[100,18400].map(onMs=>({side:'right',pitch:60,onMs,offMs:onMs+900,velocity:.8}))
    for(const loop of [true,false]){
      const pcm=Buffer.from(await page.evaluate(sound,{samples,notes,loop}),'base64')
      assert.equal(pcm.byteLength,48000*20*2*2)
      const raw=new Int16Array(pcm.buffer,pcm.byteOffset,pcm.byteLength/2)
      const peak=a=>a.reduce((p,v)=>Math.max(p,Math.abs(v)),0)
      assert.equal(peak(raw),29300)
      if(loop){
        assert.ok(peak(raw.subarray(0,4800))>10&&peak(raw.subarray(-4800))>10)
        for(const c of [0,1])assert.ok(Math.abs(raw[c]-raw.at(c-2))<128)
      }else{
        assert.equal(peak(raw.subarray(0,4800)),0)
        assert.ok(peak(raw.subarray(-48))<4)
      }
    }
    const shortNotes=notes.slice(0,1)
    const voices=await Promise.all(['hall','upright','felt','crystal','cinematic','vintage'].map(tone=>page.evaluate(sound,{samples,notes:shortNotes,tone,seconds:3})))
    assert.equal(new Set(voices).size,6)
    assert.ok(voices.every(pcm=>Buffer.from(pcm,'base64').length===48000*3*4))
  }finally{await browser.close()}
})
