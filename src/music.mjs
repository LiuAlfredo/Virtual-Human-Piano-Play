// Original short arrangements, in MIDI pitches. One shared clock for IK, key travel, audio and light.
import {readFileSync} from 'node:fs'
import midi from '@tonejs/midi'
import {assignFingers} from '../vendor/vrm/engine.js'
export const library = [
  {id:'canon', zh:'D大调卡农', en:'Canon in D', author:'帕赫贝尔', part:'主题 · 十六分音符变奏'},
  {id:'elise', zh:'致爱丽丝', en:'For Elise', author:'贝多芬', part:'回旋主题 · 再现'},
  {id:'joy', zh:'欢乐颂', en:'Ode to Joy', author:'贝多芬', part:'合唱主题 · 终止式'},
  {id:'bach', zh:'自心深处', en:'From the Depths of My Heart', author:'巴赫', part:'BWV 269 · 末段合唱'}
]

export function score(id) {
  const notes = []
  function add(side, pitch, time, duration, velocity, printed) {
    // Small shared tempo changes preserve chord alignment and give cadences room.
    const rubato=t=>Math.round(t+23*Math.sin(t/720)+10*Math.sin(t/349)+65*Math.tanh((t-18100)/380))
    const onMs = rubato(time)
    notes.push({side, pitch, onMs, offMs:rubato(time+duration), grace:false, velocity, printed})
  }
  if (id === 'canon') {
    const roots = [50,45,47,42,43,50,43,45]
    const melody = [78,76,74,73,71,69,71,73]
    const run = [
      [78,76,78,81,76,74,76,73], [74,76,78,81,83,79,81,78],
      [74,76,78,79,81,83,81,79], [81,78,79,81,79,78,76,74]
    ].flat()
    for (let i=0;i<16;i++) {
      const t=320+i*1130, bass=roots[i%8]

      ;[bass,bass+7,bass+12,bass+7].forEach((p,j)=>
        add('left',p,t+j*282.5,243,[.62,.43,.51,.4][j]+i*.006,[5,2,1,2][j]))
      if (i<8) {
        const top=melody[i]
        add('right',top,t+6,1000,.66+i*.022)
        // A second voice moves in thirds under the theme.
        add('right',[74,73,71,69,67,66,67,69][i],t+6,960,.48+i*.015)
      } else {
        for(let j=0;j<4;j++) add('right',run[(i-8)*4+j],t+5+j*282.5,236,
          .76+.085*Math.cos(j*Math.PI/2)+.08*Math.sin((i-8)*.43))
      }
    }
    for (const p of [50,54,57]) add('left',p,18400,1090,.67)
    for (const p of [69,74]) add('right',p,18405,1080,p===74?.94:.65)
  } else if (id === 'elise') {
    // The anacrusis and two statements of the refrain, grouped in sixteenths.
    const right = [
      [76,75,76,75,76,71,74,72],[69,0,0,60,64,69],[71,0,0,64,68,71],
      [72,0,0,64,76,75],[76,75,76,71,74,72],[69,0,0,60,64,69],
      [71,0,0,64,72,71],[69,0,0,64]
    ].flat()
    const fingers = '545452431001245001245001545452431001245001543001'
    for(let i=0;i<2;i++){
      const t=300+i*48*199
      right.forEach((p,j)=>{
        if(!p || (i===1 && j===47)) return
        const held=right[j+1]===0
        add('right',p,t+j*199,held?(j===44&&i===1?980:535):173,
          .68+.075*i+.06*Math.cos(.73*j)+(held?.07:0),Number(fingers[j])||undefined)
      })
      for(const pos of [8,14,20,32,38,44]){
        const pitches=pos===14||pos===38?[40,47,52]:[45,52,57]
        if(i===1 && pos===44) {
          add('left',45,t+pos*199,940,.53,5)
          add('left',52,t+pos*199,940,.44,2)
        } else pitches.forEach((p,n)=>add('left',p,t+(pos+n)*199,183,[.55,.39,.46][n]+i*.04))
      }
    }
  } else if(id==='joy'){
    const tune=[64,64,65,67,67,65,64,62,60,60,62,64,64,62,62,
                64,64,65,67,67,65,64,62,60,60,62,64,62,60,60]
    const beat=578
    let b=0
    tune.forEach((p,i)=>{
      const len=[1.5,.5,2][i%15-12]??1
      const time=300+b*beat
      add('right',p+12,time,len*beat*.88,.72+.09*Math.sin(i*.53)+.004*i,i>=15?undefined:[1,0,2,0,3,4,0,5][p-60])
      if(i>=15) add('right',[64,0,65,0,67,69,0,71][p-60],time,len*beat*.82,.49)
      b+=len
    })
    const chords=[[48,52,55],[43,47,50],[48,52,55],[43,47,50],[45,48,52],[48,52,55],[43,47,50],[43,47,50],
                  [48,52,55],[43,47,50],[48,52,55],[43,47,50],[45,48,52],[48,52,55],[43,47,50],[48,52,55]]
    chords.forEach(([lo,mid,hi],i)=>{
      const t=300+i*2*beat
      if(i===15) for(const p of [lo,mid,hi]) add('left',p,t,1060,.54)
      else [lo,hi,mid,hi].forEach((p,j)=>add('left',p,t+j*beat/2,242,[.61,.4,.51,.43][j]+i*.006))
    })
  } else if(id==='bach'){
    const m=new midi.Midi(readFileSync('library/bach.mid'))
    const start=m.duration-19.17
    const phrase=m.tracks.flatMap(t=>t.notes).filter(n=>n.time>=start)
      .map(n=>({pitch:n.midi,start:n.time-start,end:n.time+n.duration-start,velocity:n.velocity}))
      .sort((a,b)=>a.start-b.start||a.pitch-b.pitch)
    for(const n of assignFingers(phrase,{beam:48})){
      add(n.hand==='L'?'left':'right',n.pitch,250+1000*n.start,
        1000*((n.fingerEnd??n.end)-n.start)-48,.48+.24*n.velocity+.11*Math.sin(n.start*.5)+(n.pitch>65?.1:0),
        n.pitch===69 && n.start>12 && n.start<13 ? 3 : n.pitch===47 && n.start>5 && n.start<6 ? 2 : undefined)
    }
  } else throw Error('曲目不存在')
  return notes.sort((a,b)=>a.onMs-b.onMs||a.pitch-b.pitch).map((n,i)=>({...n,id:String(i)}))
}





