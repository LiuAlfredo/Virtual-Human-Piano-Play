import midi from '@tonejs/midi'

// Prefer a busy, sustained passage starting on a beat, with a bias toward later choruses.
function excerpt(notes,header){
  const end=notes.reduce((v,n)=>Math.max(v,n.time+n.duration),0)
  if(notes.length<10||end-notes[0].time<12)throw Error('有效旋律不足 12 秒')
  let start=notes[0].time,best=-1
  for(let i=0;i<notes.length;i++){
    const t=notes[i].time
    if(t+18>end)break
    if(i&&(notes[i].time===notes[i-1].time||notes[i].ticks%(header.ppq*2)!==0&&t-notes[i-1].time<.36))continue
    const bins=Array(19).fill(0)
    for(let j=i;j<notes.length&&notes[j].time<t+19;j++)
      bins[Math.floor(notes[j].time-t)]+=notes[j].velocity
    const value=bins.reduce((sum,n)=>sum+Math.sqrt(Math.min(n,6)),0)*(1+.08*t/end)
    if(value>best){best=value;start=t}
  }
  return notes.filter(n=>n.time>=start&&n.time<start+19)
    .map(n=>({midi:n.midi,time:n.time-start,duration:n.duration,velocity:n.velocity}))
}

// Reduce ensemble scores to the outer voices. Fold extreme registers by octaves
// and allow each hand time to release before moving to a new position.
export function arrange(bytes){
  const song=new midi.Midi(bytes)
  const all=song.tracks.filter(t=>!t.instrument.percussion).flatMap(t=>t.notes)
    .filter(n=>n.midi>=21&&n.midi<=108&&n.duration>.025&&n.velocity>0&&Number.isFinite(n.time+n.duration))
    .sort((a,b)=>a.time-b.time||a.midi-b.midi)
  if(all.length>60000)throw Error('曲谱过密')
  const clip=excerpt(all,song.header)
  const groups=[]
  for(const n of clip){
    if(!groups.length||n.time-groups.at(-1).time>.045)groups.push({time:n.time,keys:new Map()})
    const keys=groups.at(-1).keys
    if(!keys.has(n.midi)||keys.get(n.midi).velocity<n.velocity)keys.set(n.midi,n)
  }
  const mono=groups.filter(g=>g.keys.size>=2).length<3
  const out=[],last={}
  function play(side,n,ms,pitch=n.midi,vel=1){
    const l=side==='left'
    const prev=last[side]
    while(pitch<(l?38:60))pitch+=12
    while(pitch>(l?55:84))pitch-=12
    if(prev){
      const dt=ms-prev.onMs
      if(dt<112)return
      if(dt<245&&Math.abs(prev.pitch-pitch)>10){
        const near=pitch+12*Math.sign(prev.pitch-pitch)
        if(near>=(l?38:60)&&near<=(l?55:84))pitch=near
      }
      prev.offMs=Math.min(prev.offMs,ms-30)
    }
    const row={id:String(out.length),side,pitch,onMs:ms,offMs:Math.min(19460,ms+Math.max(105,Math.min(1350,Math.round(n.duration*960)))),
      velocity:(.31+.59*n.velocity)*(l?.79:1)*vel,grace:false}
    out.push(row)
    last[side]=row
  }
  const scale=Math.max(1,18/Math.max(12,groups.at(-1).time))
  for(const {time,keys} of groups){
    const ms=280+Math.round(time*1000*scale)
    const chord=[...keys.values()].sort((a,b)=>a.midi-b.midi)
    const low=chord[0],high=chord.at(-1)
    if(mono){
      play('right',high,ms)
      if(!last.left||ms-last.left.onMs>630)play('left',low,ms,low.midi-12,.79)
    }else{
      if(chord.length>1||low.midi<60)play('left',low,ms)
      if(chord.length>1||high.midi>=60)play('right',high,ms)
    }
  }
  if(!last.left||!last.right||out.length<10||out.at(-1).onMs<14500)throw Error('没有找到足够长的双手片段')
  return out
}
