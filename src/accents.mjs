// Keep the next pass of the waterfall in view while the current phrase resolves.
export function beamTime(t,n,loop,seconds=20){
  return loop&&t>n.offMs/1000+.65?t-seconds:t
}

export function strikeAge(t,onMs,loop,seconds){
  const age=t-onMs/1000
  return loop?age-seconds*Math.floor(age/seconds):age
}

// Group near-simultaneous attacks, including chords played slightly rolled.
// The loudest groups carry a travelling wave. A wider envelope drives the sky.
export function accents(notes,loop,seconds=20){
  const chords=[],byNote=new Map()
  for(const n of [...notes].sort((a,b)=>a.onMs-b.onMs)){
    if(!chords.length||n.onMs-chords.at(-1).on>45)
      chords.push({on:n.onMs,power:0,pitch:0,count:0})
    const c=chords.at(-1)
    c.power+=n.velocity**2
    c.pitch+=n.pitch
    c.count++
    byNote.set(n.id,c)
  }
  const peak=Math.max(...chords.map(c=>c.power),.01)
  for(const c of chords){
    c.pitch=Math.round(c.pitch/c.count)
    c.strength=(c.power/peak)**1.3
  }
  return {byNote,at(t){
    let pulse=0,swell=0,ring=null
    for(const c of chords){
      let age=t-c.on/1000
      if(loop)age-=seconds*Math.round(age/seconds)
      if(Math.abs(age)>3)continue
      swell=Math.max(swell,c.strength*Math.exp(-age*age/1.4))
      if(age<0)continue
      pulse+=c.power*Math.exp(-age/.145)
      if(age<.95&&c.strength>.48&&(!ring||age<ring.age))ring={age,...c}
    }
    return {pulse:Math.min(pulse,1.45),swell,ring}
  }}
}
