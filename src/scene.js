import * as T from 'three'
import {orbit} from './orbit'
import {cameraFor} from './camera'
import {buildCase} from './cases'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js'
import {keyCenter, keyWidth, isBlack, KEYS} from '../vendor/etude/keyboard'
import {starlight} from './starlight'
import {contactPoint} from '../vendor/etude/ik'

const keyLight=`
        vec3 q=abs(localKey);
        bool raised=keyThickness<7.;
        float endKey=raised?47.5:75.;
        float height=raised?10.35:11.;
        float edge=min(abs(q.x-keyThickness),abs(q.z-endKey));
        float f=smoothstep(0.,1.,keyPos.x/1226.);
        vec3 color=mix(vec3(.001,.73,1.),vec3(.61,.04,1.),smoothstep(.23,.77,f));
        float fade=.28+.72*smoothstep(-115.,0.,keyPos.z);
        float lit=(1.-smoothstep(.18,1.,edge))*smoothstep(height-2.,height,localKey.y);
        float front=(1.-smoothstep(.0,1.6,abs(localKey.y+4.)))*step(endKey-.7,localKey.z);
        float corner=pow(1.-abs(dot(normal,normalize(vViewPosition))),4.);
        outgoingLight+=color*(lit*.25*fade+corner*.13+front*.76);
        if(!raised){
          float sheen=.5+.5*sin(11.*f+keyPos.z*.010+vViewPosition.x*.003);
          outgoingLight+=vec3(.022,.041,.078)*fade+color*pow(fade,5.)*.051;
          outgoingLight+=vec3(.106,.142,.21)*sheen*sheen*fade;
          float marker=1.-smoothstep(.35,.8,abs(q.x+abs(localKey.z-64.)-2.9));
          outgoingLight+=marker*color*.275;
        }else outgoingLight+=color*lit*.14;
        for(int k=0;k<6;k++){
          vec4 pulse=strikes[k];
          float distanceToPulse=length(keyPos.xz-pulse.xy);
          float reach=distanceToPulse-160.*pulse.z;
          float wave=exp(-abs(reach)*.24)+.23*exp(-abs(reach+12.)*.3);
          outgoingLight+=wave*max(0.,1.-pulse.z*1.82)*mix(vec3(.006,.6,1.),vec3(.71,.052,1.),pulse.w);
        }
      `
const clamp=x=>Math.max(0,Math.min(x,1))
const rand=i=>{const r=Math.sin(3.2+i*37.456)*8271.6;return r-Math.floor(r)}

function instrument(scene,player,model,hues){
  const hands=player.hands
  const space=model==='orbit'
  const strikes=Array.from({length:6},()=>new T.Vector4(0,0,1,0))
  const contacts=player.parts.flatMap(p=>p.track.contacts.map(c=>({...c,right:p.side==='right'?1:0}))).sort((a,b)=>b.on-a.on)
  const keys=[]
  const tips=Array.from({length:10},()=>new T.Vector3())
  function contactShadows(shader){
    shader.uniforms.fingertips={value:tips}
    shader.uniforms.strikes={value:strikes}
    shader.uniforms.keyThickness={value:this.userData.half}
    shader.vertexShader='varying vec3 localKey;varying vec3 keyPos;\n'+shader.vertexShader.replace('#include <project_vertex>',
      '#include <project_vertex>\nlocalKey=position;keyPos=(modelMatrix*vec4(transformed,1.)).xyz;')
    shader.fragmentShader='uniform vec4 strikes[6];uniform float keyThickness;varying vec3 localKey;varying vec3 keyPos;uniform vec3 fingertips[10];\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
      float occlusion=0.;
      for(int i=0;i<10;i++){
        vec3 diff=(keyPos-fingertips[i])*vec3(1.,.72,.8);
        occlusion+=exp(-dot(diff,diff)*.004);
      }
      ${space?keyLight:''}
      outgoingLight*=exp(-1.35*occlusion);
      #include <opaque_fragment>`)
  }
  const palette=space?{black:0x03061a,white:0x253451}:buildCase(scene,model)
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
  return (down,tones,t)=>{
    if(space){
      let i=0
      for(const c of contacts){
        const dt=t-c.on/1000
        if(dt<0)continue
        if(dt>.55||i===6)break
        strikes[i++].set(c.at.x,c.at.z,dt,c.right)
      }
      for(;i<6;i++)strikes[i].z=1
    }
    for(let j=0;j<10;j++)contactPoint(j<5?hands.left:hands.right,1+j%5,tips[j])
    for(const {p,pivot,mat} of keys){
      const d=down.get(p)??0
      pivot.rotation.x=d*Math.atan2(10,400)
      mat.emissive.set(hues[tones.get(p)]??0)
      mat.emissiveIntensity=d*(space?1.24:isBlack(p)?.85:.48)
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

function waterfall(scene,notes,space,hues){
  const texture=halo()
  function glow(color){
    const s=new T.Sprite(new T.SpriteMaterial({map:texture,color,blending:T.AdditiveBlending,depthWrite:false,transparent:true}))
    scene.add(s)
    return s
  }
  // The luminous head tracks the onset. Its wake extends behind the held note.
  const geom=new T.PlaneGeometry(1,1)
  const ribbons=notes.map((n,i)=>{
    const color=hues[n.side]
    const bar=new T.Mesh(geom,new T.ShaderMaterial({
      transparent:true,depthWrite:false,side:T.FrontSide,
      uniforms:{space:{value:space},tint:{value:new T.Color(color)},height:{value:1},phase:{value:0}},
      vertexShader:`varying vec2 v; void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:`varying vec2 v;uniform bool space;uniform vec3 tint;uniform float height,phase;
      void main(){
        float z=(v.x-.5)*10., x=abs(z);
        float h=v.y*height;
        float wave=pow(.5+.5*sin(h*1.3-phase*4.+z*3.),6.);
        vec3 tail=tint.b>tint.r?vec3(.075,.12,1.):vec3(1.,.068,.14);
        vec3 head=tint.b>tint.r?vec3(.002,.95,1.):vec3(1.,.49,.007);
        if(space){head=tint.g>.1?vec3(.002,.86,1.):vec3(1.,.105,.42);tail=tint.g>.1?vec3(.016,.24,1.):vec3(.235,.018,1.);}
        vec3 tone=mix(head,tail,pow(v.y,1.16));
        float drop=length(vec2(z,(h-.94)*.86));
        float width=.65-.41*pow(v.y,1.7);
        float envelope=exp(-x*x/(width*width))*smoothstep(.0,.82,h);
        float glint=exp(-2.8*drop*drop)+.7*exp(-28.*x)*exp(-1.18*abs(h-.88));
        float gleam=exp(-14.*abs(x-width))*(1.-v.y);
        float thread=exp(-13.*abs(z-.38*sin(h*.63+phase*.55)))*.42;
        float light=glint*2.65+envelope*(.66+.44*wave)+gleam+.18*exp(-x*x*.37);
        vec3 body=tone*light*1.52+vec3(1.,.98,.85)*(.27*gleam+glint*1.46+thread);
        float alpha=min(1.,glint*2.+envelope+gleam+.49*exp(-x*x*.55));
        alpha*=smoothstep(0.,.57,h-.39*x*x)*smoothstep(0.,.7,height-h);
        gl_FragColor=vec4(body,alpha);
        #include <colorspace_fragment>
      }`
    }))
    bar.rotation.x=-.48
    const width=space?(isBlack(n.pitch)?13:19):isBlack(n.pitch)?11:16
    bar.scale.x=width*5
    bar.renderOrder=3
    scene.add(bar)
    const trail=new T.Mesh(geom,new T.ShaderMaterial({
      transparent:true,depthWrite:false,blending:T.AdditiveBlending,
      uniforms:{hue:{value:new T.Color(color)},phase:{value:0}},
      vertexShader:`varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:`varying vec2 v;uniform vec3 hue;uniform float phase;void main(){
        float y=v.y;
        float x=(v.x-.5)*2.;
        float tail=pow(1.-y,2.7);
        float filaments=pow(.5+.5*cos(x*27.+1.1*sin(y*9.+phase)),7.);
        float sparkle=pow(.5+.5*cos(x*157.+y*81.+phase),19.);
        float spread=exp(-x*x*(6.+15.*y));
        gl_FragColor=vec4(hue*(.18+.7*filaments+.39*sparkle),tail*spread);
      }`
    }))
    trail.rotation.x=bar.rotation.x
    trail.renderOrder=2
    scene.add(trail)
    const flare=glow(color), streak=glow(color), plume=glow(color)
    flare.renderOrder=streak.renderOrder=4
    const sparks=Array.from({length:22},()=>glow(color))
    return {n,i,bar,trail,width,flare,streak,plume,sparks,x:keyCenter(n.pitch)}
  })
  const light=[0,1,2,3,4,5].map(()=>{
    const l=new T.PointLight(0xffffff,0,155,2)
    scene.add(l)
    return l
  })
  const dust=Array.from({length:200},(_,i)=>{
    const s=glow(i%3?0x73c6ff:0xffbd77)
    s.scale.setScalar(2+rand(i)*(space?6:10))
    return s
  })
  return t=>{
    let used=0
    const tones=new Map()
    dust.forEach((s,i)=>{
      s.position.set(40+rand(i*3)*1160,8+(rand(i*7)*620+13*t)%620,-200-rand(i*5)*380)
      s.material.opacity=.32+.16*Math.sin(i*14+t)
    })
    for(const {n,i,bar,trail,flare,streak,plume,sparks,width,x} of ribbons){
      const dt=t-n.onMs/1000, left=n.offMs/1000-t
      const a=Math.max(0,-dt*139),b=left*139
      const len=b-a-2,mid=a+len/2
      bar.visible=a<1050&&len>.6
      plume.visible=bar.visible
      trail.visible=bar.visible
      if(bar.visible){
        const d=Math.min(168,len*3.5)
        const center=b-6+d/2
        trail.scale.set(width*3,d,1)
        trail.position.set(x,14+center*Math.cos(.48),-150-center*Math.sin(.48))
        trail.material.uniforms.phase.value=t*5+i
        bar.material.uniforms.phase.value=i+t*1.6
        bar.scale.y=len
        bar.material.uniforms.height.value=len*2/width
        bar.position.set(x,14+mid*Math.cos(.48),-150-mid*Math.sin(.48))
        plume.position.copy(bar.position)
        plume.scale.set(111,len+102,1)
        plume.material.opacity=space?.21:.42
      }
      const fire=dt>=0&&left>-.4
      flare.visible=streak.visible=fire
      if(fire){
        tones.set(n.pitch,n.side)
        const pulse=(.36+Math.exp(-dt*10))*clamp(1+left*2.5)
        flare.position.set(x,17,-147)
        flare.scale.setScalar(128*pulse+39)
        streak.position.copy(flare.position)
        streak.scale.set(310*pulse,9,1)
        flare.material.opacity=streak.material.opacity=clamp(pulse*1.45)
        if(used<light.length){
          const l=light[used++]
          l.color.set(hues[n.side])
          l.intensity=14500*pulse
          l.position.set(x,32,-132)
        }
      }
      for(let j=0;j<sparks.length;j++){
        const s=sparks[j],k=i*103+j
        const u=dt-rand(k)*.22
        s.visible=u>=0&&u<.86
        if(!s.visible)continue
        s.position.set(x+(rand(k+20)-.5)*u*130,18+u*(100+rand(k+4)*231)-120*u*u,-148+u*(rand(k+8)-.5)*100)
        const size=(4+rand(k+2)*10)*(1-u);s.scale.set(size,size*(j%4===0?3:1),1)
        s.material.opacity=1-u*1.14
      }
    }
    for(;used<light.length;used++)light[used].intensity=0
    return tones
  }
}

export function stage(player,notes,width,height,model){
  const space=model==='orbit'
  const hues=space?{left:0x05dfff,right:0xd556f2}:{left:0x12bbff,right:0xff8829}
  const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true,powerPreference:'high-performance'})
  if(space){width*=1.5;height*=1.5}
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
  if(!space)scene.add(sky)
  const pm=new T.PMREMGenerator(renderer)
  scene.environment=pm.fromScene(new RoomEnvironment(),.03).texture
  scene.environmentIntensity=.36
  scene.add(new T.HemisphereLight(0x94bdff,0x654640,.28))
  const main=new T.DirectionalLight(0xffebce,1.38)
  main.position.set(310,590,-435)
  main.target.position.set(610,0,-70)
  main.castShadow=true
  main.shadow.mapSize.set(2048,2048)
  Object.assign(main.shadow.camera,{left:-690,right:690,top:410,bottom:-410,near:5,far:1700})
  main.shadow.normalBias=.42
  main.shadow.bias=-.00018
  scene.add(main,main.target)
  const piano=instrument(scene,player,model,hues)
  const waterfallAt=waterfall(scene,notes,space,hues)
  const rigs=player.parts.map(p=>starlight(scene,p.rig,space))
  const frameCamera=cameraFor(notes)
  const cam=frameCamera(0)
  const compose=space?orbit(scene,renderer,cam,width,height,notes):null
  const gl=renderer.getContext()
  const dbg=gl.getExtension('WEBGL_debug_renderer_info')
  console.log('WebGL',dbg?gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER))
  return t=>{
    const down=player.move(t*1000)
    rigs.forEach((update,i)=>update(t,player.parts[i].track,down))
    piano(down,waterfallAt(t),t)
    frameCamera(t)
    if(compose)compose(t)
    else renderer.render(scene,cam)
    return renderer.domElement
  }
}





