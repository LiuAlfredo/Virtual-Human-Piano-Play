import {player} from './player'
import {stage} from './scene'

const bytes=s=>Uint8Array.fromBase64(s)
window.setup=async ({song,notes,model,kernel,width,style,fonts})=>{
  for(const [name,data] of Object.entries(fonts)){
    const font=await new FontFace(name,bytes(data)).load()
    document.fonts.add(font)
  }
  const height=width*9/16
  const p=await player(notes,bytes(model).buffer,bytes(kernel))
  const audit=p.audit()
  const draw=stage(p,notes,width,height,style)
  const c=document.createElement('canvas')
  c.width=width
  c.height=height
  const g=c.getContext('2d',{alpha:false})
  const vignette=g.createRadialGradient(width/2,height*.55,height*.19,width/2,height*.5,width*.64)
  vignette.addColorStop(0,'#03061500')
  vignette.addColorStop(.6,'#03061538')
  vignette.addColorStop(1,'#02040bd9')
  window.frame=t=>{
    g.drawImage(draw(t),0,0,width,height)
    g.fillStyle=vignette
    g.fillRect(0,0,width,height)
    g.save()
    g.scale(width/1920,width/1920)
    const shade=g.createRadialGradient(170,110,95,170,110,470)
    shade.addColorStop(0,'#010716de')
    shade.addColorStop(.56,'#010716ad')
    shade.addColorStop(1,'#01071600')
    g.fillStyle=shade
    g.fillRect(0,0,720,610)
    g.shadowColor='#020612'
    g.shadowBlur=10
    const ink=g.createLinearGradient(0,55,0,145)
    ink.addColorStop(0,'#fff')
    ink.addColorStop(.65,style==='orbit'?'#eef6ff':'#fff7dd')
    ink.addColorStop(1,style==='orbit'?'#adceff':'#edc787')
    g.fillStyle=ink
    g.translate(76,129)
    g.rotate(-.045)
    g.letterSpacing='2px'
    g.font='80px Brush'
    const title=Array.from(song.zh).length>21?Array.from(song.zh).slice(0,20).join('')+'…':song.zh
    const titleWidth=Math.min(535,g.measureText(title).width)
    g.fillText(title,0,0,535)
    g.letterSpacing='0px'
    g.font='51px Script'
    g.fillStyle=style==='aurora'||style==='orbit'?'#99efff':'#ffcf84'
    const subtitleWidth=Math.min(461,g.measureText(song.en).width)
    g.fillText(song.en,Math.max(6,(titleWidth-subtitleWidth)*.5),62,461)
    if(subtitleWidth<titleWidth-86){
      const gap=(titleWidth-subtitleWidth)/2
      g.shadowColor=g.fillStyle
      g.shadowBlur=7
      for(const x of [gap-26,titleWidth-gap+26]){
        g.beginPath()
        g.moveTo(x-11,47)
        g.quadraticCurveTo(x,46,x,37)
        g.quadraticCurveTo(x,46,x+11,47)
        g.quadraticCurveTo(x,48,x,57)
        g.quadraticCurveTo(x,48,x-11,47)
        g.fill()
      }
    }
    g.restore()
    if(t>19.37){
      g.fillStyle='rgba(1,3,12,'+(.91*(1-Math.cos((t-19.37)/.63*Math.PI))*.5)+')'
      g.fillRect(0,0,width,height)
    }
    return c.toDataURL('image/jpeg',.96).split(',')[1]
  }
  return audit
}

window.sound=async({samples,notes})=>{
  const rate=48000,frames=rate*20
  const ctx=new OfflineAudioContext(2,frames,rate)
  const bank={}
  await Promise.all(Object.entries(samples).map(async ([k,v])=>{
    bank[k]=await ctx.decodeAudioData(bytes(v).buffer)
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
  wet.gain.value=.23
  reverb.connect(wet).connect(ctx.destination)
  for(const n of notes){
    const s=ctx.createBufferSource(),gain=ctx.createGain(),pan=ctx.createStereoPanner()
    const key=Math.round(n.pitch/3)*3
    s.buffer=bank[key]
    s.playbackRate.value=2**((n.pitch-key)/12)
    const at=n.onMs/1000,end=n.offMs/1000
    const level=n.velocity**1.7
    gain.gain.setValueAtTime(level,at)
    gain.gain.setTargetAtTime(.00001,end+.045,n.side==='left'?.32:.20)
    pan.pan.value=(n.pitch-60)/84
    s.connect(gain).connect(pan)
    pan.connect(ctx.destination)
    pan.connect(reverb)
    s.start(at)
    s.stop(end+2)
  }
  const mix=await ctx.startRendering()
  const channels=[mix.getChannelData(0),mix.getChannelData(1)]
  let peak=0
  for(const ch of channels)for(const f of ch)peak=Math.max(peak,Math.abs(f))
  if(!(peak>0))throw Error('无有效音频')
  const pcm=new Int16Array(frames*2)
  for(let i=0;i<frames;i++){
    const norm=29300/peak*Math.min(1,(frames-i)/(rate*.54))
    for(let k=0;k<2;k++)pcm[2*i+k]=Math.round(channels[k][i]*norm)
  }
  return new Uint8Array(pcm.buffer).toBase64()
}



