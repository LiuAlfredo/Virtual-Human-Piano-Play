export async function sound({samples,notes,loop=false}){
  const rate=48000,frames=rate*20
  // Render the release and room response beyond the cut. Adding those samples
  // to the next downbeat gives the same result as playing the score in a loop.
  const ctx=new OfflineAudioContext(2,frames+(loop?4*rate:0),rate)
  const bank={}
  await Promise.all(Object.entries(samples).map(async ([k,v])=>{
    bank[k]=await ctx.decodeAudioData(Uint8Array.fromBase64(v).buffer)
  }))
  const reverb=ctx.createConvolver()
  const impulse=ctx.createBuffer(2,rate*2,rate)
  let seed=42
  for(let c=0;c<2;c++){
    const ch=impulse.getChannelData(c)
    for(let i=900;i<ch.length;i++){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0
      ch[i]=(seed/2147483648-1)*Math.exp(-i/(rate*.38))
    }
  }
  reverb.buffer=impulse
  const wet=ctx.createGain()
  wet.gain.value=.24
  reverb.connect(wet).connect(ctx.destination)
  for(const n of notes){
    const s=ctx.createBufferSource(),gain=ctx.createGain(),pan=ctx.createStereoPanner()
    const key=Math.round(n.pitch/3)*3
    s.buffer=bank[key]
    s.playbackRate.value=2**((n.pitch-key)/12)
    // Soften the hammer harmonics for quieter notes from the same recording.
    const tone=ctx.createBiquadFilter()
    tone.type='highshelf'
    tone.frequency.value=1800
    tone.gain.value=12*(n.velocity-.85)
    const at=n.onMs/1000,end=n.offMs/1000
    // Clear the pedal at a repeated key or bass change to keep runs articulate.
    const change=notes.find(m=>m.onMs>n.onMs+45&&(m.pitch===n.pitch||m.side==='left'))
    const final=loop&&n.onMs>=notes.at(-1).onMs-30
    const pedal=final?Math.max(.16,Math.min(.9,19.55-end)):.16
    const release=Math.max(end,Math.min(end+pedal,(change?.onMs??20000)/1000))
    const level=n.velocity**1.6,decay=(n.side==='left'?.26:.16)+.08*n.velocity
    gain.gain.setValueAtTime(level,at)
    gain.gain.setTargetAtTime(0,release,decay)
    gain.gain.setValueAtTime(level*Math.exp((release-end-1.95)/decay),end+1.95)
    gain.gain.linearRampToValueAtTime(0,end+2)
    pan.pan.value=(n.pitch-60)/84
    s.connect(tone).connect(gain).connect(pan)
    pan.connect(ctx.destination)
    pan.connect(reverb)
    s.start(at)
    s.stop(end+2)
  }
  const mix=await ctx.startRendering()
  const channels=[mix.getChannelData(0),mix.getChannelData(1)]
  let peak=0
  for(const ch of channels){
    for(let i=frames;i<ch.length;i++)ch[i-frames]+=ch[i]
    for(let i=0;i<frames;i++)peak=Math.max(peak,Math.abs(ch[i]))
  }
  if(!(peak>0))throw Error('无有效音频')
  const pcm=new Int16Array(frames*2)
  for(let i=0;i<frames;i++){
    const norm=29300/peak*(loop?1:Math.min(1,(frames-i)/(rate*.54)))
    for(let k=0;k<2;k++)pcm[2*i+k]=Math.round(channels[k][i]*norm)
  }
  return new Uint8Array(pcm.buffer).toBase64()
}
