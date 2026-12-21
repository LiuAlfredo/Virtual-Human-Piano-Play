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

export function orbit(scene,loop,seconds,intensity,hues){
  const time={value:0},beat={value:0}
  horizon(scene,noise,time,beat,intensity,hues)
  return (t,music)=>{
    time.value=loop?t/seconds*2*Math.PI:t*.27
    beat.value=.28*music.swell+intensity*(.24*music.chord+.36*music.run+.12*music.high)
  }
}