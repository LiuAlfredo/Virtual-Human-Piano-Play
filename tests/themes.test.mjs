import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {accents,beamTime} from '../src/accents.mjs'
import {themes} from '../src/themes.mjs'
import {performance,score} from '../src/music.mjs'

test('主题独立配色及竖屏缩略图',()=>{
  assert.equal(new Set(themes.map(t=>t.id)).size,themes.length)
  for(const t of themes){
    if(t.id!=='original'){
      assert.ok(Number.isInteger(t.left)&&Number.isInteger(t.right))
      assert.notEqual(t.left,t.right)
    }
    const jpg=readFileSync('assets/themes/'+t.id+'.jpg')
    assert.equal(jpg.readUInt16BE(0),0xffd8)
    const frame=jpg.indexOf(Buffer.from([0xff,0xc0]))
    assert.ok(frame>0)
    assert.equal(jpg.readUInt16BE(frame+5)*9,jpg.readUInt16BE(frame+7)*16)
  }
})

test('和弦力度、光环峰值和跨周期音符',()=>{
  const notes=performance(score('cascade'))
  const cues=accents(notes,true)
  const onset=cues.byNote.get(notes[0].id)
  const final=cues.byNote.get(notes.at(-1).id)
  assert.equal(final.count,6)
  assert.equal(final.strength,1)
  assert.ok(onset.strength<final.strength)
  assert.equal(cues.at(final.on/1000).ring.pitch,final.pitch)
  assert.ok(cues.at(final.on/1000).swell>cues.at(0).swell)
  assert.ok(Math.abs(cues.at(0).swell-cues.at(20).swell)<1e-8)
  assert.equal(beamTime(19.75,notes[0],true),-.25)
  assert.equal(beamTime(19.75,notes[0],false),19.75)
  assert.equal(beamTime(19,notes.at(-1),true),19)
})
