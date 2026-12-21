import {test} from 'node:test'
import assert from 'node:assert/strict'
import {backgroundCues} from '../src/background-cues.mjs'

const note=(pitch,onMs,velocity=.82)=>({pitch,onMs,velocity})
const noAccent={pulse:0,swell:0,ring:null}
test('环境响应分离低音、亮点、快速琶音与和弦，休止后归零',()=>{
  const low=backgroundCues([note(45,1000)],false,20)(1.1,noAccent)
  assert.equal(low.lowStrike.pitch,45)
  assert.ok(low.low>0)
  assert.equal(low.high,0)
  const run=backgroundCues([note(79,1000),note(83,1080),note(88,1160)],false,20)
  const ring={age:.13,count:3,strength:.76}
  const response=run(1.26,{pulse:1.37,swell:.64,ring})
  assert.equal(response.pulse,1)
  assert.equal(response.swell,.64)
  assert.ok(response.high>0&&response.chord>0&&response.run>low.run)
  assert.equal(run(4,noAccent).run,0)
  assert.equal(run(4,noAccent).high,0)
})
test('背景循环按实际片长传播尾音，普通模式无跨周期响应',()=>{
  for(const seconds of [15,20,30,60,177]){
    const notes=[note(46,seconds*1000-120)]
    const repeat=backgroundCues(notes,true,seconds)
    const contiguous=repeat(.11,noAccent)
    assert.ok(contiguous.low>0)
    assert.equal(contiguous.lowStrike.pitch,46)
    assert.deepEqual(repeat(0,noAccent),repeat(seconds,noAccent))
    assert.equal(backgroundCues(notes,false,seconds)(.11,noAccent).low,0)
  }
})
