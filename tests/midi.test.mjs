import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdirSync,mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {build} from 'esbuild'
import midi from '@tonejs/midi'
import {midiBytes} from './midi-fixtures.mjs'
import {arrangeMidi,midiInfo,readMidi,selectMidi} from '../src/arrange.mjs'

mkdirSync('.work',{recursive:true})
const work=mkdtempSync('.work/midi-test-')
const data=(id,bass)=>selectMidi(readMidi(midiBytes(id,bass)))

test('MIDI 字节到 Étude：R3 与 R4 保持每个原始音高、起点及同指释放',async()=>{
  const target=work+'/score-check.mjs'
  const contents=[
    "export {validateMidi} from './src/score-worker.mjs'",
    "export {player} from './src/player'",
    "export {cameraFor} from './src/camera'",
    "export {FINGER_LIMITS,THUMB_LIMITS} from './vendor/etude/limits'",
    "export {anglesOf,penetration} from './vendor/etude/audit'"
  ].join('\n')
  await build({stdin:{contents,resolveDir:process.cwd()},bundle:true,platform:'node',format:'esm',outfile:target})
  const {validateMidi,player,cameraFor,FINGER_LIMITS,THUMB_LIMITS,anglesOf,penetration}=await import('../'+target)
  const model=Uint8Array.from(readFileSync('assets/hand.glb')).buffer
  const kernel=readFileSync('vendor/etude/kernel.wasm')
  for(const [id,bass,count] of [['R3',false,152],['R4',false,190],['R4',true,214]]){
    const score=data(id,bass)
    const {notes,report}=await validateMidi(score,0,'natural')
    assert.equal(report.retained,count)
    assert.equal(report.conflicts,0)
    assert.ok(report.maxErrorMm<3)
    assert.deepEqual(notes.filter(n=>!n.added).map(n=>[n.sourceTick,n.pitch]).sort(),
      score.notes.map(n=>[n.ticks,n.midi]).sort())
    assert.ok(notes.every(n=>n.keyOffMs>n.onMs))
    assert.equal(report.added,notes.filter(n=>n.added).length)
    if(id==='R4'&&!bass)assert.ok(report.added>0)
    else assert.equal(report.added,0)
    const motion=await player(notes,model,kernel,true)
    const frames=[cameraFor(notes,motion.contacts,16/9,true),cameraFor(notes,motion.contacts,9/16,true)]
    let maxPenetration=0,maxAngle=0,maxExtent=0
    for(let frame=0;frame<1200;frame++){
      const time=frame*1000/60
      const down=motion.move(time)
      const cameras=frames.map(view=>view(time/1000)).filter(camera=>camera.userData.lift===1)
      for(const {rig,track,skin} of motion.parts){
        const own={}
        for(let finger=1;finger<=5;finger++){
          own[finger]=track.byFinger[finger].find(c=>c.start<=time&&time<=c.up)?.pitch
          const {flex,spread,hinge}=anglesOf(rig,finger)
          const limit=FINGER_LIMITS[finger],thumb=THUMB_LIMITS
          const joints=limit?[limit.mcp,limit.spread,limit.pip,limit.dip]:[thumb.across,thumb.palmar,thumb.mcp,thumb.ip]
          ;[flex,spread,...hinge].forEach((angle,i)=>{
            const [lo,hi]=joints[i].hard
            maxAngle=Math.max(maxAngle,lo-angle,angle-hi)
          })
        }
        for(const hit of Object.values(penetration(skin,down,own)))maxPenetration=Math.max(maxPenetration,hit?.depth??0)
        for(const [name,bone] of rig.bones){
          if(name.startsWith('forearm'))continue
          for(const camera of cameras){
            const point=bone.getWorldPosition(bone.position.clone()).project(camera)
            maxExtent=Math.max(maxExtent,Math.abs(point.x),Math.abs(point.y))
          }
        }
      }
    }
    console.log(id,bass?'原谱含低音':'',JSON.stringify({...report,maxPenetration,maxAngle,maxExtent}))
    assert.equal(maxPenetration,0)
    assert.ok(maxAngle<.001)
    assert.ok(maxExtent<.95)
  }
})

test('MIDI 节拍网格按照速度和拍号变更换算，选轨保留全部轨道元数据',()=>{
  const song=new midi.Midi()
  song.header.tempos=[{ticks:0,bpm:120},{ticks:1920,bpm:60}]
  song.header.timeSignatures=[{ticks:0,timeSignature:[4,4]},{ticks:1920,timeSignature:[3,8]}]
  song.header.update()
  for(const [pitch,channel] of [[60,0],[48,1]]){
    const t=song.addTrack()
    t.channel=channel
    for(let i=0;i<39;i++)t.addNote({midi:pitch,ticks:i*480,durationTicks:336,velocity:.7})
  }
  const parsed=readMidi(song.toArray())
  const selected=selectMidi(parsed,[1])
  const info=midiInfo(selected)
  assert.deepEqual(info.beats.slice(0,8),[0,.5,1,1.5,2,2.5,3,3.5])
  assert.deepEqual(info.bars.slice(0,3),[0,2,3.5])
  assert.deepEqual(info.tempo,[{time:0,bpm:120},{time:2,bpm:60}])
  assert.equal(info.tracks.length,2)
  assert.ok(arrangeMidi(selected,0).notes.filter(n=>!n.added).every(n=>n.sourceTrack===1&&n.pitch===48))
  assert.throws(()=>selectMidi(parsed,[2]),/有效的非鼓音轨/)
})

test('回环服务导入 MIDI、隔离同名、拒绝损坏文件并保留精确起点',async t=>{
  const server=spawn(process.execPath,['studio.mjs','--no-open'],{windowsHide:true,
    env:{...process.env,PRISM_EXPORTS:work+'/exports'}})
  t.after(async()=>{
    if(server.exitCode===null){server.kill();await once(server,'exit')}
  })
  const base=(await once(server.stdout,'data'))[0].toString().match(/http:\/\/127\.0\.0\.1:\d+/)[0]
  const post=(path,body,headers={})=>fetch(base+path,{method:'POST',headers:{origin:base,...headers},body})
  const upload=(body,name='中文 乐谱.MiDi')=>post('/import',body,
    {'Content-Type':'application/octet-stream','X-Prism-Name':encodeURIComponent(name)})
  const file=await upload(midiBytes('R1'))
  assert.equal(file.status,200,await file.clone().text())
  const {song,info}=await file.json()
  const other=await upload(midiBytes('R2'))
  assert.equal(other.status,200,await other.clone().text())
  const fallback=await other.json()
  assert.notEqual(song.id,fallback.song.id)
  assert.ok(info.candidates.length===1)
  assert.equal(fallback.info.autoStart,24)
  assert.equal(song.zh,'中文 乐谱')
  for(const [bytes,name] of [[new Uint8Array(),'空.mid'],[midiBytes('R1').slice(0,-6),'损坏.mid'],
    [new Uint8Array([1,2,3]),'伪装.mid'],[midiBytes('R1'),'曲谱.pdf'],[new Uint8Array(2*1024*1024+1),'超限.mid']]){
    assert.equal((await upload(bytes,name)).status,400)
  }
  const {localSongs}=await (await fetch(base+'/status')).json()
  assert.equal(localSongs.length,2)
  const listen=async(id,start)=>{
    const result=await post('/listen/'+id+'/orbit',JSON.stringify({start}))
    assert.equal(result.status,200,await result.clone().text().then(s=>s.slice(0,120)))
    return result.json()
  }
  const auto=await listen(song.id,null)
  const manual=await listen(song.id,info.autoStart)
  assert.deepEqual(auto.notes,manual.notes)
  assert.equal(auto.start,info.autoStart)
  const exact=await listen(song.id,3.75)
  const rounded=await listen(song.id,3.8)
  assert.equal(exact.firstNote,3.75)
  assert.equal(exact.notes.find(n=>!n.added).pitch,60)
  assert.equal(rounded.notes.find(n=>!n.added).pitch,61)
  assert.deepEqual((await listen(fallback.song.id,null)).notes,(await listen(fallback.song.id,24)).notes)
})

process.on('exit',()=>rmSync(work,{recursive:true,force:true}))
