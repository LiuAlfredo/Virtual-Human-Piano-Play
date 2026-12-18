import {lens} from './lens'
import * as T from 'three'
import {orbit} from './orbit'
import {themes} from './themes.mjs'
import {accents,beamTime} from './accents.mjs'
import {ambience} from './ambience'
import {cameraFor} from './camera'
import {buildCase} from './cases'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js'
import {keyCenter, keyWidth, isBlack} from '../vendor/etude/keyboard'
import {starlight} from './starlight'
import {contactPoint} from '../vendor/etude/ik'

// One reflected ray per fragment. The MIDI plane and articulated finger capsules
// stay in world space, so even off-screen notes and fingertips can be reflected.
const reflections=`
  uniform vec4 beams[24];
  uniform vec3 reflectionLeft,reflectionRight;
  uniform vec3 crest;
  uniform vec3 knuckles[10];
  uniform vec3 fingertips[10];
  varying vec3 keyPos;
  vec3 lacquer(vec3 dir,bool keys){
    vec3 glow=vec3(0.);
    vec3 ice=reflectionLeft,treble=reflectionRight;
    float radius=length(keyPos.xz-vec2(crest.x,-65.));
    float wave=abs(radius-crest.y*760.);
    glow+=mix(ice,treble,smoothstep(-150.,150.,keyPos.x-crest.x))*crest.z*
      (1.48*exp(-wave*.24)+.42*exp(-wave*.045)+.54*exp(-abs(wave-15.)*.38));
    float denom=dir.y*.46178+dir.z*.88699;
    float t=-dot(keyPos-vec3(0.,14.,-150.),vec3(0.,.46178,.88699))/denom;
    if(t>0. && t<2800.){
      vec3 p=keyPos+t*dir;
      float y=(p.y-14.)/.88699;
      for(int i=0;i<24;i++){
        vec4 b=beams[i];
        if(b.w==0.)break;
        vec2 dist=vec2(abs(p.x-b.x),max(0.,max(b.y-y,y-b.z)));
        float blur=6.+t*.026;
        float d=dot(dist,dist)/(blur*blur);
        glow+=(b.w>0.?ice:treble)*abs(b.w)*(exp(-d)+.18*exp(-.12*d));
      }
    }
    if(keys){
      for(int i=0;i<10;i++){
        vec3 a=fingertips[i]+vec3(0.,6.,0.);
        vec3 ba=knuckles[i]-a,oa=keyPos-a;
        float h=dot(ba,dir);
        float u=clamp((dot(oa,ba)-dot(oa,dir)*h)/max(.001,dot(ba,ba)-h*h),0.,1.);
        vec3 delta=oa-ba*u;
        float travel=-dot(dir,delta);
        if(travel<0.)continue;
        float radius=7.+1.8*u;
        float d=length(delta+dir*travel);
        float feather=1.1+.075*travel;
        float hit=1.-smoothstep(radius-feather,radius+feather,d);
        glow+=(i<5?ice:treble)*hit*(.27+.74*exp(-abs(d-radius)*.4))*exp(-.009*travel);
      }
    }else{
      float band=abs(dir.x+.28*dir.z+.57);
      glow+=mix(ice,treble,smoothstep(300.,880.,keyPos.x))*(.15*exp(-band*10.)+.4*exp(-band*120.));
    }
    return glow;
  }
`
const keyLight=`
        vec3 q=abs(localKey);
        bool raised=keyThickness<7.;
        float endKey=raised?47.5:75.;
        float height=raised?10.35:11.;
        float edge=min(abs(q.x-keyThickness),abs(q.z-endKey));
        float f=smoothstep(0.,1.,keyPos.x/1226.);
        vec3 color=mix(reflectionLeft,reflectionRight,smoothstep(.23,.77,f));
        float fade=.28+.72*smoothstep(-115.,0.,keyPos.z);
        float lit=(1.-smoothstep(.18,1.,edge))*smoothstep(height-2.,height,localKey.y);
        float front=(1.-smoothstep(.0,1.6,abs(localKey.y+4.)))*step(endKey-.7,localKey.z);
        float corner=pow(max(0.,1.-abs(dot(normal,normalize(vViewPosition)))),4.);
        outgoingLight+=color*(lit*.25*fade+corner*.13+front*.76);
        if(!raised){
          float sheen=.5+.5*sin(11.*f+keyPos.z*.010+vViewPosition.x*.003);
          outgoingLight+=vec3(.022,.041,.078)*fade+color*pow(fade,5.)*.051;
          outgoingLight+=vec3(.036,.052,.091)*sheen*sheen*fade;
          float marker=1.-smoothstep(.35,.8,abs(q.x+abs(localKey.z-64.)-2.9));
          outgoingLight+=marker*color*.275;
        }else outgoingLight+=color*lit*.14;
        for(int k=0;k<6;k++){
          vec4 pulse=strikes[k];
          float distanceToPulse=length(keyPos.xz-pulse.xy);
          float reach=distanceToPulse-160.*pulse.z;
          float wave=exp(-abs(reach)*.24)+.23*exp(-abs(reach+12.)*.3);
          outgoingLight+=wave*max(0.,1.-pulse.z*1.82)*mix(reflectionLeft,reflectionRight,pulse.w);
        }
      `
const clamp=x=>Math.max(0,Math.min(x,1))
const rand=i=>{const r=Math.sin(3.2+i*37.456)*8271.6;return r-Math.floor(r)}

function instrument(scene,player,model,hues,beams,loop){
  const hands=player.hands
  const space=model==='orbit'
  const strikes=Array.from({length:6},()=>new T.Vector4(0,0,1,0))
  const contacts=player.parts.flatMap(p=>p.track.contacts.map(c=>({...c,right:p.side==='right'?1:0}))).sort((a,b)=>b.on-a.on)
  const keys=[]
  const knuckles=Array.from({length:10},()=>new T.Vector3())
  const tips=Array.from({length:10},()=>new T.Vector3())
  const crest=new T.Vector3()
  function reflect(shader){
    shader.uniforms.beams={value:beams}
    shader.uniforms.crest={value:crest}
    shader.uniforms.reflectionLeft={value:hues.id?new T.Color(hues.left):new T.Color(.005,.64,1)}
    shader.uniforms.reflectionRight={value:space&&!hues.id?new T.Color(.39,.048,1):new T.Color(hues.right)}
    shader.uniforms.knuckles={value:knuckles}
    shader.uniforms.fingertips={value:tips}
    shader.vertexShader='varying vec3 keyPos;\n'+shader.vertexShader.replace('#include <project_vertex>',
      '#include <project_vertex>\nkeyPos=(modelMatrix*vec4(transformed,1.)).xyz;')
    shader.fragmentShader=reflections+shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec3 ray=reflect(normalize(keyPos-cameraPosition),inverseTransformDirection(normal,viewMatrix));
      ${this===palette.shell?'outgoingLight*=vec3(.045,.069,.135);':''}
      outgoingLight+=lacquer(ray,${this===palette.shell?'false':'true'})*${this===palette.shell?'.39':'.37'};
      #include <opaque_fragment>`)
  }
  function contactShadows(shader){
    reflect.call(this,shader)
    shader.uniforms.strikes={value:strikes}
    shader.uniforms.keyThickness={value:this.userData.half}
    shader.vertexShader='varying vec3 localKey;\n'+shader.vertexShader.replace('#include <project_vertex>',
      '#include <project_vertex>\nlocalKey=position;')
    shader.fragmentShader='uniform vec4 strikes[6];uniform float keyThickness;varying vec3 localKey;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
      float occlusion=0.;
      for(int i=0;i<10;i++){
        vec3 tip=fingertips[i];
        vec3 shaft=knuckles[i]-tip;
        float along=clamp(dot(keyPos.xz-tip.xz,shaft.xz)/max(1.,dot(shaft.xz,shaft.xz)),0.,1.);
        vec3 diff=tip+along*shaft-keyPos;
        float gap=max(0.,diff.y);
        float penumbra=10.+gap*.38;
        float shadow=exp(-dot(diff.xz,diff.xz)/(penumbra*penumbra)-gap*.045);
        occlusion+=smoothstep(-12.,-2.,diff.y)*shadow+.75*exp(-dot(tip-keyPos,tip-keyPos)*.014);
      }
      ${space?keyLight:''}
      outgoingLight*=exp(-1.16*occlusion);
      #include <opaque_fragment>`)
  }
  const palette=buildCase(scene,model,hues)
  if(space)palette.shell.onBeforeCompile=reflect
  const white=new RoundedBoxGeometry(keyWidth(60),22,150,3,1)
  const black=new RoundedBoxGeometry(keyWidth(61),20.7,95,4,1.25)
  for(let p=21;p<=108;p++){
    const b=isBlack(p)
    const mat=new T.MeshStandardMaterial({color:b?palette.black:palette.white,roughness:b?.21:.29,metalness:b?.28:model==="aurora"?.27:.04})
    mat.userData.half=keyWidth(p)*.5
    mat.onBeforeCompile=contactShadows
    const key=new T.Mesh(b?black:white,mat)
    key.castShadow=b
    key.receiveShadow=true
    key.position.set(0,b?2.35:-11,b?297.5:325)
    const pivot=new T.Group()
    pivot.position.set(keyCenter(p),0,-400)
    pivot.add(key)
    scene.add(pivot)
    keys.push({p,pivot,mat})
  }
  return (down,tones,t,ring)=>{
    if(ring)crest.set(keyCenter(ring.pitch),ring.age,ring.strength**2*(1-ring.age/.95))
    else crest.z=0
    if(space){
      let i=0
      for(const c of contacts){
        const dt=(t-c.on/1000+(loop?20:0))%20
        if(dt<0)continue
        if(i===6)break
        if(dt>.55)continue
        strikes[i++].set(c.at.x,c.at.z,dt,c.right)
      }
      for(;i<6;i++)strikes[i].z=1
    }
    for(let j=0;j<10;j++){
      const hand=j<5?hands.left:hands.right
      contactPoint(hand,1+j%5,tips[j])
      hand.bones.get(['thumb_mcp','index_midd','midd_midd','ring_midd','pinky_midd'][j%5]).getWorldPosition(knuckles[j])
    }
    for(const {p,pivot,mat} of keys){
      const d=down.get(p)??0
      pivot.rotation.x=d*Math.atan2(10,400)
      mat.emissive.set(hues[tones.get(p)]??0)
      mat.emissiveIntensity=d*(space?.51:isBlack(p)?.85:.48)
    }
  }
}

function halo(){
  const c=document.createElement('canvas')
  c.width=c.height=128
  const ctx=c.getContext('2d')
  const g=ctx.createRadialGradient(64,64,0,64,64,64)
  for(const [x,a] of [[0,1],[.07,.95],[.2,.42],[.5,.12],[1,0]])g.addColorStop(x,'rgba(255,255,255,'+a+')')
  ctx.fillStyle=g
  ctx.fillRect(0,0,128,128)
  return new T.CanvasTexture(c)
}

function waterfall(scene,notes,space,hues,contacts,beams,loop,byNote){
  const texture=halo(),white=new T.Color(2.5,2.7,3.)
  function glow(color){
    const s=new T.Sprite(new T.SpriteMaterial({map:texture,color,blending:T.AdditiveBlending,depthWrite:false,transparent:true}))
    scene.add(s)
    return s
  }
  // The luminous head tracks the onset. Its wake extends behind the held note.
  const geom=new T.PlaneGeometry(1,1)
  const ribbons=notes.map((n,i)=>{
    const color=hues[n.side]
    const strength=byNote.get(n.id).strength
    const bar=new T.Mesh(geom,new T.ShaderMaterial({
      transparent:true,depthWrite:false,side:T.FrontSide,
      uniforms:{space:{value:space},themed:{value:!!hues.id},tint:{value:new T.Color(color)},height:{value:1},phase:{value:0}},
      vertexShader:`centroid varying vec2 v; void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:`centroid varying vec2 v;uniform bool space,themed;uniform vec3 tint;uniform float height,phase;
      void main(){
        float z=(v.x-.5)*10., x=abs(z);
        float h=v.y*height;
        float wave=pow(.5+.5*sin(h*1.3-phase*4.+z*3.),6.);
        vec3 tail=tint.b>tint.r?vec3(.075,.12,1.):vec3(1.,.068,.14);
        vec3 head=tint.b>tint.r?vec3(.002,.95,1.):vec3(1.,.49,.007);
        if(space){head=tint.g>.1?vec3(.002,.86,1.):vec3(.48,.082,1.);tail=tint.g>.1?vec3(.016,.24,1.):vec3(.14,.018,1.);}
        if(themed){head=tint;tail=pow(tint,vec3(1.68))*.72;}
        vec3 tone=mix(head,tail,pow(clamp(v.y,0.,1.),1.16));
        float drop=length(vec2(z,(h-.94)*.86));
        float width=.81-.2*pow(clamp(v.y,0.,1.),1.7);
        float envelope=exp(-x*x/(width*width))*smoothstep(.0,.82,h);
        float glint=exp(-2.8*drop*drop)+.7*exp(-28.*x)*exp(-1.18*abs(h-.88));
        float gleam=exp(-14.*abs(x-width))*(1.-v.y);
        float thread=exp(-13.*abs(z-.38*sin(h*.63+phase*.55)))*.42;
        float light=glint*2.15+envelope*(.85+.57*wave)+gleam*2.2+.18*exp(-x*x*.37);
        vec3 body=tone*light*1.52+vec3(1.,.98,.85)*(.27*gleam+glint*1.1+thread*.6);
        float alpha=min(1.,glint*2.+envelope+gleam+.49*exp(-x*x*.55));
        alpha*=smoothstep(0.,.57,h-.39*x*x)*smoothstep(0.,.7,height-h);
        gl_FragColor=vec4(body,alpha);
        #include <colorspace_fragment>
      }`
    }))
    bar.rotation.x=-.48
    const width=(space?(isBlack(n.pitch)?12:17):isBlack(n.pitch)?11:16)*(.91+.21*strength)
    bar.scale.x=width*5
    bar.renderOrder=3
    scene.add(bar)
    const trail=new T.Mesh(geom,new T.ShaderMaterial({
      transparent:true,depthWrite:false,blending:T.AdditiveBlending,
      uniforms:{hue:{value:new T.Color(color)},phase:{value:0}},
      vertexShader:`varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:`varying vec2 v;uniform vec3 hue;uniform float phase;void main(){
        float y=clamp(v.y,0.,1.);
        float x=(v.x-.5)*2.;
        float tail=pow(1.-y,2.2)*smoothstep(0.,.095,y);
        float filaments=pow(.5+.5*cos(x*27.+1.1*sin(y*9.+phase)),7.);
        float sparkle=pow(.5+.5*cos(x*87.+y*81.+phase),19.);
        float spread=exp(-x*x*(6.+15.*y));
        float shaft=exp(-x*x*62.);
        gl_FragColor=vec4(hue*(.19+.7*filaments+.24*sparkle+.82*shaft),tail*spread);
      }`
    }))
    trail.rotation.x=bar.rotation.x
    trail.renderOrder=2
    scene.add(trail)
    const flare=glow(color), streak=glow(color), plume=glow(color)
    flare.renderOrder=streak.renderOrder=4
    const sparks=Array.from({length:Math.round(17+40*strength)},()=>glow(color))
    return {n,i,strength,contact:contacts.get(n.id),bar,trail,width,flare,streak,plume,sparks,x:keyCenter(n.pitch)}
  })
  const light=[0,1,2,3,4,5].map(()=>{
    const l=new T.PointLight(0xffffff,0,155,2)
    scene.add(l)
    return l
  })
  const dust=Array.from({length:200},(_,i)=>{
    const s=glow(hues.id?(i%2?hues.left:hues.right):i%3?0x73c6ff:0xffbd77)
    s.scale.setScalar(2+rand(i)*(space?6:10))
    return s
  })
  return t=>{
    let used=0,visible=0
    const tones=new Map()
    dust.forEach((s,i)=>{
      const progress=(rand(i*7)+t*(loop?1/20:13/620))%1
      s.position.set(40+rand(i*3)*1160,8+progress*620,-200-rand(i*5)*380)
      s.material.opacity=(.32+.16*Math.sin(i*14+t*Math.PI*.3))*Math.min(1,progress*10,(1-progress)*10)
    })
    for(const {n,i,strength,contact,bar,trail,flare,streak,plume,sparks,width,x} of ribbons){
      const time=beamTime(t,n,loop)
      const dt=time-n.onMs/1000, left=n.offMs/1000-time
      const a=Math.max(0,-dt*174),b=left*174
      const len=b-a-2,mid=a+len/2
      bar.visible=a<1050&&len>.6
      plume.visible=bar.visible
      trail.visible=bar.visible
      if(bar.visible){
        if(visible<beams.length)beams[visible++].set(x,a,b,n.velocity*(n.side==='left'?1:-1))
        const d=Math.min(245,len*5+84)
        const center=b-Math.min(21,len)+d/2
        trail.scale.set(width*3,d,1)
        trail.position.set(x,14+center*Math.cos(.48),-150-center*Math.sin(.48))
        trail.material.uniforms.phase.value=time*5+i
        bar.material.uniforms.phase.value=i+time*1.6
        bar.scale.y=len
        bar.material.uniforms.height.value=len*2/width
        bar.position.set(x,14+mid*Math.cos(.48),-150-mid*Math.sin(.48))
        plume.position.copy(bar.position)
        plume.scale.set(111,len+102,1)
        plume.material.opacity=(space?.18:.31)*(1+.53*strength)
      }
      const fire=dt>=0&&left>-.4
      flare.visible=streak.visible=fire
      if(fire){
        tones.set(n.pitch,n.side)
        const pulse=(.18+Math.exp(-dt*13))*(.54+n.velocity)*clamp(1+left*2.5)*(.83+.63*strength)
        flare.position.set(contact.at.x,contact.at.y-contact.drop+3,contact.at.z)
        flare.scale.setScalar(72*pulse+23)
        streak.position.copy(flare.position)
        streak.scale.set(144*pulse,5,1)
        flare.material.opacity=streak.material.opacity=clamp(pulse*1.45)
        if(used<light.length){
          const l=light[used++]
          l.color.set(hues[n.side])
          l.intensity=3500*pulse
          l.position.copy(flare.position).y+=31
        }
      }
      for(let j=0;j<sparks.length;j++){
        const s=sparks[j],k=i*103+j
        const u=dt-rand(k)*.037
        s.visible=u>=0&&u<.57
        if(!s.visible)continue
        const speed=.84+.65*strength
        s.position.set(contact.at.x+(rand(k+20)-.5)*u*435*speed,
          contact.at.y-contact.drop+2+u*(182+rand(k+4)*312)*speed-540*u*u,contact.at.z+u*(rand(k+8)-.5)*320*speed)
        s.material.color.set(hues[n.side]).lerp(white,(j%4===0?.74:.17)*Math.exp(-u*4))
        const size=(1.25+rand(k+2)*5)*(1-u)*(.65+n.velocity)*speed
        s.scale.set(size,size*(j%4===0?2.6:1),1)
        s.material.rotation=-Math.atan2((rand(k+20)-.5)*435,182+rand(k+4)*312-1080*u)
        s.material.opacity=(1-u/.57)**1.5*1.86
      }
    }
    for(;visible<beams.length;visible++)beams[visible].w=0
    for(;used<light.length;used++)light[used].intensity=0
    return tones
  }
}

export function stage(player,notes,width,height,model,{theme='original',loop=false}={}){
  const space=model==='orbit'
  const hues=theme!=='original'?themes.find(h=>h.id===theme):space?{left:0x05dfff,right:0x9753ff}:{left:0x12bbff,right:0xff8829}
  if(!hues)throw Error('未知视觉主题')
  const rhythm=accents(notes,loop)
  const renderer=new T.WebGLRenderer({antialias:false,preserveDrawingBuffer:true,powerPreference:'high-performance'})
  renderer.setSize(width,height,false)
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=T.PCFShadowMap
  renderer.toneMapping=T.ACESFilmicToneMapping
  renderer.toneMappingExposure=space?.92:1.03
  const scene=new T.Scene()
  const sky=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    depthWrite:false,depthTest:false,
    vertexShader:`varying vec2 q;void main(){q=uv;gl_Position=vec4(position.xy,1.,1.);}`,
    fragmentShader:`varying vec2 q;
    void main(){
      vec2 p=q*vec2(1.78,1.);
      float mist=exp(-2.9*length(p-vec2(.62,1.12)));
      float warm=exp(-4.*length(p-vec2(1.42,.96)));
      float beam=.5+.5*sin(22.*p.x-8.*p.y+sin(10.*p.x-3.5*p.y));
      gl_FragColor=vec4(vec3(.011,.021,.047)+mist*vec3(.025,.22,.35)*(.7+.3*beam)
        +warm*vec3(.3,.125,.037)+vec3(.05,.11,.15)*exp(-3.*length(p-vec2(1.1,.0))),1.);
    }`
  }))
  sky.frustumCulled=false
  sky.renderOrder=-5
  if(!space&&!hues.id)scene.add(sky)
  const pm=new T.PMREMGenerator(renderer)
  scene.environment=pm.fromScene(new RoomEnvironment(),.03).texture
  scene.environmentIntensity=.36
  scene.add(new T.HemisphereLight(0x94bdff,0x654640,.28))
  const main=new T.DirectionalLight(space?0xb3d9ff:0xffebce,space?1.03:1.38)
  if(hues.id)main.color.lerp(new T.Color(hues.right),.4)
  main.position.set(310,590,-435)
  main.target.position.set(610,0,-70)
  main.castShadow=true
  main.shadow.mapSize.set(2048,2048)
  Object.assign(main.shadow.camera,{left:-690,right:690,top:410,bottom:-410,near:5,far:1700})
  main.shadow.normalBias=.42
  main.shadow.bias=-.00018
  scene.add(main,main.target)
  const beams=Array.from({length:24},()=>new T.Vector4())
  const piano=instrument(scene,player,model,hues,beams,loop)
  const waterfallAt=waterfall(scene,notes,space,hues,player.contacts,beams,loop,rhythm.byNote)
  const hands=new T.Scene(),background={value:null}
  const rigs=player.parts.map(p=>starlight(hands,p.rig,space,background,hues))
  const frameCamera=cameraFor(notes,player.contacts,width/height,loop)
  const cam=frameCamera(0)
  const skyAt=hues.id?ambience(scene,hues,width/height):space?orbit(scene,width/height,loop):null
  const compose=lens(renderer,scene,cam,width,height,space,hands,background)
  const gl=renderer.getContext()
  const dbg=gl.getExtension('WEBGL_debug_renderer_info')
  console.log('WebGL',dbg?gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER))
  return t=>{
    if(loop)t%=20
    const down=player.move(t*1000)
    const {pulse,swell,ring}=rhythm.at(t)
    rigs.forEach((update,i)=>update(t,player.parts[i].track,down,pulse))
    piano(down,waterfallAt(t),t,ring)
    frameCamera(t)
    skyAt?.(t,pulse*.68+swell,swell)
    compose()
    if(gl.isContextLost())throw Error('WebGL 上下文丢失')
    return renderer.domElement
  }
}
