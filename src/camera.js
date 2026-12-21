import {PerspectiveCamera,Vector3,MathUtils} from 'three'
import {keyCenter} from '../vendor/etude/keyboard'
import {accents as musicalAccents} from './accents.mjs'

const {lerp,smootherstep}=MathUtils

// Tie the acceleration to the opening phrase, without retiming the music or the hands.
export function cameraFor(notes,contacts,aspect=16/9,loop=false,mode='classic',seconds=20,scenery){
  const portrait=aspect<1
  const cam=new PerspectiveCamera(portrait?46:35,aspect,5,scenery?6500:4600)
  const opening=notes.filter(n=>n.onMs<1700)
  const accents=opening.filter(n=>n.onMs>=950)
  const strength=n=>opening.reduce((sum,k)=>sum+(Math.abs(k.onMs-n.onMs)<42?k.velocity:0),0)
  const hit=MathUtils.clamp((accents.sort((a,b)=>strength(b)-strength(a))[0]?.onMs??1400)/1000,1.22,1.58)
  const lead=opening.filter(n=>n.onMs<=hit*1000+50)
  const strokes=side=>new Set(lead.filter(n=>n.side===side).map(n=>n.onMs)).size
  const first=notes.filter(n=>n.onMs<=notes[0].onMs+40)
  const preferred=strokes('right')>=strokes('left')?'right':'left'
  const side=first.some(n=>n.side===preferred)?preferred:first[0].side
  const attack=first.filter(n=>n.side===side).sort((a,b)=>b.velocity-a.velocity)[0]
  const inward=contacts.get(attack.id).finger<=2
  const sign=side==='right'?1:-1
  cam.userData.lead=side
  const solo=(opening.length?opening:first).filter(n=>n.side===side).map(n=>contacts.get(n.id))
  const last=notes.findLast(n=>n.side===side)
  const chord=notes.filter(n=>n.side===side&&last.onMs-n.onMs<50)
  const closing=new Vector3()
  for(const n of chord)closing.add(contacts.get(n.id).at)
  closing.divideScalar(chord.length)
  const xs=notes.map(n=>keyCenter(n.pitch))
  const lo=Math.min(...xs),hi=Math.max(...xs)
  const base=(lo+hi)/2,span=hi-lo
  // Imported scores can use the edges of the keyboard or span unexpected wrist positions.
  const framingRoom=notes.some(n=>n.sourceTime!==undefined)?42:0
  const center=new Vector3(),axis=new Vector3(),focal=new Vector3()
  const classicTarget=new Vector3(),classicPosition=new Vector3()
  const fullDistance=portrait?Math.max(1260,(span+240)*2.52):Math.max(1030,span+550)
  const music=mode==='smart'||mode==='rhythm'?musicalAccents(notes,loop,seconds):null
  const cues=[3.5,7.5,12.5,16.5].map(f=>f/20*seconds).map(t=>{
    let best=t,weight=0
    for(let delta=-1;delta<=1;delta+=.25){
      const strength=music?.at(t+delta).pulse??0
      if(strength>weight){best=t+delta;weight=strength}
    }
    return best
  })
  return t=>{
    const rewind=loop?smootherstep(t,seconds-1.5,seconds):0
    const lift=smootherstep(t,hit-.86,hit+.08)*(1-rewind)
    const glide=smootherstep(t,0,hit)*(1-rewind)
    const wide=Math.exp(-(((t-hit-3.63)/1.86)**2))
    const orbit=(portrait?.56:.45)*Math.sin((t-hit)*.45-.6)
    // View thumb and index attacks from the inside to keep the palm out of the way.
    let yaw=sign*lerp(inward?-.78+.35*glide:1.09-.42*glide,orbit,lift)
    let elevation=lerp(inward?.74+.1*glide:.36+.31*glide,.84+.22*Math.cos(.5*t+1.1)+.43*wide,lift)
    const establishing=scenery&&mode!=='macro'?Math.max(1-smootherstep(t,.14,.94),rewind):0
    const hall=scenery==='classic'
    const reveal=hall?Math.max(establishing,lift):establishing*.82
    const scenicTime=t*(1-rewind)
    elevation=lerp(elevation,hall?.29+.065*Math.cos(.6*scenicTime)+.052*wide:.43,reveal)
    yaw=lerp(yaw,sign*((portrait?.56:.45)*.7*Math.sin((scenicTime-hit)*.45-.6)+.18),reveal)
    const full=portrait?Math.max(1120,(span+195)*2.12)+72*Math.cos(t*.83)+135*wide:
      Math.max(822,span+374)+76*Math.cos(t*.83)+610*wide
    let distance=lerp((portrait?(scenery==='classic'?464:385):inward?275:225)+54*glide,full+framingRoom,lift)
    if(reveal>0)distance=lerp(distance,lerp(Math.max(full,portrait?1140:960),fullDistance,establishing),reveal)
    // Smooth across neighbouring strikes and hold the last focal point through the pull-back.
    center.set(0,0,0)
    let sum=0
    const focus=rewind?0:Math.min(t,hit)*smootherstep(t,0,.18)
    for(const c of solo){
      const w=Math.exp(-(((focus-c.on/1000)/.205)**2))
      center.addScaledVector(c.at,w)
      sum+=w
    }
    center.divideScalar(sum)
    if(rewind)center.lerp(closing,1-smootherstep(t,seconds-.5,seconds))
    center.y+=12
    center.x=lerp(center.x,portrait?base:lerp(base,613,wide),lift)
    center.y=lerp(center.y,24,lift)
    center.z=lerp(center.z,portrait?-10:-52,lift)
    if(reveal){
      center.x=lerp(center.x,base-.035*span,reveal)
      center.y=lerp(center.y,hall?46:52,reveal)
      center.z=lerp(center.z,hall?-240:-185,reveal)
    }
    axis.set(Math.sin(yaw)*Math.cos(elevation),Math.sin(elevation),Math.cos(yaw)*Math.cos(elevation))
    cam.position.copy(center).addScaledVector(axis,distance)
    let softness=lift
    const blend=mode==='top'?1:mode==='classic'?0:smootherstep(t,.74,2.05)*(1-rewind)
    if(blend>0){
      classicTarget.copy(center)
      classicPosition.copy(cam.position)
      let focus=base,weight=0,target=0
      if(['hands','macro','smart'].includes(mode))for(const n of notes){
        const age=t-n.onMs/1000
        if(age<-.6)break
        if(age>1.15)continue
        const w=Math.exp(-age*age*7)*n.velocity
        target+=keyCenter(n.pitch)*w
        weight+=w
      }
      if(weight)focus=lerp(base,target/weight,mode==='macro'?.8:.45)
      const phase=t/seconds*Math.PI*2
      const accent=music?.at(t).swell??0
      let angle=.52*Math.sin(phase-.42),height=.74,d=fullDistance
      if(mode==='macro'){angle*=.48;height=.43;d*=.71}
      if(mode==='rise'){height=.65+.71*smootherstep(t,2,seconds*.74);d*=1+.22*smootherstep(t,1.4,seconds*.75)}
      if(mode==='hands'){angle*=.33;height=1.04;d*=1.05}
      if(mode==='rhythm'){angle*=.7;height=.75+.14*accent;d*=1.12-.19*accent}
      if(mode==='smart'){
        const toWide=smootherstep(t,cues[0],cues[1])-smootherstep(t,cues[2],cues[3])
        height=.65+.48*toWide;d*=1+.19*toWide-.12*accent;angle*=1-.48*toWide
        if(scenery==='lake'){
          height=.54-.32*toWide
          d*=1.21
          angle*=.43
        }else if(scenery==='garden'){
          height=.70-.25*toWide
          d*=1.06
        }
      }
      if(mode==='top'){height=Math.PI/2-.00001;angle=0;d*=1.12}
      center.set(focus,mode==='top'?0:scenery==='lake'&&mode==='smart'?69:28,scenery==='lake'&&mode==='smart'?-136:-45).lerp(classicTarget,1-blend)
      axis.set(Math.sin(angle)*Math.cos(height),Math.sin(height),Math.cos(angle)*Math.cos(height))
      cam.position.copy(center).addScaledVector(axis,d).lerp(classicPosition,1-blend)
      softness=lerp(lift,mode==='macro'?.67:1,blend)
    }
    cam.lookAt(center)
    cam.focus=cam.position.distanceTo(center)
    if(reveal&&mode!=='top'){
      axis.copy(center).sub(cam.position).normalize()
      focal.set(center.x,0,-82).sub(cam.position)
      cam.focus=lerp(cam.focus,focal.dot(axis),reveal)
      softness=Math.max(softness,.55*reveal)
    }
    cam.userData.lift=softness
    cam.updateProjectionMatrix()
    // Reserve the right edge for reactions and leave headroom for falling notes.
    cam.projectionMatrix.elements[8]=portrait?.07:0
    cam.projectionMatrix.elements[9]=lerp(portrait?.12:.05,portrait?.18:.195,mode==='top'?1:lift)
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert()
    cam.updateMatrixWorld()
    return cam
  }
}
