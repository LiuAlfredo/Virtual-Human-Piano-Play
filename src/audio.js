export async function sound({samples,notes,loop=false,tone:voice='hall',seconds=20},writeChunk){
  const tones={hall:[.24,.38,0,1800,1],upright:[.14,.25,-4,2300,.88],felt:[.18,.29,-15,1170,.91],
    crystal:[.21,.32,5.5,3500,.71],cinematic:[.39,.56,1.8,2000,1.3],vintage:[.1,.25,-9,1500,.73]}
  const [room,roomSize,brightness,cutoff,sustain]=tones[voice]??tones.hall
  const rate=48000,frames=rate*seconds
  const decoder=new OfflineAudioContext(2,128,rate)
  const bank={}
  await Promise.all(Object.entries(samples).map(async ([key,value])=>{
    bank[key]=await decoder.decodeAudioData(Uint8Array.fromBase64(value).buffer)
  }))
  const impulse=decoder.createBuffer(2,rate*2,rate)
  let seed=42
  for(let c=0;c<2;c++){
    const ch=impulse.getChannelData(c)
    for(let i=900;i<ch.length;i++){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0
      ch[i]=(seed/2147483648-1)*Math.exp(-i/(rate*roomSize))
    }
  }

  const pitchStarts=new Map(),bass=[]
  for(const n of notes){
    if(!pitchStarts.has(n.pitch))pitchStarts.set(n.pitch,[])
    pitchStarts.get(n.pitch).push(n.onMs)
    if(n.side==='left')bass.push(n.onMs)
  }
  function later(times,t){
    let start=0,end=times.length
    while(start<end){const m=(start+end)>>>1;if(times[m]<=t)start=m+1;else end=m}
    return times[start]??seconds*1000
  }
  const voices=notes.map(n=>{
    const key=Math.round(n.pitch/3)*3
    const at=n.onMs/1000,end=n.offMs/1000
    // Clear the pedal at a repeated key or bass change to keep runs articulate.
    const attacks=pitchStarts.get(n.pitch)
    const change=Math.min(later(attacks,n.onMs+45),later(bass,n.onMs+45))
    const final=loop&&n.onMs>=notes.at(-1).onMs-30
    const pedal=final?Math.max(.16,Math.min(.9,seconds-.45-end)):.16
    const retrigger=n.explicitPedal?later(attacks,n.onMs):change
    const release=Math.max(end,Math.min(n.explicitPedal?(n.pedalEndMs??n.offMs)/1000:end+pedal,retrigger/1000))
    const tail=Math.max(end+2,release+1.2)
    const speed=2**((n.pitch-key)/12)
    return {n,key,at,release,tail,speed,audibleUntil:Math.min(tail,at+bank[key].duration/speed)+2}
  })

  async function renderWindow(from,to){
    const start=from/rate,end=to/rate
    const active=voices.filter(v=>v.at<end&&v.audibleUntil>start)
    // Start each contributing voice at its original attack, with the full room response.
    // Align the pre-roll to Web Audio's render quantum so a cut cannot restart a sample.
    const offset=Math.floor(Math.min(start,active[0]?.at??start)*rate/128)*128
    const origin=offset/rate
    const ctx=new OfflineAudioContext(2,to-offset,rate)
    const reverb=ctx.createConvolver(),wet=ctx.createGain()
    reverb.buffer=impulse
    wet.gain.value=room
    reverb.connect(wet).connect(ctx.destination)
    for(const {n,key,at,release,tail,speed} of active){
      const source=ctx.createBufferSource(),gain=ctx.createGain(),pan=ctx.createStereoPanner()
      source.buffer=bank[key]
      source.playbackRate.value=speed
      const tone=ctx.createBiquadFilter()
      tone.type='highshelf'
      tone.frequency.value=cutoff
      tone.gain.value=brightness+12*(n.velocity-.85)
      const level=n.velocity**1.6,decay=((n.side==='left'?.26:.16)+.08*n.velocity)*sustain
      gain.gain.setValueAtTime(level,at-origin)
      gain.gain.setTargetAtTime(0,release-origin,decay)
      gain.gain.setValueAtTime(level*Math.exp((release-tail+.05)/decay),tail-.05-origin)
      gain.gain.linearRampToValueAtTime(0,tail-origin)
      pan.pan.value=(n.pitch-60)/84
      source.connect(tone).connect(gain).connect(pan)
      pan.connect(ctx.destination)
      pan.connect(reverb)
      source.start(at-origin)
      source.stop(tail-origin)
    }
    const mix=await ctx.startRendering()
    return [0,1].map(c=>mix.getChannelData(c).subarray(from-offset))
  }
  function peakOf(channels,peak=0){
    for(const ch of channels)for(const value of ch)peak=Math.max(peak,Math.abs(value))
    return peak
  }
  function pcmOf(channels,peak,from){
    const pcm=new Int16Array(channels[0].length*2)
    for(let i=0;i<channels[0].length;i++){
      const norm=29300/peak*(loop?1:Math.min(1,(frames-from-i)/(rate*.54)))
      for(let k=0;k<2;k++)pcm[2*i+k]=Math.max(-32768,Math.min(32767,Math.round(channels[k][i]*norm)))
    }
    return new Uint8Array(pcm.buffer).toBase64()
  }
  if(seconds<=60){
    const channels=await renderWindow(0,frames+(loop?4*rate:0))
    if(loop)for(const ch of channels)for(let i=frames;i<ch.length;i++)ch[i%frames]+=ch[i]
    const main=channels.map(ch=>ch.subarray(0,frames))
    const peak=peakOf(main)
    if(!(peak>0))throw Error('无有效音频')
    return pcmOf(main,peak,0)
  }
  const chunk=12*rate
  const wrap=loop?await renderWindow(frames,frames+4*rate):null
  async function slice(from){
    const channels=await renderWindow(from,Math.min(from+chunk,frames))
    if(from===0&&wrap)channels.forEach((ch,c)=>{for(let i=0;i<wrap[c].length;i++)ch[i]+=wrap[c][i]})
    return channels
  }
  // Normalize one whole performance with two bounded passes, including the loop tail.
  let peak=0
  for(let from=0;from<frames;from+=chunk){
    peak=peakOf(await slice(from),peak)
    if(writeChunk)console.log('PROGRESS 音频测峰 '+from)
  }
  if(!(peak>0))throw Error('无有效音频')
  const pcm=[]
  for(let from=0;from<frames;from+=chunk){
    const encoded=pcmOf(await slice(from),peak,from)
    if(writeChunk)await writeChunk(encoded)
    else pcm.push(encoded)
  }
  return writeChunk?null:pcm
}
