import * as THREE from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

const vertexShader = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }';

// Shafts of light: bright sky smeared away from the sun, so ridges and trees cut into it.
export const raysPass = () => new ShaderPass(new THREE.ShaderMaterial({ vertexShader,
  uniforms: { tDiffuse: { value: null }, uSun: { value: new THREE.Vector2(.5, .5) }, uAmount: { value: .2 } },
  fragmentShader: `varying vec2 vUv; uniform sampler2D tDiffuse; uniform vec2 uSun; uniform float uAmount;
    void main(){ vec4 base=texture2D(tDiffuse,vUv); vec2 d=(uSun-vUv)*.9/18.;
      float j=fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584)))), w=1.; vec2 p=vUv+d*j; vec3 s=vec3(0.);
      for(int i=0;i<18;i++){ vec3 c=texture2D(tDiffuse,clamp(p,.001,.999)).rgb; float l=dot(c,vec3(.3,.5,.2));
        s+=c*smoothstep(.5,1.1,l)*w; w*=.93; p+=d; }
      float reach=1.-smoothstep(.0,1.15,length((uSun-vUv)*vec2(1.6,1.)));
      gl_FragColor=vec4(base.rgb+min(s/12.,vec3(1.2))*vec3(1.,.8,.56)*uAmount*reach,1.); }` }));

// Last pass, in display colours: scene change, vignette, fine grain.
export const finishPass = () => new ShaderPass(new THREE.ShaderMaterial({ vertexShader,
  uniforms: { tDiffuse: { value: null }, uPrev: { value: null }, uMix: { value: 1 }, uTint: { value: new THREE.Color() }, uTime: { value: 0 }, uAspect: { value: 1.78 }, uNoise: { value: null } },
  fragmentShader: `varying vec2 vUv; uniform sampler2D tDiffuse,uPrev,uNoise; uniform float uMix,uTime,uAspect; uniform vec3 uTint;
    float n(vec2 p,float blur){ return texture2D(uNoise,p,blur).r; }   // blur picks a softer copy of the noise
    void main(){ vec2 q=vUv-.5; vec3 c;
      if(uMix>=1.) c=texture2D(tDiffuse,vUv).rgb;
      else {
        // You walk forward through a bank of mist: the old view swells past, the new one settles.
        float m=uMix, e=m*m*(3.-2.*m); vec2 a=q*vec2(uAspect,1.);
        float cloud=n(a*.075+vec2(m*.03,0.),3.)*.66+n(a*.19-vec2(0.,m*.05)+.3,2.)*.34;
        vec2 warp=(vec2(n(a*.05+.1,5.),n(a*.05+.6,5.))-.5)*.07*sin(e*3.1416);
        vec3 A=texture2D(uPrev,.5+q/(1.+e*.55)+warp).rgb, B=texture2D(tDiffuse,.5+q*(1.-.16*(1.-e))+warp).rgb;
        float field=length(a)*.42+cloud*1.05, front=e*1.95-.42;
        float open=smoothstep(.2,-.2,field-front);
        float mist=exp(-pow((field-front)/.3,2.))*smoothstep(0.,.12,m)*smoothstep(1.,.86,m);
        c=mix(mix(A,B,open),uTint*(.72+.45*cloud),clamp(mist*1.05,0.,.96));
      }
      c=mix(c,c*c*(3.-2.*c),.32); c=max(mix(vec3(dot(c,vec3(.3,.59,.11))),c,1.2),0.);   // gentle contrast and colour
      c*=1.-.24*smoothstep(.35,.95,length(q*vec2(1.25,1.1)));
      float g=fract(sin(dot(gl_FragCoord.xy+fract(uTime)*91.7,vec2(12.9898,78.233)))*43758.5453)-.5;
      gl_FragColor=vec4(c+g*.022,1.); }` }));
