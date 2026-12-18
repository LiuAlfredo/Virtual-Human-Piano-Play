import {Vector3} from 'three'
import {parseHands,FINGER_BONES} from '../vendor/etude/rig'
import {initKernel} from '../vendor/etude/kernel'
import {fingerHand} from '../vendor/etude/fingering'
import {measureProfile} from '../vendor/etude/profile'
import {planHand, sampleHand, DEFAULT_PARAMS} from '../vendor/etude/motion'
import {poseHand} from '../vendor/etude/pose'
import {contactPoint,solveFinger} from '../vendor/etude/ik'
import {readPose,writePose,poseSize} from '../vendor/etude/bake'
import {bodyClearance} from '../vendor/etude/clearance'
import {keyCenter,keyWidth} from '../vendor/etude/keyboard'

// Average quaternions on a common hemisphere. Fit pressed fingers back onto their
// exact key positions after filtering, so the moving joints never lead the audio.
function prepare(rig,track){
  const size=poseSize(rig), baked=new Float32Array(size*1201)
  const warm={last:null}
  for(let i=0;i<=1200;i++){
    const t=i/60*1000
    poseHand(rig,track,t,sampleHand(track,t),undefined,false,warm)
    readPose(rig,baked,size*i)
  }
  const filtered=new Float32Array(size)
  const target=new Vector3(),tipPoint=new Vector3()
  const source=new Float32Array(size),result=new Float32Array(size)
  return t=>{
    const i=Math.round(t*.06)
    const frame=sampleHand(track,t)
    // Exact between-frame note onsets have their own IK solution.
    if(Math.abs(t*.06-i)>.0001){
      poseHand(rig,track,t,frame)
      readPose(rig,source,0)
    }else source.set(baked.subarray(i*size,(i+1)*size))
    filtered.fill(0)
    const weights=[1,6,15,20,15,6,1]
    for(let j=-3;j<=3;j++){
      const at=Math.max(0,Math.min(i+j,1200))*size
      const weight=weights[j+3]/64
      for(let n=0;n<3;n++)filtered[n]+=weight*baked[at+n]
      filtered[7]=baked[at+7]
      for(let k=3;k<size;k=k===3?8:k+4){
        let dot=0
        for(let q=k;q<k+4;q++)dot+=baked[at+q]*baked[i*size+q]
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
    return frame
  }
}

export async function player(notes,model,kernel){
  await initKernel(kernel)
  const hands=await parseHands(model,{size:'custom',length:187,breadth:78})
  const profile=measureProfile(hands.right)
  const parts=Object.entries(hands).map(([side,rig])=>{
    const voice=notes.filter(n=>n.side===side)
    const {fingers}=fingerHand(side,voice)
    const track=planHand(side,[],voice,fingers,{tempo:1,profile,params:DEFAULT_PARAMS})
    if(track.contacts.length!==voice.length) throw Error(side+' 指法分配不完整')
    return {side,rig,track,sample:prepare(rig,track)}
  })
  function move(t){
    const down=new Map()
    for (const {rig,sample} of parts){
      const frame=sample(t)
      rig.root.updateMatrixWorld(true)
      for (const {pitch,depth} of frame.down) down.set(pitch,depth)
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
  return {hands,parts,move,audit}
}

