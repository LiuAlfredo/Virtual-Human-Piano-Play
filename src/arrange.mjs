import midi from '@tonejs/midi'

function readMidi(bytes){
  const song=new midi.Midi(bytes)
  const notes=song.tracks.filter(t=>!t.instrument.percussion).flatMap(t=>t.notes)
    .map(({midi,time,duration,velocity,ticks})=>({midi,time,duration,velocity,ticks}))
    .filter(n=>n.midi>=21&&n.midi<=108&&n.duration>.025&&n.velocity>0&&Number.isFinite(n.time+n.duration))
    .sort((a,b)=>a.time-b.time||a.midi-b.midi)
  if(notes.length>60000)throw Error('曲谱过密')
  const duration=notes.reduce((v,n)=>Math.max(v,n.time+n.duration),0)
  if(notes.length<10||duration-notes[0].time<12)throw Error('有效旋律不足 12 秒')
  return {notes,duration,maxStart:Math.max(0,duration-19),ppq:song.header.ppq}
}

// Prefer a busy, sustained passage starting on a beat, with a bias toward later choruses.
function recommend({notes,duration,maxStart,ppq}){
  let start=Math.min(notes[0].time,maxStart),best=-1
  for(let i=0;i<notes.length;i++){
    const t=notes[i].time
    if(t>maxStart)break
    if(i&&(notes[i].time===notes[i-1].time||notes[i].ticks%(ppq*2)!==0&&t-notes[i-1].time<.36))continue
    const bins=Array(19).fill(0)
    for(let j=i;j<notes.length&&notes[j].time<t+19;j++)
      bins[Math.floor(notes[j].time-t)]+=notes[j].velocity
    const value=bins.reduce((sum,n)=>sum+Math.sqrt(Math.min(n,6)),0)*(1+.08*t/duration)
    if(value>best){best=value;start=t}
  }
  return start
}

export function inspectMidi(bytes){
  const data=readMidi(bytes)
  return {duration:data.duration,maxStart:data.maxStart,autoStart:recommend(data)}
}

// Reduce ensemble scores to the outer voices. Fold extreme registers by octaves
// and allow each hand time to release before moving to a new position.
export function arrange(bytes,start=null){
  const data=readMidi(bytes)
  if(start===null)start=recommend(data)
  if(!Number.isFinite(start)||start<0||start>data.maxStart)throw Error('起点超出可选范围')
  const clip=data.notes.filter(n=>n.time>=start&&n.time<start+19)
  if(clip.length<10)throw Error('所选片段音符不足，请调整起点')
  const groups=[]
  for(const n of clip){
    const time=n.time-clip[0].time
    if(!groups.length||time-groups.at(-1).time>.045)groups.push({time,keys:new Map()})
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
