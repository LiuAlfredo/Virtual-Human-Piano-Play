import {player} from './player'
import {stage} from './scene'
import {sound} from './audio'
import {themes} from './themes.mjs'

const bytes=s=>Uint8Array.fromBase64(s)
window.sound=sound

function lettering(g,width,height,style,options){
  const portrait=height>width
  const theme=themes.find(t=>t.id===options.theme)
  const accent=theme.right?'#'+theme.right.toString(16).padStart(6,'0'):style==='orbit'||style==='aurora'?'#9deeff':'#ffd996'
  const unit=portrait?width/1080:width/1920
  const text=(label,font,size,y,max)=>{
    const face='px '+font+', "Microsoft YaHei", sans-serif'
    g.font=size+face
    const fit=max/g.measureText(label).width
    if(fit<1)g.font=Math.max(size*.55,size*fit)+face
    if(g.measureText(label).width>max*1.28){
      const chars=Array.from(label)
      while(chars.length>1&&g.measureText(chars.join('')+'…').width>max*1.2)chars.pop()
      label=chars.join('').trimEnd()+'…'
    }
    g.fillText(label,0,y,max)
  }
  return (platform,cover,opacity)=>{
    if(opacity<=0)return
    const english=platform==='tiktok'
    const primary=(english?options.en:options.zh)||(english?options.zh:options.en)
    const secondary=english?options.zh:options.en
    const latin=s=>/^[\x20-\x7fÀ-ž’–—·]+$/.test(s)
    const type=s=>options.titleStyle==='clean'?'Microsoft YaHei':options.titleStyle==='brush'?'Brush':latin(s)?'Script':'Brush'
    const mainFont=type(primary),subFont=type(secondary)
    g.save()
    g.globalAlpha=opacity
    g.scale(unit,unit)
    const x=portrait?512:76,y=portrait?(cover?407:323):(cover?169:133)
    const shade=g.createRadialGradient(x,y,36,x,y,portrait?514:589)
    shade.addColorStop(0,'#010716cf')
    shade.addColorStop(.5,'#01071688')
    shade.addColorStop(1,'#01071600')
    g.fillStyle=shade
    g.fillRect(0,0,1200,1000)
    g.translate(x,y)
    g.textAlign=portrait?'center':'left'
    g.shadowColor='#01061a'
    g.shadowBlur=14*unit
    g.fillStyle='#f7fcff'
    const size=portrait?(cover?144:110):(cover?111:78)
    const max=portrait?814:646
    g.letterSpacing=(mainFont==='Brush'?'4':'0')+'px'
    text(primary,mainFont,size,0,max)
    g.letterSpacing='0px'
    if(secondary&&secondary!==primary){
      g.fillStyle=accent
      text(secondary,subFont,Math.round(size*(subFont==='Script'?.61:.49)),size*.78,max*.91)
    }
    if(cover){
      const y=-size*1.18,r=7
      g.fillStyle=accent
      for(const x of portrait?[-1,1]:[1])g.fillRect(x*20,y,x*(portrait?126:180),2)
      g.translate(0,y)
      g.rotate(Math.PI*.25)
      g.fillRect(-r,-r,r*2,r*2)
    }
    g.restore()
  }
}

window.setup=async ({notes,model,kernel,width,height,style,fonts,options})=>{
  const seconds=options.seconds??20
  for(const [name,data] of Object.entries(fonts)){
    const font=await new FontFace(name,bytes(data)).load()
    document.fonts.add(font)
  }
  const p=await player(notes,bytes(model).buffer,bytes(kernel),options.loop,options.motion==='expressive',seconds,
    (hand,index)=>console.log('PROGRESS 骨骼 '+hand+' '+index))
  const audit=p.audit()
  const draw=stage(p,notes,width,height,style,options)
  const measurements=window.prismMetrics={draw:0,canvas:0,jpeg:0}
  const c=document.createElement('canvas')
  c.width=width
  c.height=height
  const g=c.getContext('2d',{alpha:false})
  const title=lettering(g,width,height,style,options)
  const vignette=g.createRadialGradient(width/2,height*.55,Math.min(width,height)*.21,width/2,height*.5,Math.max(width,height)*.64)
  vignette.addColorStop(0,'#03061500')
  vignette.addColorStop(.6,'#03061530')
  vignette.addColorStop(1,'#02040bc0')
  window.frames=async(t,platforms,cover=false,binary=false)=>{
    const started=performance.now()
    const base=draw(t)
    measurements.draw+=performance.now()-started
    const opacity=cover?1:options.titleStyle==='off'?0:Math.min(1,(t-(options.titleStart??0))/.23,((options.titleEnd??2.85)-t)/.68)
    const compose=async platform=>{
      const at=performance.now()
      g.drawImage(base,0,0,width,height)
      g.fillStyle=vignette
      g.fillRect(0,0,width,height)
      title(platform,cover,opacity)
      if(!options.loop&&!cover&&t>seconds-.63){
        g.fillStyle='rgba(1,3,12,'+(.91*(1-Math.cos((t-(seconds-.63))/.63*Math.PI))*.5)+')'
        g.fillRect(0,0,width,height)
      }
      const jpegAt=performance.now()
      measurements.canvas+=jpegAt-at
      const result=binary?await new Promise(resolve=>c.toBlob(resolve,'image/jpeg',.96)):c.toDataURL('image/jpeg',.96).split(',')[1]
      measurements.jpeg+=performance.now()-jpegAt
      if(binary){
        if(!result)throw Error('JPEG 编码失败')
        const response=await fetch(location.pathname,{method:'POST',body:result})
        if(!response.ok)throw Error('JPEG 二进制传输失败')
      }
      return result
    }
    // One WebGL draw per timestamp. After the titles, both encoders get the same JPEG.
    const images=[]
    for(const platform of opacity>0?platforms:[platforms[0]]){
      const result=await compose(platform)
      if(!binary)images.push(result)
    }
    return images
  }
  return audit
}
