import {test} from 'node:test'
import assert from 'node:assert/strict'
import {build} from 'esbuild'
import {mkdirSync,readFileSync} from 'node:fs'
import {library,score,performance} from '../src/music.mjs'

mkdirSync('.work',{recursive:true})
await build({stdin:{contents:"export {cameraFor} from './src/camera';export {player} from './src/player';export {FINGER_LIMITS,THUMB_LIMITS} from './vendor/etude/limits';export {anglesOf,penetration} from './vendor/etude/audit'",resolveDir:process.cwd()},
  bundle:true,platform:'node',format:'esm',outfile:'.work/geometry.mjs'})
const {player,anglesOf,FINGER_LIMITS,THUMB_LIMITS,penetration,cameraFor}=await import('../.work/geometry.mjs')

test('固定俯视的 4K 横竖屏琴键在 0、3 秒投影相同',async()=>{
  const notes=performance(score('cascade'))
  const motion=await player(notes,readFileSync('assets/hand.glb').buffer,readFileSync('vendor/etude/kernel.wasm'))
  const key=motion.contacts.values().next().value.at
  for(const [width,height] of [[3840,2160],[2160,3840]]){
    const camera=cameraFor(notes,motion.contacts,width/height,true,'top')
    const sample=t=>{
      const cameraAt=camera(t)
      const pixel=cameraAt.position.clone().copy(key).project(cameraAt)
      return {position:cameraAt.matrixWorld.toArray(),projection:cameraAt.projectionMatrix.toArray(),focus:cameraAt.focus,
        px:(pixel.x+1)*width/2,py:(1-pixel.y)*height/2}
    }
    assert.deepEqual(sample(3),sample(0))
  }
})

test('骨骼分段边界与连续预计算逐点一致，前后寻址保持稳定',async()=>{
  const notes=performance(score('cascade'))
  const rig=readFileSync('assets/hand.glb').buffer,kernel=readFileSync('vendor/etude/kernel.wasm')
  const long=await player(notes,rig,kernel,false,false,61)
  const short=await player(notes,rig,kernel,false,false,20)
  for(const t of [9990,10050,10066.666666666666,10083.333333333334,10050,9990]){
    assert.deepEqual(long.move(t),short.move(t))
    for(const [i,part] of long.parts.entries())assert.deepEqual(part.skin.world,short.parts[i].skin.world)
  }
  assert.deepEqual(long.audit(),short.audit())
})

test('电影运镜可重复，自然换位保留原有按键位置',async()=>{
  const notes=performance(score('canon'))
  const p=await player(notes,readFileSync('assets/hand.glb').buffer,readFileSync('vendor/etude/kernel.wasm'),true,true)
  assert.equal(p.audit().length,notes.length)
  assert.ok(p.audit().every(hit=>hit.onKey&&hit.errorMm<3))
  for(const aspect of [9/16,16/9]){
    const positions=new Set()
    for(const mode of ['classic','cinema','macro','rise','hands','rhythm','top','smart']){
      const draw=cameraFor(notes,p.contacts,aspect,true,mode)
      const opening=draw(0).matrixWorld.toArray()
      const sample=draw(5).position.toArray()
      assert.ok(sample.every(Number.isFinite))
      positions.add(sample.join(','))
      assert.deepEqual(draw(20).matrixWorld.toArray(),opening)
      assert.deepEqual(draw(5).position.toArray(),sample)
    }
    assert.equal(positions.size,8)
  }
})

for(const song of library)test(song.zh,async()=>{
  const notes=performance(score(song.id))
  assert.equal(notes[0].onMs,100)
  assert.ok(notes.at(-1).onMs>17000)
  const p=await player(notes,readFileSync('assets/hand.glb').buffer,readFileSync('vendor/etude/kernel.wasm'),true)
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
  let worstAngle=0
  const camera=cameraFor(notes,p.contacts)
  const portrait=cameraFor(notes,p.contacts,9/16,true)
  const start=portrait(0).matrixWorld.clone()
  const startProjection=portrait(0).projectionMatrix.clone()
  assert.ok(portrait(1.5).userData.lift>.9)
  assert.ok(portrait(20).matrixWorld.equals(start))
  assert.ok(portrait(20).projectionMatrix.equals(startProjection))
  p.move(0)
  const opening=p.parts.map(p=>p.skin.world.slice())
  p.move(20000-1000/60)
  p.parts.forEach(({skin},i)=>{
    for(let j=0;j<skin.world.length;j++)assert.ok(Math.abs(skin.world[j]-opening[i][j])<1,'首尾手势跳动')
  })
  let extent=0,deepest=0,worst
  let portraitLeft=0,portraitRight=0,portraitHeight=0
  for(let i=0;i<1200;i++){
    const t=i/60*1000
    const down=p.move(t)
    const cam=camera(t/1000)
    const vertical=portrait(t/1000)
    assert.equal(cam.aspect,16/9)
    assert.equal(vertical.aspect,9/16)
    assert.ok(Number.isFinite(cam.focus)&&cam.focus>0)
    let leftEdge=-Infinity,rightEdge=Infinity
    for(const {side,track,rig,skin} of p.parts){
      assert.equal(rig.mesh.geometry.attributes.playingPosition.array,skin.world)
      assert.equal(rig.mesh.geometry,rig.depthMesh.geometry)
      // Disjoint x ranges prove separation for these non-crossing arrangements.
      for(let v=0;v<skin.world.length;v+=3){
        if(side==='left')leftEdge=Math.max(leftEdge,skin.world[v])
        else rightEdge=Math.min(rightEdge,skin.world[v])
      }
      if(cam.userData.lift===0&&side===cam.userData.lead){
        for(const c of track.contacts){
          if(Math.abs(t-c.on)>1000/120)continue
          const point=rig.root.position.clone().copy(c.at).project(cam)
          assert.ok(Math.max(Math.abs(point.x),Math.abs(point.y))<.95,'微距触键超出画面 '+t)
          point.copy(c.at).project(vertical)
          assert.ok(Math.max(Math.abs(point.x),Math.abs(point.y))<.95,'竖屏微距触键超出画面 '+t)
        }
      }
      for(const [name,bone] of rig.bones){
        if(name.startsWith('forearm'))continue
        const point=bone.getWorldPosition(bone.position.clone()).project(cam)
        if(cam.userData.lift===1)extent=Math.max(extent,Math.abs(point.x),Math.abs(point.y))
        if(vertical.userData.lift===1){
          bone.getWorldPosition(point).project(vertical)
          portraitLeft=Math.min(portraitLeft,point.x)
          portraitRight=Math.max(portraitRight,point.x)
          portraitHeight=Math.max(portraitHeight,Math.abs(point.y))
        }
      }
      for(let f=1;f<=5;f++){
        const {flex,spread,hinge}=anglesOf(rig,f)
        const l=FINGER_LIMITS[f],thumb=THUMB_LIMITS
        const limits=f===1?[thumb.across,thumb.palmar,thumb.mcp,thumb.ip]:[l.mcp,l.spread,l.pip,l.dip]
        ;[flex,spread,...hinge].forEach((angle,i)=>{
          const [min,max]=limits[i].hard
          worstAngle=Math.max(worstAngle,min-angle,angle-max)
        })
      }
      const own={}
      for(let f=1;f<=5;f++)own[f]=track.byFinger[f].find(c=>c.start<=t&&t<=c.up)?.pitch
      for(const hit of Object.values(penetration(skin,down,own))){
        if(hit?.depth>deepest){deepest=hit.depth;worst={side,t,...hit}}
      }
    }
    assert.ok(leftEdge<rightEdge,'双手范围重叠 '+t)
  }
  console.log(song.id,'frame extent',extent,hits.length,'onset mm',Math.max(...hits.map(r=>r.errorMm)),'key penetration mm',worst??0,'limit excess degrees',worstAngle)
  console.log(song.id,'portrait extent',portraitLeft,portraitRight,portraitHeight)
  assert.ok(portraitLeft>-.95&&portraitRight<.8&&portraitHeight<.8)
  assert.ok(extent<.95)
  assert.equal(deepest,0)
  assert.ok(worstAngle<.001)
})


