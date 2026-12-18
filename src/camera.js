import {PerspectiveCamera,Vector3} from 'three'
import {keyCenter} from '../vendor/etude/keyboard'

export function cameraFor(notes){
  const cam=new PerspectiveCamera(35,16/9,5,3800)
  const xs=notes.map(n=>keyCenter(n.pitch))
  const mid=(Math.min(...xs)+Math.max(...xs))/2
  const base=613+(mid-613)*.62
  return t=>{
    const u=t/20, a=.39*Math.cos(u*5.5+.24)
    const elevation=.86+.37*Math.sin(5.9*u-.66)
    const dist=853+71*Math.cos(u*6.283)+46*Math.sin(13*u)
    // Shift the framing toward the wrists as the dolly nears the bass side.
    const depth=-100+67*Math.exp(-(((t-9)/3.5)**2))
    const center=new Vector3(base-26*Math.sin(u*6),35,depth)
    cam.position.copy(center).addScaledVector(new Vector3(Math.sin(a)*Math.cos(elevation),Math.sin(elevation),Math.cos(a)*Math.cos(elevation)),dist)
    cam.lookAt(center)
    cam.updateMatrixWorld()
    return cam
  }
}
