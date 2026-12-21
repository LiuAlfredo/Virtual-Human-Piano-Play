import midi from '@tonejs/midi'

export function midiBytes(id,withBass=false){
  const song=new midi.Midi()
  const track=song.addTrack()
  const add=(pitch,time,duration,velocity)=>track.addNote({midi:pitch,time,duration,velocity})
  if(id==='R1'){
    for(let i=0;i<39;i++)add(60+i%5,3.75+i*.5,.4,.65)
  }else if(id==='R2'){
    for(let i=0;i<72;i++)for(const pitch of [48,60,64,67])add(pitch,i/8,.1,.95)
    for(let i=0;i<42;i++)add(60+i%8,24+i*.5,.47,.55)
  }else if(id==='R3'){
    for(let i=0;i<38;i++)for(const pitch of [48,60,64,67])add(pitch,i*.5,.43,.78)
  }else if(id==='R4'){
    const melody=[60,62,64,65,67,65,64,62]
    for(let i=0;i<190;i++){
      add(melody[i%8],i*.1,.07,.78)
      if(withBass&&i%8===0)add(48,i*.1,.5,.78)
    }
  }else throw Error('Unknown fixture '+id)
  return song.toArray()
}

export function longMidi(seconds){
  const song=new midi.Midi()
  song.header.tempos=[{ticks:0,bpm:120},{ticks:38400,bpm:104},{ticks:115200,bpm:136}]
  song.header.update()
  const track=song.addTrack()
  const note=(midi,time,duration,velocity)=>track.addNote({midi,time,duration,velocity})
  for(let at=.25;at<seconds-5;at+=4){
    for(const pitch of [48,60,64,67])note(pitch,at,.34,.7)
    for(let i=0;i<8;i++)note([60,62,64,65,67,65,64,62][i],at+.5+i*.1,.075,.74)
    note(48,at+.51,.57,.63)
    for(const pitch of [48,60,64,67])note(pitch,at+1.7,.82,.77)
    track.addCC({number:64,time:at+1.69,value:1})
    track.addCC({number:64,time:at+3.1,value:0})
  }
  for(const pitch of [48,60,64,67])note(pitch,seconds-1,.2,.73)
  return song.toArray()
}
