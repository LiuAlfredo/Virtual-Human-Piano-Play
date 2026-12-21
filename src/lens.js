import * as T from 'three'
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js'
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js'
import {ShaderPass} from 'three/addons/postprocessing/ShaderPass.js'
import {OutputPass} from 'three/addons/postprocessing/OutputPass.js'
import {UnrealBloomPass} from 'three/addons/postprocessing/UnrealBloomPass.js'

export function lens(renderer,scene,camera,width,height,space,hands,background){
  const target=new T.WebGLRenderTarget(width,height,{
    type:T.HalfFloatType,depthTexture:new T.DepthTexture(width,height),samples:4
  })
  const composer=new EffectComposer(renderer,target)
  // Only the geometry pass needs MSAA. Bloom blends into a single-sample buffer.
  composer.writeBuffer.samples=0
  composer.writeBuffer.depthTexture=null
  composer.writeBuffer.depthBuffer=false
  composer.addPass(new RenderPass(scene,camera))
  // Reuse the spare HDR buffer for the glass, keeping the piano's depth for occlusion.
  renderer.initRenderTarget(composer.writeBuffer)
  const glass=new RenderPass(hands,camera)
  glass.clear=false
  composer.addPass(glass)
  hands.onBeforeRender=()=>{
    background.value=composer.writeBuffer.texture
    renderer.copyTextureToTexture(composer.readBuffer.texture,background.value)
    renderer.setRenderTarget(composer.readBuffer)
  }
  // Gather a disc in linear light. Reject nearer silhouettes when blurring the background.
  const bokeh=new ShaderPass({
    uniforms:{tDiffuse:{value:null},depthMap:{value:null},texel:{value:new T.Vector2(1/width,1/height)},
      focus:{value:1},aperture:{value:1},near:{value:camera.near},far:{value:camera.far}},
    vertexShader:`varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader:`uniform sampler2D tDiffuse,depthMap;
      uniform vec2 texel;
      uniform float focus,aperture,near,far;
      varying vec2 v;
      float coc(vec2 uv){
        float d=texture2D(depthMap,uv).x;
        float invDepth=mix(1./near,1./far,d);
        return clamp((1.-focus*invDepth)*aperture,-16.,16.);
      }
      void main(){
        float c=coc(v);
        vec3 rgb=texture2D(tDiffuse,v).rgb;
        if(abs(c)>.52){
          vec2 dir=vec2(1.,0.);
          float sum=1.;
          for(int i=0;i<40;i++){
            dir=mat2(-.737369,.67549,-.67549,-.737369)*dir;
            vec2 q=v+dir*sqrt((float(i)+.5)/40.)*c*texel;
            float w=smoothstep(-2.,0.,coc(q)-c);
            rgb+=w*texture2D(tDiffuse,q).rgb;
            sum+=w;
          }
          rgb/=sum;
        }
        // Keep a single non-finite HDR sample from contaminating the bloom pyramid.
        gl_FragColor=vec4(any(isnan(rgb))?vec3(0.):clamp(rgb,0.,24.),1.);
      }`
  })
  composer.addPass(bokeh)
  composer.addPass(new UnrealBloomPass(new T.Vector2(width,height),space?.18:.14,.32,.99))
  composer.addPass(new OutputPass())
  return ()=>{
    bokeh.uniforms.depthMap.value=composer.readBuffer.depthTexture
    bokeh.uniforms.focus.value=camera.focus
    bokeh.uniforms.aperture.value=T.MathUtils.lerp(33,1.05,camera.userData.lift)*height/1440
    composer.render(0)
  }
}
