import * as T from 'three'
import {FINGER_BONES} from '../vendor/etude/rig'
import {contactPoint} from '../vendor/etude/ik'

const vec=()=>new T.Vector3()
const random=i=>Math.abs(Math.sin(i*78.233+91.4)*12345.678)%1

// Each stream runs along the live forearm, wrist, metacarpal and finger bones.
// Give it a volume: the cloud spreads out at the wrist, then fits inside the fingertips.
function constellation(scene,rig,hue,seconds,strength){
  const count=3300
  const geom=new T.BufferGeometry()
  const positions=new T.BufferAttribute(new Float32Array(count*3),3)
  const intensity=new T.BufferAttribute(new Float32Array(count),1)
  const seeds=new T.BufferAttribute(Float32Array.from({length:count},(_,i)=>random(i+2)),1)
  geom.setAttribute('position',positions)
  geom.setAttribute('intensity',intensity)
  geom.setAttribute('seed',seeds)
  const dust=new T.Points(geom,new T.ShaderMaterial({
    transparent:true,depthWrite:false,depthTest:false,blending:T.AdditiveBlending,
    uniforms:{hue:{value:hue},pulse:{value:0},time:{value:0}},
    vertexShader:`
      uniform float time,pulse;
      attribute float intensity,seed;
      varying float glow,star;
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*p;
        float twinkle=pow(.5+.5*sin(seed*834.+time*floor(6.+seed*14.)),5.);
        star=smoothstep(.976,1.,seed)*twinkle;
        glow=intensity*(.11+twinkle*.61+.16*seed)*(.65+1.4*pulse);
        gl_PointSize=clamp((1.35+seed*2.6+star*20.)*910./max(255.,-p.z),1.,68.);
      }`,
    fragmentShader:`
      varying float glow,star;
      uniform vec3 hue;
      void main(){
        vec2 st=abs(gl_PointCoord-.5)*2.;
        float d=length(st);
        float rays=pow(max(0.,1.-min(st.x,st.y)*14.),4.)*pow(max(0.,1.-d),2.);
        float g=exp(-6.*d*d)+star*(3.*rays+.65*exp(-4.*d));
        gl_FragColor=vec4(mix(hue,vec3(1.),.13+.67*star),glow*g);
        #include <colorspace_fragment>
      }`
  }))
  dust.frustumCulled=false
  dust.renderOrder=14
  scene.add(dust)
  const paths=Object.entries(FINGER_BONES).map(([f,names])=>({
    f:Number(f),bones:['forearm','wrist',...names].map(k=>rig.bones.get(k)),
    path:Array.from({length:6},vec),radius:[64,28,f==='1'?13:9,6,4.5,1.5]
  }))
  const keys=[0,.45,.70,.83,.92,1]
  const p=vec(),dx=vec(),dy=vec(),axis=vec(),up=new T.Vector3(0,1,0)
  const stars=Array.from({length:count},(_,i)=>({
    phase:random(i+31),turns:3+Math.floor(random(i+33)*6),r:Math.sqrt(random(i+51)),angle:random(i+74)*Math.PI*2
  }))
  return (t,pulse)=>{
    dust.material.uniforms.pulse.value=pulse*strength
    const cycle=t/seconds
    dust.material.uniforms.time.value=cycle*2*Math.PI
    for(const {bones,path,f} of paths){
      bones.forEach((b,j)=>b.getWorldPosition(path[j]))
      path[0].lerp(path[1],.29)
      contactPoint(rig,f,path[5])
      path[5].lerp(path[4],.23)
    }
    stars.forEach(({phase,turns,r,angle},i)=>{
      const {path,radius}=paths[i%5]
      const u=(phase+cycle*turns)%1
      const k=u<.45?0:u<.7?1:u<.83?2:u<.92?3:4
      const s=(u-keys[k])/(keys[k+1]-keys[k])
      p.lerpVectors(path[k],path[k+1],s)
      axis.subVectors(path[k+1],path[k]).normalize()
      dx.crossVectors(axis,up).normalize()
      dy.crossVectors(axis,dx)
      const a=angle+6*u+cycle*4*Math.PI
      const spread=T.MathUtils.lerp(radius[k],radius[k+1],s)*r
      p.addScaledVector(dx,Math.sin(a)*spread).addScaledVector(dy,Math.cos(a)*spread*(k<2?.55:.95))
      positions.setXYZ(i,p.x,p.y,p.z)
      intensity.setX(i,Math.min(1,u*4,(1-u)*8)*(k<2?.92:.49))
    })
    positions.needsUpdate=intensity.needsUpdate=true
  }
}

export function starlight(scene,rig,space,background,hues,{hand='crystal',seconds=20,intensity=1}={}){
  const left=rig.side==='left'
  const hue=new T.Color(left?(space?0x11e4ff:0x25d6ff):space?0x9750ff:0xff9936)
  const deep=new T.Color(left?0x2039cb:space?0x2413c2:0xb72262)
  if(hues?.id){
    hue.set(hues[rig.side])
    deep.copy(hue).multiplyScalar(.31)
  }
  const tips=Array.from({length:5},()=>new T.Vector4())
  rig.depthMesh.visible=true
  rig.depthMesh.material.onBeforeCompile=shader=>{
    shader.vertexShader='attribute vec3 playingPosition;\n'+shader.vertexShader.replace('#include <project_vertex>',
      'vec4 mvPosition=viewMatrix*vec4(playingPosition,1.); gl_Position=projectionMatrix*mvPosition;')
  }
  rig.mesh.renderOrder=11
  if(hand!=='crystal'&&hand!=='stars'){
    const looks={soft:[0xa9cdf7,.48,.12,0x395b8b],skin:[0xcf8d73,.57,.02,0x280f0a],
      metal:[0x8099c2,.24,.91,0x131b30],silhouette:[0x10121d,.74,.05,0x090c15]}
    const [color,roughness,metalness,emissive]=looks[hand]
    rig.mesh.material=new T.MeshStandardMaterial({color,roughness,metalness,emissive,emissiveIntensity:.55,alphaHash:true})
    rig.mesh.material.onBeforeCompile=shader=>{
      rig.depthMesh.material.onBeforeCompile(shader)
      shader.vertexShader='varying float forearmLength;\n'+shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\nforearmLength=position.z;')
      shader.fragmentShader='varying float forearmLength;\n'+shader.fragmentShader.replace('#include <alphahash_fragment>',
        'diffuseColor.a *= 1.0 - smoothstep(0.065, 0.171, forearmLength);\n#include <alphahash_fragment>')
    }
    scene.add(rig.root)
    return ()=>{}
  }
  rig.mesh.material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    uniforms:{background,pulse:{value:0},hue:{value:hue},deep:{value:deep},time:{value:0},tips:{value:tips}},
    vertexShader:`
      attribute vec3 playingPosition;
      #include <common>
      #include <skinning_pars_vertex>
      varying vec3 V,N,P,W;
      void main(){
        #include <beginnormal_vertex>
        #include <skinbase_vertex>
        #include <skinnormal_vertex>
        vec4 m=viewMatrix*vec4(playingPosition,1.);
        V=-m.xyz; N=normalMatrix*objectNormal; P=position*1000.;
        W=playingPosition;
        gl_Position=projectionMatrix*m;
      }`,
    fragmentShader:`
      uniform sampler2D background;
      uniform vec3 hue,deep;uniform float pulse;
      uniform vec4 tips[5];
      uniform float time;
      varying vec3 V,N,P,W;
      float hash(vec3 p){
        p=fract(p*vec3(.1031,.11369,.13787));
        p+=dot(p,p.yzx+19.19);
        return fract((p.x+p.y)*p.z);
      }
      float noise(vec3 p){
        vec3 i=floor(p), f=fract(p);
        f=f*f*(3.-2.*f);
        return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),
          mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
          mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),
          mix(hash(i+vec3(0,1,1)),hash(i+1.),f.x),f.y),f.z);
      }
      void main(){
        vec3 n=normalize(N),v=normalize(V),r=reflect(-v,n);
        float rim=pow(max(0.,1.-abs(dot(n,v))),3.1);
        vec3 s=P*vec3(.037,.041,.016)+vec3(.6*sin(time),.35*cos(time),1.1*sin(time*2.));
        float nebula=noise(s+noise(s*1.83))*.62+noise(s*2.4)*.26+noise(s*5.6)*.12;
        float milk=pow(smoothstep(.49,.92,nebula),2.);
        float fade=1.-smoothstep(12.,172.,P.z+78.*(noise(s*3.)-.5));
        // Reflections of long studio lights ride over the curved joints.
        float strip=abs(r.y+.23*r.x-.49);
        float spec=exp(-96.*strip)+.22*exp(-15.*strip)+.82*exp(-69.*abs(r.x+.79));
        spec+=.73*exp(-130.*abs(r.y-.94))+.4*exp(-87.*abs(r.y+.54));
        float play=0.;
        for(int i=0;i<5;i++){
          vec3 d=W-tips[i].xyz;
          play+=tips[i].w*exp(-dot(d,d)/231.);
        }
        vec3 ink=mix(deep,hue,smoothstep(.38,.72,nebula));
        float ndl=.5+.5*dot(n,normalize(vec3(-.5,1.,.38)));
        float lace=0.;
        for(int j=0;j<3;j++){
          float h=float(j);
          float a=P.x*.39+P.y*.17+P.z*.05+sin(P.z*.064+h*.2+time*3.)*1.9+nebula*2.8+h*.44;
          float d=abs(fract(a/6.283)-.5);
          lace+=exp(-d*66.)*(.5+.5*cos(P.z*.084+time*13.+h));
        }
        float flow=.5+.5*sin(P.z*.058+time*25.+nebula*4.);
        vec3 veins=mix(hue,vec3(.12,.53,1.),.22)*lace*(.24+.48*pulse)*(.26+flow);
        vec3 light=ink*(.014+.054*ndl*ndl+milk*(.62+pulse*.9))+veins
          +hue*(rim*1.42+play*1.08+.032*pulse)
          +vec3(.78,.93,1.)*(spec*.65+rim*.46+play*.43+milk*.065);
        vec2 size=vec2(textureSize(background,0));
        vec2 uv=gl_FragCoord.xy/size;
        vec3 ray=refract(-v,n,1./1.49);
        vec2 offset=(ray.xy+v.xy)*min(size.x,size.y)/size*18./length(V);
        vec3 through=vec3(texture2D(background,uv+offset*.95).r,
          texture2D(background,uv+offset).g,texture2D(background,uv+offset*1.05).b);
        light+=through*(vec3(.14,.18,.24)+hue*.29)*(1.-rim);
        gl_FragColor=vec4(light,fade*${hand==='stars'?'.36':'.975'});
        #include <colorspace_fragment>
      }`
  })
  scene.add(rig.root)
  const stars=(intensity>0||hand==='stars')?constellation(scene,rig,hue,seconds,intensity):null
  const pt=vec()
  return (t,track,down,pulse)=>{
    stars?.(t%seconds+(left?0:1.63),pulse)
    rig.mesh.material.uniforms.pulse.value=pulse
    rig.mesh.material.uniforms.time.value=t%seconds*Math.PI*2/seconds
    tips.forEach((v,j)=>{
      const c=track.byFinger[j+1].find(c=>c.start<=t*1000&&t*1000<=c.up)
      contactPoint(rig,j+1,pt)
      v.set(pt.x,pt.y,pt.z,c?down.get(c.pitch)??0:0)
    })
  }
}





