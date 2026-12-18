import {test} from 'node:test'
import assert from 'node:assert/strict'
import {build} from 'esbuild'
import {mkdirSync,readFileSync} from 'node:fs'
import {library,score} from '../src/music.mjs'

mkdirSync('.work',{recursive:true})
await build({stdin:{contents:"export {cameraFor} from './src/camera';export {player} from './src/player';export {Skin,penetration} from './vendor/etude/audit'",resolveDir:process.cwd()},
  bundle:true,platform:'node',format:'esm',outfile:'.work/geometry.mjs'})
const {player,Skin,penetration,cameraFor}=await import('../.work/geometry.mjs')

for(const song of library)test(song.zh,async()=>{
  const notes=score(song.id)
  assert.ok(notes.at(-1).onMs>17000)
  const p=await player(notes,readFileSync('assets/hand.glb').buffer,readFileSync('vendor/etude/kernel.wasm'))
  const hits=p.audit()
  assert.equal(hits.length,notes.length)
  for(const n of notes){
    assert.ok(n.onMs>0&&n.onMs<n.offMs&&n.offMs<=20000)
    const h=hits.find(r=>r.id===n.id)
    assert.equal(h.pitch,n.pitch)
    assert.equal(h.ms,n.onMs)
    assert.ok(h.onKey&&h.errorMm<3,JSON.stringify(h))
    if(n.printed)assert.equal(h.finger,n.printed)
    for(const r of hits){
      if(r.id!==n.id&&r.side===h.side&&r.finger===h.finger)
        assert.ok(r.ms<n.onMs||r.ms>=n.offMs,JSON.stringify([n,r]))
    }
  }
  const skins=p.parts.map(({rig})=>new Skin(rig))
  const camera=cameraFor(notes)
  let extent=0,deepest=0,worst
  for(let i=0;i<1200;i++){
    const t=i/60*1000
    const down=p.move(t)
    const cam=camera(t/1000)
    for(const [j,{side,track,rig}] of p.parts.entries()){
      for(const [name,bone] of rig.bones){
        if(name.startsWith('forearm'))continue
        const point=bone.getWorldPosition(bone.position.clone()).project(cam)
        extent=Math.max(extent,Math.abs(point.x),Math.abs(point.y))
      }
      skins[j].update()
      const own={}
      for(let f=1;f<=5;f++)own[f]=track.byFinger[f].find(c=>c.start<=t&&t<=c.up)?.pitch
      const hit=penetration(skins[j],down,own).worst
      if(hit?.depth>deepest){deepest=hit.depth;worst={side,t,...hit}}
    }
  }
  console.log(song.id,'frame extent',extent,hits.length,'onset mm',Math.max(...hits.map(r=>r.errorMm)),'adjacent key mm',worst)
  assert.ok(extent<.95)
  assert.ok(deepest<3)
})


