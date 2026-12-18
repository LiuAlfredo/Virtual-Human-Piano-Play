import {PerspectiveCamera,Vector3,MathUtils} from 'three'
import {keyCenter} from '../vendor/etude/keyboard'

const {lerp,smootherstep}=MathUtils

// Tie the acceleration to the opening phrase, without retiming the music or the hands.
export function cameraFor(notes,contacts,aspect=16/9,loop=false){
  const portrait=aspect<1
  const cam=new PerspectiveCamera(portrait?46:35,aspect,5,4600)
  const opening=notes.filter(n=>n.onMs<1700)
  const accents=opening.filter(n=>n.onMs>=950)
  const strength=n=>opening.reduce((sum,k)=>sum+(Math.abs(k.onMs-n.onMs)<42?k.velocity:0),0)
  const hit=MathUtils.clamp((accents.sort((a,b)=>strength(b)-strength(a))[0]?.onMs??1400)/1000,1.22,1.58)
  const lead=opening.filter(n=>n.onMs<=hit*1000+50)
  const strokes=side=>new Set(lead.filter(n=>n.side===side).map(n=>n.onMs)).size
  const first=lead.filter(n=>n.onMs<=notes[0].onMs+40)
  const preferred=strokes('right')>=strokes('left')?'right':'left'
  const side=first.some(n=>n.side===preferred)?preferred:first[0].side
  const attack=first.filter(n=>n.side===side).sort((a,b)=>b.velocity-a.velocity)[0]
  const inward=contacts.get(attack.id).finger<=2
  const sign=side==='right'?1:-1
  cam.userData.lead=side
  const solo=opening.filter(n=>n.side===side).map(n=>contacts.get(n.id))
  const last=notes.findLast(n=>n.side===side)
  const chord=notes.filter(n=>n.side===side&&last.onMs-n.onMs<50)
  const closing=new Vector3()
  for(const n of chord)closing.add(contacts.get(n.id).at)
  closing.divideScalar(chord.length)
  const xs=notes.map(n=>keyCenter(n.pitch))
  const lo=Math.min(...xs),hi=Math.max(...xs)
  const base=(lo+hi)/2,span=hi-lo
  const center=new Vector3(),axis=new Vector3()
  return t=>{
    const rewind=loop?smootherstep(t,18.50,20):0
    const lift=smootherstep(t,hit-.86,hit+.08)*(1-rewind)
    const glide=smootherstep(t,0,hit)*(1-rewind)
    const wide=Math.exp(-(((t-hit-3.63)/1.86)**2))
    const orbit=(portrait?.56:.45)*Math.sin((t-hit)*.45-.6)
    // View thumb and index attacks from the inside to keep the palm out of the way.
    const yaw=sign*lerp(inward?-.78+.35*glide:1.09-.42*glide,orbit,lift)
    const elevation=lerp(inward?.74+.1*glide:.36+.31*glide,.84+.22*Math.cos(.5*t+1.1)+.43*wide,lift)
    const full=portrait?Math.max(1120,(span+195)*2.12)+72*Math.cos(t*.83)+135*wide:
      Math.max(822,span+374)+76*Math.cos(t*.83)+610*wide
    const distance=lerp((portrait?385:inward?275:225)+54*glide,full,lift)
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
    if(rewind)center.lerp(closing,1-smootherstep(t,19.5,20))
    center.y+=12
    center.x=lerp(center.x,portrait?base:lerp(base,613,wide),lift)
    center.y=lerp(center.y,24,lift)
    center.z=lerp(center.z,portrait?-10:-52,lift)
    axis.set(Math.sin(yaw)*Math.cos(elevation),Math.sin(elevation),Math.cos(yaw)*Math.cos(elevation))
    cam.position.copy(center).addScaledVector(axis,distance)
    cam.lookAt(center)
    cam.focus=distance
    cam.userData.lift=lift
    cam.updateProjectionMatrix()
    // Reserve the right edge for reactions and leave headroom for falling notes.
    cam.projectionMatrix.elements[8]=portrait?.07:0
    cam.projectionMatrix.elements[9]=lerp(portrait?.12:.05,portrait?.18:.195,lift)
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert()
    cam.updateMatrixWorld()
    return cam
  }
}
