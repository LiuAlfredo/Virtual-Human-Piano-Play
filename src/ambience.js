import * as T from 'three'
import {noise} from './orbit'

// All skies share the same 20 s phase, but compile just the selected atmosphere.
const skies={
  sakura:`
    float trail=.78+.07*sin(7.*p.x+angle)+.035*sin(10.*p.x-angle);
    float haze=exp(-9.*abs(p.y-trail+.07*cloud));
    rgb+=mix(leftHue,rightHue,cloud)*haze*(.16+.29*cloud*cloud);
    for(int i=0;i<5;i++){
      float d=p.y-trail-.048*cos(p.x*9.+angle+float(i)*.38);
      rgb+=rightHue*exp(-abs(d)*300.)*.075;
    }`,
  ocean:`
    vec2 q=vec2(p.x/(1.75-p.y),p.y);
    float rays=fbm(vec2(q.x*13.+.12*drift.x,q.y*.43));
    float ripple=sin(23.*p.x+10.*cloud+angle*2.)+sin(38.*q.y+8.*cloud-angle*3.);
    rgb+=mix(leftHue,rightHue,p.y)*pow(p.y,3.)*(.1+.9*pow(rays,3.));
    rgb+=rightHue*exp(-abs(ripple)*4.)*.26*smoothstep(.74,1.,p.y);`,
  flame:`
    vec2 q=p*vec2(6.,3.);
    float plume=fbm(q+vec2(.42*drift.x,.65*drift.y)-cloud*2.5);
    float heat=1.-smoothstep(.55,.95,p.y+.21-.4*plume);
    rgb+=mix(leftHue,rightHue,heat*heat)*heat*plume*(.33+.24*beat);
    rgb+=rightHue*.21*exp(-abs(p.y-.44-.42*plume)*90.);`,
  ice:`
    float curtain=p.y-.81-.045*sin(p.x*8.+angle)-.102*sin(12.*p.x-angle);
    float frost=fbm(vec2(p.x*36.+p.y*3.+drift.x,p.y*.65));
    rgb+=mix(leftHue,rightHue,frost)*exp(-11.*abs(curtain))*(.04+.68*frost*frost);
    rgb+=leftHue*exp(-abs(curtain+.025*frost)*180.)*.27;`,
  moon:`
    vec2 d=p-vec2(aspect<1.?.025:aspect*.26,.738);
    float r=length(d);
    float halo=exp(-r*13.);
    float mask=1.-smoothstep(.047,.049,r);
    float spots=fbm(d*38.);
    rgb+=rightHue*(halo*.18+mask*(1.21-1.07*spots));
    float ripples=noise(vec2(d.x*48.+drift.x,d.y*309.+drift.y));
    rgb+=rightHue*exp(-abs(d.x+(.5-ripples)*.24)*25.)*
       smoothstep(.2,.95,ripples)*(1.-smoothstep(.62,.661,p.y))*.55;
    rgb+=leftHue*.15*exp(-abs(p.y-.69-.028*cloud)*67.);`,
  storm:`
    rgb+=mix(leftHue,rightHue,cloud)*.52*cloud*cloud;
    for(int i=0;i<2;i++){
      float side=i==0?-1.:1.;
      vec2 q=vec2(31.*p.y,.45*drift.x+side);
      float path=side*(.26*aspect+.12*(p.y-.65))+.19*(fbm(q)-.5);
      float gap=abs(p.x-path);
      float fork=abs(p.x-path+.14*sin(p.y*5.+angle)+.028*noise(q*3.));
      float arc=exp(-gap*480.)+.28*exp(-gap*72.)+.28*exp(-fork*660.);
      rgb+=(vec3(.36,.28,.61)+rightHue)*arc*(.09+swell*swell*.85+beat*.16);
    }`,
  autumn:`
    vec2 d=p-vec2(-aspect*.265,.788);
    float radius=length(d);
    float height=.662+.16*fbm(vec2(p.x*4.,6.));
    float horizon=smoothstep(height,height+.007,p.y);
    rgb+=mix(leftHue,rightHue,cloud)*(.42*exp(-8.*abs(p.y-.71)))*(.18+.82*horizon);
    rgb+=rightHue*horizon*((1.-smoothstep(.055,.056,radius))*.65+exp(-12.*radius)*.24);
    rgb+=leftHue*.19*exp(-abs(p.y-height)*110.);`
}

export function ambience(scene,hues,aspect){
  const uniforms={
    leftHue:{value:new T.Color(hues.left)},rightHue:{value:new T.Color(hues.right)},
    angle:{value:0},beat:{value:0},swell:{value:0},aspect:{value:aspect}
  }
  const sky=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    uniforms,depthTest:false,depthWrite:false,transparent:true,blending:T.AdditiveBlending,
    vertexShader:`varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,1.,1.);}`,
    fragmentShader:noise+`
    varying vec2 v;
    uniform vec3 leftHue,rightHue;
    uniform float angle,beat,swell,aspect;
    void main(){
      vec2 p=vec2((v.x-.5)*aspect,v.y);
      vec2 drift=vec2(cos(angle),sin(angle));
      float cloud=fbm(p*vec2(3.8,7.)+drift*.34);
      vec3 rgb=leftHue*(.013+.098*cloud*cloud);
      ${skies[hues.id]}
      rgb*=mix(.065,1.,smoothstep(.45,.72,p.y))+.44*(1.-smoothstep(.02,.3,p.y));
      gl_FragColor=vec4(rgb*(.88+.43*swell)+vec3(.002,.002,.006),1.);
    }`
  }))
  sky.frustumCulled=false
  sky.renderOrder=-4
  scene.add(sky)
  scatter(scene,hues.id,uniforms)
  return (time,pulse,swell)=>{
    uniforms.angle.value=time*Math.PI/10
    uniforms.beat.value=pulse
    uniforms.swell.value=swell
  }
}

// Motifs are drawn once at high resolution. The GPU rotates a single batch of
// wind-blown petals, bubbles, snowflakes, raindrops or floating embers in 3D.
function motif(id){
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=128
  const g=canvas.getContext('2d')
  g.translate(64,64)
  g.lineCap='round'
  g.lineWidth=3
  g.strokeStyle='#fff'
  if(id==='sakura'||id==='autumn'){
    const spring=id==='sakura'
    const ink=g.createLinearGradient(-50,42,45,-40)
    ink.addColorStop(0,spring?'#eb286d':'#ff3d05')
    ink.addColorStop(.58,spring?'#ffacc8':'#ff992a')
    ink.addColorStop(1,spring?'#fff5ef':'#ffed78')
    g.fillStyle=ink
    g.fill(new Path2D(spring?
      'M-10,57 C-8,30 -58,4 -36,-45 Q-23,-66 0,-39 Q31,-64 40,-34 C51,11 31,44 -10,57Z':
      'M0,-57 L13,-24 25,-31 20,0 49,-25 45,-9 61,-7 35,14 41,23 5,23 3,55 -2,55 -4,23 -43,27 -36,17 -59,-2 -46,-7 -51,-20 -19,-2 -24,-30 -11,-23 Z'))
    g.globalAlpha=.48
    g.lineWidth=1.8
    g.stroke(new Path2D(spring?'M-10,56 Q5,23 14,-26 M-8,52 Q-1,12 -19,-28':
      'M0,49 L0,-40 M0,15 L37,-9 M0,15 L-34,-7'))
  }else if(id==='ocean'){
    const bubble=g.createRadialGradient(0,0,24,0,0,59)
    bubble.addColorStop(0,'#60ceff04')
    bubble.addColorStop(.74,'#1ed8ff29')
    bubble.addColorStop(.98,'#98ffffd0')
    bubble.addColorStop(1,'#98ffff00')
    g.fillStyle=bubble
    g.fillRect(-60,-60,120,120)
    for(const [a,width] of [[3.6,7],[.72,3]]){
      g.beginPath()
      g.lineWidth=width
      g.arc(0,0,46,a,a+.68)
      g.stroke()
    }
  }else if(id==='ice'){
    const arm=new Path2D('M0,0 L0,-57 M-14,-36 L0,-25 14,-36 M-9,-48 L0,-39 9,-48 M-11,-19 L0,-21 11,-19')
    g.lineWidth=5
    g.strokeStyle='#c5f7ff'
    for(let j=0;j<6;j++){g.rotate(Math.PI/3);g.stroke(arm)}
  }else if(id==='storm'){
    const streak=g.createLinearGradient(0,-60,0,60)
    streak.addColorStop(0,'#acbbff00')
    streak.addColorStop(1,'#dac5ff')
    g.fillStyle=streak
    g.fillRect(-2,-60,4,120)
  }else{
    const halo=g.createRadialGradient(0,0,2,0,0,60)
    halo.addColorStop(0,'#ffffda')
    halo.addColorStop(.16,id==='flame'?'#ffb327':'#faff71')
    halo.addColorStop(.45,id==='flame'?'#ff34027d':'#ffdc414f')
    halo.addColorStop(1,'#fce31100')
    g.fillStyle=halo
    g.fillRect(-62,-62,124,124)
  }
  const texture=new T.CanvasTexture(canvas)
  texture.colorSpace=T.SRGBColorSpace
  return texture
}

function scatter(scene,id,uniforms){
  const count=560
  const seeds=Float32Array.from({length:count*4},(_,i)=>Math.abs(Math.sin(i*63.31+92.)*4125.372)%1)
  const g=new T.InstancedBufferGeometry()
  const quad=new T.PlaneGeometry(1,1)
  g.setIndex(quad.index)
  for(const name of ['position','uv'])g.setAttribute(name,quad.getAttribute(name))
  g.setAttribute('seed',new T.InstancedBufferAttribute(seeds,4))
  g.instanceCount=count
  const falling=['sakura','ice','autumn','storm'].includes(id)
  const sprite=new T.Mesh(g,new T.ShaderMaterial({
    uniforms:{...uniforms,art:{value:motif(id)},falling:{value:falling},rain:{value:id==='storm'},fire:{value:id==='flame'}},
    transparent:true,depthWrite:false,blending:falling?T.NormalBlending:T.AdditiveBlending,
    vertexShader:`
      attribute vec4 seed;
      uniform float angle,swell;
      uniform bool falling,rain,fire;
      varying vec2 v;
      varying float intensity;
      void main(){
        float turns=rain?15.:floor(2.+seed.y*3.)*(fire?2.:1.);
        float u=fract(seed.z+angle*turns/6.2831853);
        float spin=seed.x*39.+angle*floor(2.+seed.y*4.);
        float flow=falling?1.-u:u;
        float x=seed.x*1420.-100.+(rain?u*120.:(fire?27.:75.)*sin(spin));
        bool nearKeys=seed.w<.26;
        float y=nearKeys?-610.+flow*540.:12.+flow*720.;
        float z=nearKeys?55.+seed.w*1200.:-190.-(seed.w-.26)*650.;
        vec4 p=modelViewMatrix*vec4(x,y,z,1.);
        float r=rain?.24:fire?.36*sin(spin):spin;
        vec2 size=vec2(.55+.45*abs(cos(1.7*seed.z+angle*3.)),1.);
        if(!falling)size=fire?vec2(.38,1.48):vec2(1.);
        float width=(6.+seed.y*seed.y*24.)*(1.+.15*swell);
        p.xy+=mat2(cos(r),sin(r),-sin(r),cos(r))*position.xy*size*width;
        gl_Position=projectionMatrix*p;
        intensity=(.28+.56*seed.y)*smoothstep(.0,.13,u)*(1.-smoothstep(.83,1.,u))*
          (nearKeys?.46:1.)*(.94+.38*swell);
        v=uv;
      }`,
    fragmentShader:`
      uniform sampler2D art;
      varying vec2 v;
      varying float intensity;
      void main(){
        vec4 c=texture2D(art,v);
        gl_FragColor=vec4(c.rgb,c.a*intensity);
      }`
  }))
  sprite.frustumCulled=false
  sprite.renderOrder=1
  scene.add(sprite)
}
