import * as T from 'three'
import {horizon} from './horizon'
export const noise=`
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
export function orbit(scene,aspect,loop){
  const time={value:0},beat={value:0}
  const sky=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    depthTest:false,depthWrite:false,uniforms:{time,beat,aspect:{value:aspect}},
    vertexShader:`varying vec2 v;
    void main(){v=uv;gl_Position=vec4(position.xy,1.,1.);}`,
    fragmentShader:noise+`
    varying vec2 v;
    uniform float time,beat,aspect;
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
      vec2 p=(v-.5)*vec2(aspect,1.);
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
      vec3 glow=col*field*(.071+beat*.065);
      gl_FragColor=vec4(glow,1.);
    }`
  }))
  rings.position.set(613,210,-510)
  rings.rotation.x=-1.04
  scene.add(rings)
  horizon(scene,noise,time,beat)
  return (t,pulse)=>{
    // A single shared oscillation keeps the sky, horizon and their dust in phase.
    time.value=loop?Math.sin(t*Math.PI/10)*10/Math.PI:t
    beat.value=pulse
  }
}
