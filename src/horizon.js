import * as T from 'three'

// A shallow curved curtain of moving dust. It sits behind the falling score.
export function horizon(scene,noise,time,beat,intensity,hues){
  if(intensity===0)return
  const palette={left:{value:new T.Color(hues.id?hues.left:0x08aaff)},right:{value:new T.Color(hues.id?hues.right:0xae59ff)}}
  const cloth=new T.PlaneGeometry(1860,1080,96,1)
  const v=cloth.attributes.position
  for(let i=0;i<v.count;i++){
    const x=v.getX(i)
    v.setZ(i,-.00033*x*x)
  }
  const nebula=new T.Mesh(cloth,new T.ShaderMaterial({
    uniforms:{time,beat,...palette,level:{value:intensity}},transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`varying vec2 p;
      void main(){p=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:noise+`
      varying vec2 p;uniform float time,beat,level;uniform vec3 left,right;
      void main(){
        vec2 uv=p/400.;
        float x=uv.x;
        float wave=.084*sin(4.*x+sin(time))+.063*cos(6.*x-.8*cos(time))+.18*x*x;
        float y=uv.y-wave;
        vec3 cyan=left,pink=right;
        vec3 shade=mix(cyan,pink,smoothstep(-.86,.86,x));
        float ridge=fbm(vec2(3.6*x+.7*cos(time),3.5*uv.y+.7*sin(time)))*1.55;
        float dust=pow(ridge,4.);
        float d=abs(y-.07*ridge);
        vec3 rgb=shade*(dust*.14+.045)*exp(-d*6.);
        float veil=pow(noise(vec2(102.*x+1.9*y-1.15*sin(time),cos(time)*.4)),4.);
        rgb+=shade*veil*exp(-d*9.)*.052;
        for(int i=0;i<8;i++){
          float j=float(i)*.45;
          float h=.044*sin(6.*x+j+.8*sin(time))+.048*cos(3.*x-j-.7*cos(time));
          float dist=abs(y-h-ridge*.036);
          float thread=exp(-dist*163.)*.073+px(dist,.0001)*.067;
          rgb+=mix(shade,vec3(.9,.57,.26),.45*pow(.5+.5*sin(6.*x+j+sin(time)),6.))*thread;
        }
        rgb*=(.56+.31*beat)*level*(1.-smoothstep(.27,.62,abs(y)));
        gl_FragColor=vec4(rgb,1.);
      }`
  }))
  nebula.rotation.x=-1.04
  nebula.position.set(616,70,-348)
  scene.add(nebula)
  const pos=[],param=[]
  const random=i=>Math.abs(Math.sin(36.1*i+6.28)*18317.43)%1
  for(let i=0;i<Math.round(4600*intensity);i++){
    const x=(random(i*5)-.5)*1440
    const w=random(i*5+1)
    pos.push(x,(random(i*5+2)-.5)*(12+220*w**3),-x*x*.00033+(random(i*5+3)-.5)*50)
    param.push(w,random(i*5+4))
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  g.setAttribute('seed',new T.Float32BufferAttribute(param,2))
  const dust=new T.Points(g,new T.ShaderMaterial({
    transparent:true,blending:T.AdditiveBlending,depthWrite:false,uniforms:{time,beat,...palette,level:{value:intensity}},
    vertexShader:`
    attribute vec2 seed;uniform float time,beat,level;uniform vec3 left,right;
    varying vec3 tint;
    void main(){
      float x=(position.x+14.*cos(time+6.28*seed.x))/400.;
      float wave=.084*sin(4.*x+sin(time))+.063*cos(6.*x-.8*cos(time))+.18*x*x;
      vec4 view=modelViewMatrix*vec4(x*400.,position.y+400.*wave+16.+9.*sin(seed.y*23.+time),position.z,1.);
      gl_Position=projectionMatrix*view;
      float blink=pow(.5+.5*cos(seed.y*71.+time*(1.+floor(seed.x*3.))),6.);
      gl_PointSize=(1.05+seed.y*1.9+blink*5.*pow(seed.x,8.))*1340./-view.z;
      tint=mix(left,right,smoothstep(-.8,.8,x));
      tint=mix(tint,vec3(1.,.68,.32),step(.79,seed.y))*(.16+blink*1.4)*(.62+beat*.25)*level;
    }`,
    fragmentShader:`
    varying vec3 tint;
    void main(){
      vec2 st=2.*gl_PointCoord-1.;
      gl_FragColor=vec4(tint,exp(-4.*dot(st,st)));
    }`
  }))
  dust.position.copy(nebula.position)
  dust.rotation.copy(nebula.rotation)
  scene.add(dust)
}
