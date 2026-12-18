import * as T from 'three'
import {horizon} from './horizon'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js'
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js'
import {OutputPass} from 'three/addons/postprocessing/OutputPass.js'
import {UnrealBloomPass} from 'three/addons/postprocessing/UnrealBloomPass.js'

const noise=`
  float hash(vec2 p){
    vec3 p3=fract(p.xyx*vec3(.1031,.103,.0973));
    p3+=dot(p3,p3.yzx+33.33);
    return fract((p3.x+p3.y)*p3.z);
  }
  float noise(vec2 p){
    vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
  }
  float fbm(vec2 p){
    float a=.5,s=0.;
    for(int i=0;i<6;i++){
      s+=a*noise(p);
      p=mat2(1.69,-1.18,1.18,1.69)*p+13.1;
      a*=.51;
    }
    return s;
  }
  float px(float d,float width){return 1.-smoothstep(width,width+max(.0004,fwidth(d)),abs(d));}
`

// A light field extending well beyond the instrument, with slow parallax and a halo behind the keys.
export function orbit(scene,renderer,camera,width,height,notes){
  const time={value:0},beat={value:0}
  const sky=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    depthTest:false,depthWrite:false,uniforms:{time,beat},
    vertexShader:`varying vec2 v;
    void main(){v=uv;gl_Position=vec4(position.xy,1.,1.);}`,
    fragmentShader:noise+`
    varying vec2 v;
    uniform float time,beat;
    float stars(vec2 pos,float size){
      vec2 p=pos*size;
      vec2 cell=floor(p);
      float seed=hash(cell+17.);
      vec2 to=fract(p)-vec2(hash(cell),hash(cell+9.))*.8-.1;
      float r=length(to)*850./size;
      return smoothstep(.68,1.,seed)*(.6+.4*sin(seed*193.+time*2.))*(
        .65*exp(-r*r*1.68)+.066*exp(-r*.65)+step(.992,seed)*2.*exp(-r*r*.28));
    }
    void main(){
      vec2 p=(v-.5)*vec2(1.78,1.);
      vec2 uv=p+vec2(.16*sin(time*.18),.11*cos(.27*time));
      float n=fbm(uv*3.4+time*.017);
      float dust=fbm(uv*8.+n*2.);
      float clouds=pow(max(0.,n*.55+dust*.69-.32),2.);
      float band=exp(-abs(p.y-.26+.24*sin(3.*p.x)+n*.31-.22)*5.);
      vec3 color=mix(vec3(.013,.22,.62),vec3(.36,.024,.69),smoothstep(-.67,.52,p.x+.4*dust));
      vec3 rgb=vec3(.0009,.002,.009)+color*clouds*(band+.12)*.49;
      rgb+=vec3(.3,.66,1.)*(stars(uv,54.)*.71+.26*stars(p+uv*.42,129.));
      rgb+=color*exp(-length((p-vec2(0.,.31))*vec2(2.,3.))*3.)*(.07+.08*beat);
      gl_FragColor=vec4(rgb,1.);
    }`
  }))
  sky.renderOrder=-9
  sky.frustumCulled=false
  scene.add(sky)
  const rings=new T.Mesh(new T.PlaneGeometry(1520,1520),new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    uniforms:{time,beat},
    vertexShader:`varying vec2 p;void main(){p=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:noise+`
    uniform float time,beat;
    varying vec2 p;
    float arc(float r,float radius,float w){return px(r-radius,w);}
    float sectors(float a,float n,float span){
      return smoothstep(.0,.02,span-abs(fract(a*n+.5)-.5));
    }
    void main(){
      float r=length(p);
      float a=atan(p.y,p.x)/6.2831853;
      float t=a+time*.017;
      vec3 col=mix(vec3(.006,.64,1.),vec3(.62,.039,1.),smoothstep(-270.,260.,p.x));
      float field=0.;
      field+=.46*arc(r,223.,.42)+.16*arc(r,230.,.34);
      field+=arc(r,218.,1.7)*sectors(t,5.,.24)*.78;
      field+=.35*arc(r,238.,3.)*sectors(t,150.,.08);
      field+=.66*arc(r,240.,5.)*sectors(t,30.,.022);
      field+=.28*arc(r,254.,.29)*sectors(a-time*.03,3.,.42);
      field+=.19*arc(r,318.,.55)+arc(r,325.,1.4)*sectors(a-time*.022,7.,.14)*.53;
      field+=.4*arc(r,330.,.52)*sectors(a-time*.022,7.,.25);
      field+=.11*arc(r,460.,.36)+.09*arc(r,475.,.41);
      field+=.2*arc(r,469.,2.5)*sectors(t,220.,.03);
      float tail=pow(fract(t*3.),18.);
      field+=.35*tail*exp(-abs(r-223.)*.14);
      field+=.95*tail*arc(r,223.,1.2);
      float shell=exp(-abs(r-223.)*.041);
      float wave=sin(7.*a*6.283+time)*sin(time*1.63+18.*a);
      float spectrum=(11.+beat*23.)*(.5+.5*wave)*(.25+hash(vec2(floor(a*180.),45.)));
      field+=.35*sectors(a,180.,.26)*(1.-smoothstep(209.,212.,r))*(1.-smoothstep(spectrum,spectrum+2.,210.-r));
      field+=.046*shell;
      vec3 glow=col*field*(.17+beat*.13);
      gl_FragColor=vec4(glow,1.);
    }`
  }))
  rings.position.set(613,-5,-218)
  rings.rotation.x=-1.04
  scene.add(rings)
  horizon(scene,noise,time,beat)
  // A suspended plasma sphere and two independently precessing orbital paths.
  const core=new T.Group()
  core.position.set(613,41,-266)
  scene.add(core)
  const crystal=new T.Mesh(new T.SphereGeometry(27,72,48),new T.ShaderMaterial({
    uniforms:{time,beat},transparent:true,
    vertexShader:`varying vec3 N,V;
      void main(){vec4 p=modelViewMatrix*vec4(position,1.);V=-p.xyz;N=normalMatrix*normal;gl_Position=projectionMatrix*p;}`,
    fragmentShader:noise+`
      uniform float time,beat;varying vec3 N,V;
      void main(){
        vec3 n=normalize(N);
        vec2 p=n.xy;
        float d=length(p);
        float fr=pow(1.-abs(dot(n,normalize(V))),2.);
        float a=time*.37-2.*d;
        vec2 uv=mat2(cos(a),sin(a),-sin(a),cos(a))*p;
        float plasma=fbm(uv*4.+fbm(uv*2.+time*.17));
        float spiral=pow(.5+.5*cos(atan(uv.y,uv.x)*3.+plasma*9.-time),4.);
        vec3 tint=mix(vec3(.018,.53,1.),vec3(.75,.025,1.),smoothstep(-.83,.83,p.x));
        vec3 rgb=tint*(.003+pow(plasma,3.)*.11+fr*2.6+spiral*plasma*.026)
          +vec3(1.,.69,.32)*fr*(.3+3.5*max(0.,n.y+n.x*.4));
        gl_FragColor=vec4(rgb,.96);
      }`
  }))
  core.add(crystal)
  const loops=[0,1].map(i=>{
    const m=new T.Mesh(new T.TorusGeometry(48+i*11,.24,8,128),new T.MeshBasicMaterial({color:i?0xd48ffe:0x63c7ff}))
    const star=new T.Mesh(new T.SphereGeometry(1.45,16,10),new T.MeshBasicMaterial({color:new T.Color(2,3,5)}))
    star.position.x=48+i*11
    m.add(star)
    core.add(m)
    return m
  })
  const bed=new T.Group()
  scene.add(bed)
  bed.position.x=613
  const dark=new T.MeshStandardMaterial({color:0x05091c,metalness:.87,roughness:.18})
  const chrome=new T.MeshPhysicalMaterial({color:0x344887,metalness:.78,roughness:.14,clearcoat:1})
  function block(w,h,d,y,z,mat,r){
    const o=new T.Mesh(new RoundedBoxGeometry(w,h,d,3,r),mat)
    o.position.set(0,y,z)
    bed.add(o)
    return o
  }
  block(1260,14,161,-38,-72,dark,5)
  block(1250,5,160,-51,-72,chrome,2)
  block(1236,17,16,0,-157,dark,3)
  const strip=new T.ShaderMaterial({
    uniforms:{time,beat},
    vertexShader:`varying float x;void main(){x=position.x;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`uniform float time,beat;varying float x;
      void main(){
        float flow=.5+.5*cos(.019*x-time*2.);
        vec3 col=mix(vec3(.008,.73,1.),vec3(.72,.017,1.),smoothstep(-360.,360.,x));
        gl_FragColor=vec4(col*(.36+1.8*pow(flow,7.)+.46*beat),1.);
      }`
  })
  block(1260,1.35,2.1,-35,9,strip,.4)
  block(1240,1.6,3.,9,-151,strip,.6)
  for(const dir of [-1,1]){
    for(let j=0;j<3;j++){
      const path=new T.CatmullRomCurve3([[0,-65,-70],[185,-68-j*11,-40],[424,-42-j*15,28],[599,-68-j*13,42],[670,-25-j*6,-45],[700,60+j*8,-255],[700,119+j*23,-499]].map(([x,y,z])=>new T.Vector3(dir*x,y,z)))
      const rail=new T.Mesh(new T.TubeGeometry(path,80,j===1?3.4:1,10,false),j===1?chrome:strip)
      bed.add(rail)
    }
  }
  const composer=new EffectComposer(renderer,new T.WebGLRenderTarget(width,height,{type:T.HalfFloatType,samples:0}))
  composer.addPass(new RenderPass(scene,camera))
  composer.addPass(new UnrealBloomPass(new T.Vector2(width,height),.18,.25,1.06))
  composer.addPass(new OutputPass())
  return t=>{
    time.value=t
    let pulse=0
    for(const n of notes)if(t*1000>=n.onMs)pulse+=Math.exp((n.onMs-t*1000)/185)*n.velocity
    beat.value=Math.min(pulse,1.24)
    crystal.scale.setScalar(.96+.14*beat.value)
    core.position.y=61+3*Math.sin(t*1.3)
    loops.forEach((m,i)=>m.rotation.set(-1.26+i*.24,.19*Math.cos(.27*t+i),t*(i?-.7:.65)))
    composer.render(0)
  }
}




