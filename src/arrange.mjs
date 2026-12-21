import midi from '@tonejs/midi'
import {assignFingers} from '../vendor/vrm/engine.js'

export const midiLimit=2*1024*1024
const windowSeconds=19
const noteOrder=(a,b)=>a.time-b.time||a.midi-b.midi||a.track-b.track

export function readMidi(bytes){
  if(!bytes?.length||bytes.length>midiLimit)throw Error('MIDI 应小于 2 MiB 且不能为空')
  const view=Buffer.from(bytes)
  if(view.length<14||view.toString('ascii',0,4)!=='MThd'||view.readUInt32BE(4)!==6||view.readUInt16BE(8)>1||
    view.readUInt16BE(12)===0||view.readUInt16BE(12)>=0x8000)throw Error('MIDI 文件头无效或时间格式不支持')
  const trackCount=view.readUInt16BE(10)
  let end=14
  if(!trackCount||(view.readUInt16BE(8)===0&&trackCount!==1))throw Error('MIDI 音轨数量无效')
  for(let i=0;i<trackCount;i++){
    if(end+8>view.length||view.toString('ascii',end,end+4)!=='MTrk')throw Error('MIDI 音轨损坏')
    end+=8+view.readUInt32BE(end+4)
  }
  if(end!==view.length)throw Error('MIDI 音轨长度不符')
  let song
  try{
    song=new midi.Midi(view)
    // Before the first explicit tempo event, Standard MIDI uses 120 BPM.
    if(song.header.tempos[0]?.ticks>0){
      song.header.tempos.unshift({ticks:0,bpm:120})
      song.header.update()
    }
  }catch{throw Error('MIDI 文件损坏，无法解析')}
  const tracks=[],notes=[],pedal=[]
  for(const [index,t] of song.tracks.entries()){
    if(t.instrument.percussion)continue
    const before=notes.length
    for(const n of t.notes){
      const {midi:pitch,time,duration,velocity,ticks}=n
      if(pitch<21||pitch>108||duration<=.025||velocity<=0||!Number.isFinite(time+duration))continue
      notes.push({midi:pitch,time,duration,velocity,ticks,track:index,channel:t.channel,program:t.instrument.number})
      if(notes.length>60000)throw Error('曲谱超过 60000 个有效音符')
    }
    if(notes.length===before)continue
    tracks.push({index,name:t.name.replace(/[\u0000-\u001f]/g,' ').slice(0,128),instrument:t.instrument.name,channel:t.channel,notes:notes.length-before})
    for(const c of t.controlChanges[64]??[])if(Number.isFinite(c.time))pedal.push({track:index,time:c.time,value:c.value})
  }
  notes.sort(noteOrder)
  if(!notes.length)throw Error('有效旋律不足 12 秒，MIDI 中没有可演奏音符')
  return {notes,tracks,header:song.header,pedal}
}

function bound(data,selected,length=20){
  if(selected!==undefined&&(!Array.isArray(selected)||!selected.length||
    selected.some(index=>!data.tracks.some(t=>t.index===index))))throw Error('请选择有效的非鼓音轨')
  const notes=selected?.length?data.notes.filter(n=>selected.includes(n.track)):data.notes
  const firstNote=notes[0]?.time??0
  const lastNote=notes.at(-1)?.time??0
  const duration=notes.reduce((v,n)=>Math.max(v,n.time+n.duration),0)
  if(duration>86400)throw Error('MIDI 有效时长超过 24 小时')
  const seconds=length==='full'?Math.max(3,Math.ceil(duration-firstNote)+1):length
  if(seconds>600)throw Error('整曲超过当前 10 分钟渲染上限，请选 60 秒或更短片段')
  const span=length==='full'?duration+.001:seconds-1
  return {...data,notes,firstNote,lastNote,duration,seconds,whole:length==='full',window:span,maxStart:Math.max(0,duration-span)}
}

function indexAt(notes,start){
  let low=0,high=notes.length
  while(low<high){
    const mid=(low+high)>>>1
    if(notes[mid].time<start)low=mid+1
    else high=mid
  }
  return low
}

function clipAt(data,start){
  if(!Number.isFinite(start)||start<0||start>data.maxStart)throw Error('起点超出可选范围')
  const first=indexAt(data.notes,start),last=indexAt(data.notes,start+(data.window??windowSeconds))
  if(last-first<(data.whole?1:10))throw Error('所选片段音符不足，请调整起点')
  if(!data.whole&&last-first>Math.max(1200,data.seconds*60))throw Error('所选片段过密，请选择音轨或其他起点')
  const notes=data.notes.slice(first,last)
  if(!data.whole&&notes.at(-1).time-notes[0].time<Math.min(11.5,data.seconds*.58))throw Error('所选片段有效演奏不足，请移动起点')
  let soundingUntil=notes[0].time
  for(const n of notes){
    if(!data.whole&&n.time-soundingUntil>3.2)throw Error('所选片段含超过 3.2 秒的休止，请移动起点')
    soundingUntil=Math.max(soundingUntil,n.time+n.duration)
  }
  return notes
}

function ranked(data){
  const {notes,maxStart,header}=data
  if(!notes.length)return []
  if(data.whole)return [{start:0,end:data.duration,melody:1,climax:1,loop:1}]
  const starts=new Set([Math.min(notes[0].time,maxStart),maxStart])
  const restStarts=[]
  const spacing=Math.max(.5,maxStart/128)
  let bucket=-1,restUntil=0
  for(const n of notes){
    if(n.time>maxStart)break
    if(n.time-restUntil>.32)restStarts.push({start:n.time,rest:n.time-restUntil})
    restUntil=Math.max(restUntil,n.time+n.duration)
    const key=Math.floor(n.time/spacing)
    if(key!==bucket){
      starts.add(n.time)
      bucket=key
    }
  }
  restStarts.sort((a,b)=>b.rest-a.rest).slice(0,32).forEach(n=>starts.add(n.start))
  const rows=[]
  for(const start of starts){
    let clip
    try{clip=clipAt(data,start)}catch{continue}
    const span=clip.at(-1).time-clip[0].time
    const bins=new Float64Array(data.window??windowSeconds)
    const melody=[]
    for(const n of clip){
      bins[Math.floor(n.time-start)]+=n.velocity
      if(melody.at(-1)?.ticks===n.ticks)melody[melody.length-1]=n
      else melody.push(n)
    }
    const motions=new Map()
    let repeated=0
    for(let i=3;i<melody.length;i++){
      const key=[0,1,2].map(j=>melody[i-j].midi-melody[i-j-1].midi).join(',')
      const seen=motions.get(key)??0
      if(seen)repeated++
      motions.set(key,seen+1)
    }
    const energy=bins.reduce((sum,n)=>sum+Math.sqrt(Math.min(n,8)),0)/bins.length
    const melodyRepeat=repeated/Math.max(1,melody.length-3)
    const continuity=bins.filter(n=>n>0).length/bins.length
    const atBeat=1-Math.min(1,Math.abs(header.secondsToTicks(start)/header.ppq-Math.round(header.secondsToTicks(start)/header.ppq))*2)
    const ends=Math.abs(melody[0].midi-melody.at(-1).midi)
    const endGap=start+bins.length-melody.at(-1).time
    const base=span/bins.length+continuity*.65+atBeat*.05
    rows.push({start,end:Math.min(data.duration,start+bins.length),
      melody:base+melodyRepeat*.24+energy*.07,
      peak:base+energy*.22+(clip.length-melody.length)/clip.length*.32,
      loop:base+atBeat*.15+Math.max(0,1-ends/12)*.3-Math.abs(endGap-.42)*.08})
  }
  return rows
}

function grid(data){
  const {header,duration}=data
  const signatures=header.timeSignatures.filter(t=>t.timeSignature[0]>0&&t.timeSignature[1]>0)
  const spans=signatures[0]?.ticks===0?signatures:[{ticks:0,timeSignature:[4,4]},...signatures]
  const beats=[],bars=[],end=header.secondsToTicks(duration)
  for(let i=0;i<spans.length;i++){
    const {ticks,timeSignature:[count,unit]}=spans[i]
    const next=spans[i+1]?.ticks??Infinity
    const step=header.ppq*4/unit
    for(let j=0,t=ticks;t<next&&t<=end&&beats.length<4096;j++,t=ticks+j*step){
      const at=header.ticksToSeconds(t)
      beats.push(at)
      if(j%count===0)bars.push(at)
    }
  }
  return {beats,bars,
    tempo:header.tempos.map(t=>({time:t.time,bpm:t.bpm})).slice(0,4096),
    timeSignatures:signatures.slice(0,4096).map(t=>({time:header.ticksToSeconds(t.ticks),numerator:t.timeSignature[0],denominator:t.timeSignature[1]}))}
}

export const candidateTypes=[
  ['melody','主旋律','连续起音与重复乐句'],
  ['peak','高潮','力度、和弦密度和持续性'],
  ['loop','适合循环','节拍与首尾旋律音距']
]
export function suggestions(data){
  const rows=ranked(data)
  return candidateTypes.map(([kind,label,reason])=>[...rows].sort((a,b)=>b[kind]-a[kind]||a.start-b.start).slice(0,32)
    .map(({start,end})=>({kind,label,reason,start,end})))
}

export function midiInfo(data){
  const {duration,maxStart,tracks,firstNote,lastNote}=data
  const overview=Array.from({length:100},()=>({count:0,velocity:0}))
  for(const n of data.notes){
    const bin=overview[Math.min(99,Math.floor(n.time/duration*100))]
    bin.velocity+=n.velocity
    bin.count++
  }
  for(const bin of overview)if(bin.count)bin.velocity/=bin.count
  return {duration,maxStart,tracks,firstNote,lastNote,seconds:data.seconds,overview,...grid(data)}
}

export function selectMidi(data,tracks,length){
  return bound(data,tracks,length)
}

function checkSpan(data){
  if(!data.whole&&(data.notes.length<10||data.duration-data.firstNote<Math.min(12,data.seconds*.6)))throw Error('有效旋律不足 12 秒')
}

function addBass(phrase){
  const min=Math.min(...phrase.map(n=>n.pitch))
  let next=0
  for(const n of [...phrase]){
    if(n.start<next)continue
    let pitch=n.pitch-12
    while(pitch>min-9)pitch-=12
    while(pitch<21)pitch+=12
    if(pitch>=min-3)continue
    phrase.push({pitch,start:n.start,end:n.start+.38,velocity:n.velocity*.56,added:true,hand:'L'})
    next=n.start+.7
  }
}

export function arrangeMidi(data,start,{mode='natural',variant=0,excluded=[]}={}){
  checkSpan(data)
  const clip=clipAt(data,start)
  const firstNote=clip[0].time,scale=data.whole?1:Math.max(1,(data.seconds-2)/(clip.at(-1).time-firstNote))
  const clock=time=>.28+(time-firstNote)*scale
  const byTick=new Map(),report={source:clip.length,retained:0,added:0,duplicates:0,simplified:0,reasons:{}}
  const pedal=new Map()
  for(const event of data.pedal){
    if(!pedal.has(event.track))pedal.set(event.track,[])
    pedal.get(event.track).push(event)
  }
  for(const n of clip){
    if(!byTick.has(n.ticks))byTick.set(n.ticks,new Map())
    const chord=byTick.get(n.ticks)
    if(chord.has(n.midi))report.duplicates++
    if(!chord.has(n.midi)||chord.get(n.midi).velocity<n.velocity)chord.set(n.midi,n)
  }
  const piano=clip.every(n=>n.program<8)
  const phrase=[]
  for(const group of byTick.values()){
    const chord=[...group.values()].sort((a,b)=>a.midi-b.midi)
    const low=chord[0],high=chord.at(-1)
    const middle=chord.slice(1,-1).sort((a,b)=>b.velocity-a.velocity||a.midi-b.midi)
    const extra=piano?8:2
    const kept=low===high?chord:[low,...middle.slice(0,extra),high]
    report.simplified+=chord.length-kept.length
    if(report.simplified)report.reasons[piano?'同时落键超出十指':'合奏谱优先保留主旋律与低音']=report.simplified
    for(const n of kept){
      if(excluded.some(e=>e.pitch===n.midi&&e.tick===n.ticks)){
        report.simplified++
        report.reasons['局部内声部超出实际触键范围']=(report.reasons['局部内声部超出实际触键范围']??0)+1
      }else{
        const lifted=n.time+n.duration,events=pedal.get(n.track)
        const held=events?.findLast(e=>e.time<=lifted)?.value>=.5
        const damper=held?(events.find(e=>e.time>lifted&&e.value<.5)?.time??data.duration):lifted
        phrase.push({pitch:n.midi,start:clock(n.time),end:clock(lifted),velocity:n.velocity,sourceTime:n.time,sourceTick:n.ticks,
          sourceTrack:n.track,explicitPedal:!!events,pedalEndMs:events?Math.round(clock(damper)*1000):undefined})
      }
    }
  }
  phrase.sort((a,b)=>a.start-b.start||a.pitch-b.pitch)
  const mono=[...byTick.values()].filter(g=>g.size>1).length<3
  let assigned
  if(mono){
    assigned=phrase.map(n=>({...n,hand:'R'}))
    if(mode!=='original')addBass(assigned)
  }else{
    // Keep the VRM hand assignments, then let Étude choose fingers against the actual rig.
    assigned=assignFingers(phrase,{beam:32,chordWindow:.002,...(variant===1?{homeBias:.39,handSwitch:2.4}:{})})
  }
  if(mode==='flourish'&&variant<3){
    let next=0
    const bass=assigned.filter(n=>n.hand==='L')
    for(const n of bass){
      if(n.start<next||n.pitch<33||n.velocity<.64)continue
      const at=n.start+.125
      if(assigned.some(k=>k.hand==='L'&&k!==n&&k.start<at+.14&&k.end>at-.04))continue
      assigned.push({pitch:n.pitch-12,start:at,end:at+.105,velocity:n.velocity*.49,added:true,hand:'L'})
      next=at+1.55
    }
  }
  assigned.sort((a,b)=>a.start-b.start||a.pitch-b.pitch)
  const notes=[],last=new Map()
  for(const n of assigned){
    const onMs=Math.round(n.start*1000)
    const release=variant>=2?Math.min(n.fingerEnd??n.end,n.start+.13):n.fingerEnd??n.end
    const offMs=Math.max(onMs+8,Math.min(data.seconds*1000-540,Math.round(release*1000)))
    const prev=last.get(n.pitch)
    if(prev&&onMs-prev.onMs<3){
      report.duplicates++
      continue
    }
    if(prev)prev.offMs=Math.min(prev.offMs,Math.round(prev.onMs+.66*(onMs-prev.onMs)))
    const note={id:String(notes.length),side:n.hand==='L'?'left':'right',pitch:n.pitch,onMs,offMs,
      velocity:n.velocity,grace:false,sourceTime:n.sourceTime,sourceTick:n.sourceTick,sourceTrack:n.sourceTrack,added:!!n.added,
      ...(n.explicitPedal?{explicitPedal:true,pedalEndMs:n.pedalEndMs}:{})}
    last.set(n.pitch,note)
    notes.push(note)
    if(n.added)report.added++
    else report.retained++
  }
  return {notes,start,firstNote,sourceEnd:Math.min(data.duration,start+data.window),seconds:data.seconds,scale,report}
}

export function inspectMidi(bytes,tracks){
  const data=bound(readMidi(bytes),tracks)
  checkSpan(data)
  const candidates=suggestions(data).map(list=>list[0]).filter(Boolean)
  return {...midiInfo(data),autoStart:candidates[0]?.start??null,candidates}
}

export function arrange(bytes,start=null){
  const data=bound(readMidi(bytes))
  checkSpan(data)
  if(start===null){
    start=suggestions(data)[0][0]?.start
    if(start===undefined)throw Error('没有找到足够长的双手片段')
  }
  return arrangeMidi(data,start).notes
}
