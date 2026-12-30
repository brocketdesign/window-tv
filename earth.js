// Earth from orbit. Everything is in Earth radii, seen from a point fixed above a turning planet.
// Land, cities and clouds are painted once into two repeating maps; the air is computed per pixel.
import * as THREE from 'three';
import { shared } from './shared.js';
import { paintTexture } from './light.js';

const ALT = 1.35, H = .0042, BETA = [.022, .055, .142].map(v => v / H), OZONE = [.012, .034, .002].map(v => v / H);
const HORIZON = Math.asin(1 / ALT);                                   // angle between straight down and the edge of the planet
const roll = -.15, tilt = .765, V = (x, y, z) => new THREE.Vector3(x, y, z), vec = v => `vec3(${v.toArray().map(n => n.toFixed(6))})`;
export const DOWN = V(0, -Math.sin(tilt), -Math.cos(tilt)).applyAxisAngle(V(0, 0, 1), roll), UP = DOWN.clone().negate();
const flat = v => v.addScaledVector(UP, -v.dot(UP)).normalize();
const AHEAD = flat(V(.35, 0, -1)), SIDE = UP.clone().cross(AHEAD);

// ---- where the sun is during one orbit --------------------------------------
const RISE = DOWN.clone().multiplyScalar(Math.cos(HORIZON)).addScaledVector(flat(V(.16, 0, -1)), Math.sin(HORIZON));
const AXIS = RISE.clone().cross(V(.6, .75, .3)).normalize();
const KEYS = [[0, -10], [22, 4.5], [56, 34], [130, 145], [178, 255], [196, 268], [250, 335], [264, 349]];   // seconds, degrees past sunrise
export const ORBIT = KEYS.at(-1)[0];
export function sunAt(t, out) {
  t %= ORBIT; let i = 1; while (KEYS[i][0] < t) i++;
  const [a, x] = KEYS[i - 1], [b, y] = KEYS[i];
  return out.copy(RISE).applyAxisAngle(AXIS, (x + (y - x) * (t - a) / (b - a)) * Math.PI / 180);
}
// Colour of the sunlight that reaches the station: it reddens, then dies, as the sun sinks into the air.
export function sunlightAt(dir, out) {
  const mu = dir.dot(UP); if (mu > 0) return out.setRGB(1, 1, 1);
  const s = [0, 0, 0];
  for (let k = -2; k <= 2; k++) { const r = ALT * Math.sin(Math.acos(mu) + k * .0022), h = Math.max(r - 1, -.02);     // the sun is a disc, not a point
    if (r < 1) continue; const od = H * Math.exp(-h / H) * 2 * Math.sqrt(1.5708 * r / H);
    for (let c = 0; c < 3; c++) s[c] += Math.exp(-od * (BETA[c] + OZONE[c])) / 5; }
  return out.setRGB(...s);
}

export function buildEarth(renderer, uniforms) {
  const land = paintTexture(renderer, 4096, `
    vec2 w=vec2(fb(u*5.+2.3,vec2(5.)),fb(u*5.+7.1,vec2(5.)))-.5, w2=vec2(fb(u*24.+3.3,vec2(24.)),fb(u*24.+8.1,vec2(24.)))-.5, q=u+w*.17+w2*.014;
    float c=fb(q*4.+1.,vec2(4.))+(fb(q*180.,vec2(180.))-.49)*.03;
    float r1=1.-abs(fb(q*9.+4.,vec2(9.))*2.-.98)*2.4, r2=1.-abs(fb(q*34.,vec2(34.))*2.-.98)*2.2, r3=1.-abs(fb(q*150.,vec2(150.))*2.-.98)*2.;
    float range=smoothstep(.35,.95,r1), rel=range*(.45+.35*r2+.3*r3)+.16*r3+.08*r2;
    float wet=fb(u*6.+w*1.2+3.,vec2(6.)), on=smoothstep(.480,.490,c), coast=on*smoothstep(.57,.482,c);
    float pop=smoothstep(.43,.62,fb(u*8.+5.,vec2(8.))+coast*.10)*smoothstep(.36,.5,wet)*on*(1.-range*.8);
    vec3 A=cell(q*46.,vec2(46.)), B=cell(q*170.,vec2(170.)), C=cell(q*560.,vec2(560.)); float grain=fb(u*900.,vec2(900.));
    float metro=exp(-A.x*A.x*26.)*pow(A.z,2.5)*1.5*(.25+1.1*smoothstep(.4,.62,grain)), town=exp(-B.x*B.x*30.)*pow(B.z,3.)*.9, village=exp(-C.x*C.x*16.)*pow(C.z,4.)*.42;
    float road=(smoothstep(.022,.0,A.y)*.10+smoothstep(.045,.0,B.y)*.05)*(.3+smoothstep(.45,.6,grain));
    o=vec4((c-.483)*5.+.5,wet,rel,sqrt(clamp((metro+town+village+road)*pop,0.,1.)));`);
  const sky = paintTexture(renderer, 4096, `
    vec2 p=u; float arms=0.;
    for(int i=0;i<5;i++){ vec2 c=i==0?vec2(.23,.31):i==1?vec2(.71,.64):i==2?vec2(.42,.83):i==3?vec2(.90,.15):vec2(.55,.12); float s=i==1?.085:.05+.012*float(i), turn=i==2||i==4?-1.:1.;
      vec2 d=u-c; d-=floor(d+.5); float r=length(d)/s, a=turn*6.5*exp(-r*r*.55); p+=vec2(d.x*cos(a)-d.y*sin(a),d.x*sin(a)+d.y*cos(a))-d;
      float sp=.5+.5*cos(2.*atan(d.y,d.x)*turn+7.5*log(r+.12)); arms+=exp(-r*r*.9)*(sp*1.15-.12)*smoothstep(.02,.10,r); }
    vec2 w=vec2(fb(p*4.+1.3,vec2(4.)),fb(p*4.+6.7,vec2(4.)))-.5, w2=vec2(fb(p*18.+1.3,vec2(18.)),fb(p*18.+6.7,vec2(18.)))-.5, q=p+w*.26+w2*.028;
    float big=fb(q*5.,vec2(5.)), mid=fb(q*40.+2.,vec2(40.)), fine=fb(u*230.+w2*4.,vec2(230.));
    float tex=fb(q*150.,vec2(150.))-.49, thick=smoothstep(.47,.86,big+(mid-.49)*.62+tex*.34+(fine-.49)*.30+arms*.26);
    float patchy=smoothstep(.44,.6,fb(u*7.+w+9.,vec2(7.))), popcorn=smoothstep(.50,.70,fb(u*520.+w2*3.,vec2(520.))*.62+fb(u*110.,vec2(110.))*.40)*patchy;
    vec2 k=p+w*.4; float cirrus=smoothstep(.46,.8,fb(vec2(k.x*7.+k.y*7.,k.y*42.),vec2(7.,42.)*1.)*.6+fb(k*11.,vec2(11.))*.45);
    k=u; cirrus*=smoothstep(.40,.6,fb(u*5.+2.,vec2(5.))); o=vec4(thick,popcorn,min(cirrus,1.),mid);`);
  for (const t of [land, sky]) t.anisotropy = 16;

  const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { ...shared, ...uniforms, uLand: { value: land }, uSky: { value: sky } },
    vertexShader: 'varying vec3 vP; void main(){ vP=position+cameraPosition; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }',
    fragmentShader: `varying vec3 vP; uniform float uTime,uNight,uDrift; uniform vec3 uSun; uniform sampler2D uLand,uSky,uNoise,uFbm;
    const float H=${H}, TOP=1.034; const vec3 BR=vec3(${BETA.map(v => v.toFixed(3))}), BO=vec3(${OZONE.map(v => v.toFixed(3))}), UP=${vec(UP)}, AHEAD=${vec(AHEAD)}, SIDE=${vec(SIDE)};
    float h1(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
    float h3(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
    float mass(float x, float mu){ float c=sqrt(1.5708*x), a=c/((c-1.)*abs(mu)+1.); if(mu>=0.) return a;       // air between a point and space
      float x0=sqrt(max(1.-mu*mu,0.))*x; return 2.*sqrt(1.5708*x0)*exp(min(x-x0,60.))-a; }
    vec3 sunThrough(vec3 p){ float r=length(p); float od=H*exp(-(r-1.)/H)*mass(r/H,dot(p,uSun)/r); return exp(-od*(BR+BO+1.5)); }
    vec3 scatter(vec3 ro, vec3 rd, float t0, float t1, float tc, bool hit, out vec3 T){
      float mu=dot(rd,uSun), pR=.0597*(1.+mu*mu), g=.80, pM=.0796*(1.-g*g)/pow(1.+g*g-2.*g*mu,1.5); vec3 sum=vec3(0.), tau=vec3(0.); const float N=16.; float a=t0;
      for(float i=1.;i<=N;i++){ float k=i/N, s=2.*k-1., b=hit?t1-(1.-k)*(1.-k)*(t1-t0):tc+s*abs(s)*(t1-t0)*.5; vec3 p=ro+rd*(a+b)*.5; float h=max(length(p)-1.,0.), d=b-a, dR=exp(-h/H), dM=exp(-h/.0017);
        vec3 dt=(BR+BO)*dR*d+vec3(7.)*dM*d; sum+=exp(-tau-dt*.5)*sunThrough(p)*(BR*pR*dR+vec3(6.)*pM*dM+BR*.018*dR)*d; tau+=dt; a=b; }
      T=exp(-tau); return sum*8.5; }
    vec2 chart(vec3 p){ return vec2(atan(dot(p,AHEAD),dot(p,UP)),.5*log((1.+dot(p,SIDE))/(1.-dot(p,SIDE))))/2.0944; }
    vec3 stars(vec3 d){ vec3 c=vec3(0.);
      for(int k=0;k<2;k++){ float s=k==0?95.:210.; vec3 q=d*s, id=floor(q), f=fract(q)-.5; float h=h3(id+float(k)*17.); if(h>.93){ vec3 o=(vec3(h3(id+3.),h3(id+7.),h3(id+11.))-.5)*.6; float r=length(cross(f-o,d)); float b=pow((h-.93)/.07,7.)*2.6+.3;
          c+=mix(vec3(1.,.78,.55),vec3(.65,.8,1.),h3(id+5.))*b*exp(-r*r*(k==0?1100.:330.)); } }
      vec3 ax=normalize(vec3(.75,.5,.25)); float band=dot(d,ax); vec2 q=vec2(atan(d.z,d.x)*1.4,band*2.2); float cl=texture2D(uFbm,q*.11).r, du=texture2D(uFbm,q*.23+.4).r;
      return c+vec3(.055,.06,.085)*exp(-band*band*26.)*smoothstep(.25,.75,cl)*(1.-.85*smoothstep(.45,.65,du)*exp(-band*band*160.)); }
    vec3 ground(vec3 p, vec3 rd, vec2 uv){ float mu=dot(p,uSun);
      vec2 st=vec2(dot(uSun,AHEAD),dot(uSun,SIDE))-mu*vec2(dot(p,AHEAD),dot(p,SIDE)); st/=max(length(st),.05);                 // direction of the sun over the ground
      float low=clamp(.16/max(mu,.02),.35,3.2);                                                                              // low sun, long shadows
      vec4 g=texture2D(uLand,uv); float d1=texture2D(uFbm,uv*41.).r-.47, d2=texture2D(uFbm,uv*163.).r-.47, f=g.r+d2*.02;
      float isLand=smoothstep(.497,.503+fwidth(f),f), tall=g.b+d1*.12+d2*.16, wet=g.g+d1*.16;
      float slope=tall-texture2D(uLand,uv+st*.0011).b-(texture2D(uFbm,(uv+st*.0007)*41.).r-.47)*.12-(texture2D(uFbm,(uv+st*.0004)*163.).r-.47)*.16;
      vec3 soil=mix(vec3(.40,.25,.13),vec3(.50,.37,.22),clamp(d1*2.+.5,0.,1.)), grass=mix(vec3(.13,.13,.055),vec3(.025,.060,.022),smoothstep(.46,.62,wet));
      vec3 a=mix(soil,grass,smoothstep(.40,.50,wet)); a=mix(a,vec3(.20,.15,.11),smoothstep(.55,.9,tall)*.7); a=mix(a,vec3(.8,.84,.9),smoothstep(.93,1.08,tall+abs(dot(p,SIDE))*.35)); a*=.85+d2*.9;
      vec3 sea=mix(vec3(.004,.016,.045),vec3(.012,.10,.13),smoothstep(.30,.5,f)*smoothstep(.3,.7,texture2D(uFbm,uv*9.).r)*.8);
      vec4 c=texture2D(uSky,uv+vec2(uTime*.00002,0.)); float cd=(d1*.6+d2*.8);
      float thick=clamp(c.r+cd*c.r*(1.-c.r)*3.,0.,1.), pop=smoothstep(.18,.85,c.g*.85+(d2*1.1+d1*.8)*step(.02,c.g))*.92, veil=c.b*.38*(1.+d1), cover=1.-(1.-thick)*(1.-pop)*(1.-veil);
      vec2 so=st*.0016*low; vec4 cs=texture2D(uSky,uv+so); float shade=1.-.62*max(cs.r,cs.g*.8);
      vec4 cn=texture2D(uSky,uv+st*.0009*low), cf=texture2D(uSky,uv+st*.0030*low); float relief=(thick+pop*.6)-(cn.r+cn.g*.6)-(texture2D(uFbm,(uv+st*.0006)*41.).r-.47)*.5*c.r, rf=c.r-cf.r;
      vec3 S=sunThrough(p*1.0015)*3.3, amb=vec3(.10,.17,.30)*smoothstep(-.12,.35,mu)*.8; float lit=smoothstep(-.03,.10,mu)*max(mu,.0)+.025*smoothstep(-.03,.03,mu);
      vec3 V=-rd, hv=normalize(V+uSun); float nh=max(dot(p,hv),0.), fres=.02+.98*pow(1.-max(dot(V,hv),0.),5.);
      vec3 base=mix(sea,a,isLand)*(S*lit*mix(1.,clamp(1.+slope*3.6*low,.15,2.2),isLand)*shade+amb);
      float ruff=.0035+.010*texture2D(uFbm,uv*13.).r, k2=nh*nh; float D=exp((k2-1.)/(k2*ruff*2.4))/(ruff*2.4*k2*k2*3.1416);
      base+=(1.-isLand)*S*min(D*fres*.24/max(4.*max(dot(p,V),.06),.24),9.)*smoothstep(-.02,.05,mu)*shade;                    // the sun's track on the sea
      vec3 cloud=vec3(.80,.82,.86)*(S*(lit*.54+.05*smoothstep(-.05,.05,mu))*clamp(1.+relief*1.9*sqrt(low)+rf*.8*sqrt(low),.25,1.6)+amb*1.25);
      vec3 col=mix(base,cloud,cover);
      float dark=1.-smoothstep(-.16,.0,mu); vec2 sc=uv*4096.; float tw=.8+.2*texture2D(uNoise,uv*40.+uTime*.05).r;
      vec3 city=mix(vec3(1.,.46,.13),vec3(1.,.80,.52),smoothstep(.45,.95,g.a))*g.a*g.a*3.4*tw*(.35+1.3*smoothstep(-.12,.2,d2));
      col+=dark*(city*pow(1.-thick,2.)*(1.-.5*pop)*isLand+city*thick*.02+vec3(.010,.016,.030)*(cover*.9+.12)*(1.+relief*1.4));
      vec2 cell=floor(uv*46.); float tick=floor(uTime*1.3+h1(cell)*9.), storm=step(.972,h1(cell+tick*.37))*step(.5,texture2D(uSky,(cell+.5)/46.).r);     // lightning inside big clouds
      vec2 lp=fract(uv*46.)-.5; col+=dark*storm*thick*vec3(.55,.65,1.)*2.6*exp(-dot(lp,lp)*26.)*step(.5,h1(vec2(floor(uTime*17.),tick)));
      return col; }
    vec3 aurora(vec3 ro, vec3 rd, float tEnd){ vec3 c=vec3(0.); float b=dot(ro,rd), cc=dot(ro,ro);
      float jt=fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584)))+fract(uTime*7.3)); for(float k=0.;k<24.;k++){ float i=(k+jt)*.585, h=.013+i*.0024, r=1.+h, q=b*b-cc+r*r; if(q<0.) continue; q=sqrt(q);
        for(float s=-1.;s<2.;s+=2.){ float t=-b+s*q; if(t<0.||t>tEnd) continue; vec3 p=(ro+rd*t)/r; vec2 u=vec2(dot(p,AHEAD),dot(p,SIDE)); float dd=dot(u,normalize(vec2(1.,-.55)))-.50; if(abs(dd)>.2) continue;
          float al=dot(u,normalize(vec2(.55,1.))), wv=texture2D(uFbm,vec2(al*.55+uTime*.0016,uTime*.0009)).r-.47, wv2=texture2D(uFbm,vec2(al*1.7-uTime*.003,.4+uTime*.002)).r-.47;
          float x=dd+wv*.34+wv2*.06, rays=.35+1.2*smoothstep(.35,.75,texture2D(uNoise,vec2(al*5.+wv2*2.,uTime*.012)).r);
          float line=exp(-x*x*9000.)+.55*exp(-(x-.05)*(x-.05)*5200.)*smoothstep(-.1,.1,wv2)+.10*exp(-x*x*500.);
          c+=line*rays*mix(vec3(.10,1.,.42),vec3(.75,.12,.55),smoothstep(3.,12.,i))*exp(-i*.20)*smoothstep(.2,.12,abs(dd)); } }
      return c*.17; }
    void main(){ vec3 rd=normalize(vP-cameraPosition), ro=UP*${ALT.toFixed(3)}; float b=dot(ro,rd); vec3 cp=ro-rd*b; float r2=dot(cp,cp), r=sqrt(r2), tc=-b; vec3 c=vec3(0.), T=vec3(1.), A=vec3(0.);
      bool hit=r<1.&&tc>0.; float tEnd=1e3;
      if(tc>0.&&r<TOP){ float L=sqrt(TOP*TOP-r2), t0=tc-L, t1=tc+L; if(hit) t1=tEnd=tc-sqrt(1.-r2); A=scatter(ro,rd,t0,t1,tc,hit,T); }
      vec3 gp=normalize(hit?ro+rd*tEnd:cp); vec2 uv=chart(gp)+vec2(uDrift,0.);      // worked out for every pixel, so the edge stays clean
      if(hit) c=ground(gp,rd,uv); else {
        c=stars(rd)*(.12+1.05*uNight); float ca=dot(rd,uSun), an=sqrt(max(2.-2.*ca,0.));
        c+=(vec3(13.,12.,10.5)*smoothstep(.0135,.0115,an)+vec3(1.,.9,.75)*(.55*exp(-an*46.)+.035*exp(-an*8.))); }
      c=c*T+A;
      if(!hit&&r<1.05) c+=uNight*(vec3(.16,.42,.13)*.10*exp(-pow((r-1.0165)/.0020,2.))+vec3(.02,.05,.06)*.4*exp(-(r-1.)/.006));   // night airglow
      if(uNight>.02&&tc>0.&&r<1.05) c+=uNight*aurora(ro,rd,tEnd);
      c+=(h1(gl_FragCoord.xy)-.5)*.0016; gl_FragColor=vec4(max(c,0.),1.); }` });
  const o = new THREE.Mesh(new THREE.SphereGeometry(500, 48, 24), m); o.frustumCulled = false; o.renderOrder = 5;   // after the station, so hidden sky is skipped
  return o;
}
