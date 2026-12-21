import {FINGER_LIMITS,THUMB_LIMITS,clamp} from '../vendor/etude/limits'
import {Skin,anglesOf} from '../vendor/etude/audit'
import {Vector3,BufferAttribute,MathUtils} from 'three'
import {parseHands,FINGER_BONES} from '../vendor/etude/rig'
import {initKernel} from '../vendor/etude/kernel'
import {fingerHand} from '../vendor/etude/fingering'
import {measureProfile} from '../vendor/etude/profile'
import {planHand, sampleHand, DEFAULT_PARAMS} from '../vendor/etude/motion'
import {poseHand} from '../vendor/etude/pose'
import {contactPoint,solveFinger,setFinger} from '../vendor/etude/ik'
import {readPose,writePose,poseSize} from '../vendor/etude/bake'
import {bodyClearance} from '../vendor/etude/clearance'
import {keyCenter,keyWidth,insideKey,keysAt,isBlack,BLACK_FRONT,KEYS} from '../vendor/etude/keyboard'

// Average quaternions on a common hemisphere. Fit pressed fingers back onto their
// exact key positions after filtering, so the moving joints never lead the audio.
function prepare(rig,track,voice,loop,expressive,seconds,progress){
  const end=seconds*1000,frames=seconds*60
  const block=seconds>60?600:frames+1
  const size=poseSize(rig), baked=new Float32Array(size*Math.min(frames+1,block+6))
  const warm={last:null}
  const checkpoints=[null]
  let bakedFrom=-1
  // The wrist anticipates accented strokes, yields at impact and rebounds.
  // Leave every engaged fingertip on its planned path for the IK pass.
  function gesture(t){
    const frame=sampleHand(track,t)
    let rise=0,weight=0
    let low=0,high=voice.length
    while(low<high){const mid=(low+high)>>>1;if(voice[mid].onMs<t-420)low=mid+1;else high=mid}
    for(let j=low;j<voice.length;j++){
      const n=voice[j]
      const dt=t-n.onMs
      if(dt< -420)break
      const power=n.velocity*n.velocity
      rise=Math.max(rise,power*(6*Math.exp(-(((dt+120)/84)**2))+3*Math.exp(-(((dt-152)/92)**2))))
      weight=Math.max(weight,power*2*Math.exp(-(((dt-15)/75)**2)))
    }
    const dy=rise-weight
    frame.wrist.y+=dy
    for(let f=1;f<=5;f++)frame.tips[f].y+=Math.max(0,dy)*(1-frame.engagement[f])
    if(expressive){
      const soon=track.contacts.find(c=>c.on>t+25)
      const gap=(soon?.on??Infinity)-t
      const e=frame.engagement
      const free=1-Math.max(e[1],e[2],e[3],e[4],e[5])
      if(gap<210&&free>.02){
        const approach=Math.sin(Math.PI*(210-gap)/185)*free*free
        frame.wrist.x+=MathUtils.clamp(soon.at.x-frame.wrist.x,-54,54)*approach*.11
        frame.wrist.y+=approach*3.5
        for(let f=1;f<=5;f++)frame.tips[f].y+=approach*(f===1?1.2:2.8)*(1-frame.engagement[f])
      }
    }
    return frame
  }
  function bake(index){
    const begin=Math.floor(Math.max(0,index-3)/block)*block
    if(begin===bakedFrom)return
    // A checkpoint carries the exact wrist solver state across each block and after a seek.
    const resume=Math.min(begin,(checkpoints.length-1)*block)
    warm.last=checkpoints[resume/block]
    for(let i=resume;i<=Math.min(frames,begin+block+5);i++){
      if(i%block===0&&i/block===checkpoints.length){
        checkpoints.push(warm.last)
        progress?.(i)
      }
      const t=i/60*1000
      poseHand(rig,track,t,gesture(t),undefined,false,warm)
      if(i>=begin)readPose(rig,baked,size*(i-begin))
    }
    bakedFrom=begin
  }
  const filtered=new Float32Array(size)
  const target=new Vector3(),tipPoint=new Vector3()
  const source=new Float32Array(size),result=new Float32Array(size)
  const opening=loop?new Float32Array(size):null
  const release=track.contacts.reduce((max,c)=>Math.max(max,c.off+c.rise),end-500)
  function sample(t){
    const i=Math.round(t*.06)
    bake(i)
    const center=(i-bakedFrom)*size
    const frame=gesture(t)
    // Exact between-frame note onsets have their own IK solution.
    if(Math.abs(t*.06-i)>.0001){
      poseHand(rig,track,t,frame)
      readPose(rig,source,0)
    }else source.set(baked.subarray(center,center+size))
    filtered.fill(0)
    const weights=[1,6,15,20,15,6,1]
    for(let j=-3;j<=3;j++){
      const at=(Math.max(0,Math.min(i+j,frames))-bakedFrom)*size
      const weight=weights[j+3]/64
      for(let n=0;n<3;n++)filtered[n]+=weight*baked[at+n]
      filtered[7]=baked[at+7]
      for(let k=3;k<size;k=k===3?8:k+4){
        let dot=0
        for(let q=k;q<k+4;q++)dot+=baked[at+q]*baked[center+q]
        for(let q=k;q<k+4;q++)filtered[q]+=weight*baked[at+q]*(dot<0?-1:1)
      }
    }
    for(let k=3;k<size;k=k===3?8:k+4){
      const len=Math.hypot(filtered[k],filtered[k+1],filtered[k+2],filtered[k+3])
      for(let q=k;q<k+4;q++)filtered[q]/=len
    }
    writePose(rig,filtered,0,filtered,0,0)
    for(let f=1;f<=5;f++){
      if(frame.pressure[f]<=0)continue
      const tip=frame.tips[f]
      const joints=FINGER_BONES[f].map(name=>rig.bones.get(name).quaternion)
      const before=joints.map(q=>q.clone())
      solveFinger(rig,f,target.set(tip.x,tip.y,tip.z))
      joints.forEach((q,k)=>q.slerp(before[k],(1-frame.pressure[f])**2))
    }
    rig.root.updateMatrixWorld(true)
    readPose(rig,result,0)
    const own={}
    const keys={down:new Map(frame.down.map(d=>[d.pitch,d.depth])),own}
    for(let f=1;f<=5;f++)own[f]=track.byFinger[f].find(c=>c.start<=t&&t<=c.up)?.pitch
    // Limit smoothing near a strike, or where a lifted finger grazes a neighbouring key.
    for(const rawShare of [.28,.55,.8,1]){
      let clear=true
      for(let f=1;f<=5&&clear;f++){
        const tip=frame.tips[f]
        if(frame.pressure[f]>.9&&contactPoint(rig,f,tipPoint).distanceTo(target.set(tip.x,tip.y,tip.z))>.72)clear=false
        if(bodyClearance(rig,f,keys)>2.42)clear=false
      }
      if(clear)break
      writePose(rig,result,0,source,0,rawShare)
    }
    if(loop&&t>release){
      // Return over the black keys in a low arc, only after releasing every key.
      const u=MathUtils.smootherstep(t,release,end)
      readPose(rig,result,0)
      writePose(rig,result,0,opening,0,u)
      rig.root.matrix.elements[13]+=18*Math.sin(Math.PI*u)
    }
    // Smoothing rotations can overshoot the solver's angular envelope at full spread.
    for(let f=1;f<=5;f++){
      const {flex,spread,hinge:[pip,dip]}=anglesOf(rig,f)
      const l=FINGER_LIMITS[f],thumb=THUMB_LIMITS
      const a=clamp(flex,...(l?l.mcp:thumb.across).hard)
      const b=clamp(spread,...(l?l.spread:thumb.palmar).hard)
      if(a!==flex||b!==spread)setFinger(rig,f,{flex:a,spread:b,pip,dip})
    }
    return frame
  }
  if(loop){
    sample(0)
    readPose(rig,opening,0)
  }
  return sample
}

// Compress the finger pad against the closest key face after both hands have
// finished moving the keys. Use the same world vertices for depth, glass and tests.
function playingSurface(rig){
  const surface=rig.mesh.geometry.clone()
  // Narrow and taper the arm into a plume. Preserve all playing surfaces.
  const pos=surface.attributes.position
  for(let j=0;j<pos.count;j++){
    const z=pos.getZ(j)
    const taper=MathUtils.smoothstep(z,.02,.19)
    pos.setX(j,pos.getX(j)*(1-.28*taper))
    pos.setY(j,pos.getY(j)*(1-.17*taper))
  }
  surface.computeVertexNormals()
  rig.depthMesh.geometry=rig.mesh.geometry=surface
  const skin=new Skin(rig)
  surface.setAttribute('playingPosition',new BufferAttribute(skin.world,3))
  return skin
}

function fitSkin(skin,down){
  const w=skin.update()
  const pivot=KEYS.whiteLength+KEYS.pivot
  for(let i=0;i<w.length;i+=3){
    let x=w[i],y=w[i+1],z=w[i+2]
    if(y>=KEYS.blackHeight||z>0||z<-KEYS.whiteLength)continue
    // A raised key can overlap a white key in plan view.
    for(let pass=0;pass<2;pass++){
      let moved=false
      for(const pitch of keysAt(x)){
        const depth=down.get(pitch)??0
        const d=insideKey(pitch,depth,x,y,z)
        if(d<=0)continue
        const dx=x-keyCenter(pitch)
        const angle=depth*Math.atan2(KEYS.dip,pivot)
        const c=Math.cos(angle),s=Math.sin(angle)
        if(keyWidth(pitch)*.5-Math.abs(dx)<=d+.0001){
          x+=Math.sign(dx)*(d+.008)
        }else if((isBlack(pitch)?BLACK_FRONT:0)+pivot+y*s-(z+pivot)*c<=d+.0001){
          z+=(d+.008)*c
          y-=(d+.008)*s
        }else{
          y+=(d+.008)*c
          z+=(d+.008)*s
        }
        moved=true
      }
      if(!moved)break
    }
    w[i]=x
    w[i+1]=y
    w[i+2]=z
  }
}

export async function player(notes,model,kernel,loop=false,expressive=false,seconds=20,progress){
  await initKernel(kernel)
  const hands=await parseHands(model,{size:'custom',length:187,breadth:78})
  const profile=measureProfile(hands.right)
  const parts=Object.entries(hands).map(([side,rig])=>{
    const voice=notes.filter(n=>n.side===side)
    const {fingers}=fingerHand(side,voice)
    const track=planHand(side,[],voice,fingers,{tempo:1,profile,params:DEFAULT_PARAMS})
    if(track.contacts.length!==voice.length) throw Error(side+' 指法分配不完整')
    return {side,rig,track,sample:prepare(rig,track,voice,loop,expressive,seconds,i=>progress?.(side,i)),skin:playingSurface(rig)}
  })
  function move(t){
    if(loop&&t===seconds*1000)t=0
    const down=new Map()
    for (const {rig,sample} of parts){
      const frame=sample(t)
      rig.root.updateMatrixWorld(true)
      for (const {pitch,depth} of frame.down) down.set(pitch,depth)
    }
    for(const {rig,skin} of parts){
      fitSkin(skin,down)
      rig.mesh.geometry.attributes.playingPosition.needsUpdate=true
    }
    return down
  }
  function audit(){
    const rows=[]
    for(const {side,rig,track,sample} of parts){
      for(const c of track.contacts){
        const frame=sample(c.on)
        rig.root.updateMatrixWorld(true)
        const tip=contactPoint(rig,c.finger,new Vector3())
        const miss=tip.distanceTo(new Vector3(c.at.x,c.at.y-c.drop,c.at.z))
        rows.push({side,id:c.id,ms:c.on,pitch:c.pitch,finger:c.finger,errorMm:+miss.toFixed(3),
          onKey:Math.abs(tip.x-keyCenter(c.pitch))<keyWidth(c.pitch)/2 && frame.down.some(d=>d.pitch===c.pitch&&d.depth>.98)})
      }
    }
    return rows
  }
  const contacts=new Map(parts.flatMap(p=>p.track.contacts.map(c=>[c.id,c])))
  return {hands,parts,move,audit,contacts}
}

