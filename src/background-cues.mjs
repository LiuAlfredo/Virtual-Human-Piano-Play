import {strikeAge} from './accents.mjs'

// Short local envelopes augment the phrase energy without changing any note.
export function backgroundCues(notes,loop,seconds){
  const ordered=[...notes].sort((a,b)=>a.onMs-b.onMs)
  function collect(t,features){
    const window=1.7
    let first=0,end=ordered.length
    while(first<end){
      const mid=(first+end)>>>1
      if(ordered[mid].onMs<(t-window)*1000)first=mid+1
      else end=mid
    }
    let lastOn=-Infinity
    for(let i=first;i<ordered.length&&ordered[i].onMs<=t*1000;i++){
      const n=ordered[i]
      const age=t-n.onMs/1000
      const tail=(1-age/window)**2
      const fade=Math.min(age*26,1)*tail
      if(n.pitch<=55){
        features.low+=n.velocity*fade*Math.exp(-3*age)
        if(age<1.2&&n.velocity>.38&&(!features.lowStrike||age<features.lowStrike.age)){
          features.lowStrike={age,pitch:n.pitch,strength:n.velocity*tail}
        }
      }
      if(n.pitch>=75)features.high+=n.velocity*fade*Math.exp(-5*age)
      if(n.onMs-lastOn>50){
        features.run+=fade*Math.exp(-1.5*age)
        lastOn=n.onMs
      }
    }
  }
  return (t,{pulse,swell,ring})=>{
    const features={pulse:Math.min(pulse,1),swell,ring,low:0,high:0,run:0,chord:0,lowStrike:null}
    const time=loop?strikeAge(t,0,true,seconds):t
    collect(time,features)
    if(loop&&time<1.7)collect(time+seconds,features)
    features.low=1-Math.exp(-features.low)
    features.high=1-Math.exp(-features.high)
    features.run=1-Math.exp(-features.run*.32)
    if(ring&&ring.count>=2)features.chord=ring.strength*Math.min(ring.age*20,1)*Math.exp(-ring.age*4)
    return features
  }
}
