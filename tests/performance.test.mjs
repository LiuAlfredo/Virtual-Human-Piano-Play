import {test} from 'node:test'
import assert from 'node:assert/strict'
import {existsSync,readFileSync} from 'node:fs'
import midi from '@tonejs/midi'
import {chromium} from 'playwright-core'
import {score,performance,library} from '../src/music.mjs'
import {arrange,inspectMidi} from '../src/arrange.mjs'
import {sound} from '../src/audio.js'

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

const executablePath=[process.env.ProgramFiles+'/Google/Chrome/Application/chrome.exe',
  process.env['ProgramFiles(x86)']+'/Microsoft/Edge/Application/msedge.exe',
  process.env.ProgramFiles+'/Microsoft/Edge/Application/msedge.exe',
  process.env.LOCALAPPDATA+'/Google/Chrome/Application/chrome.exe'].find(existsSync)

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
  }finally{await browser.close()}
})
