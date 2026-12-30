'use strict';

// Only the light and the lake are shaded. The photographic plate stays
// stationary behind the transparent canvas, at full display resolution.
class LightField {
  constructor(canvas,redraw) {
    this.canvas=canvas;
    this.redraw=redraw;
    this.ridge=[
      [0,.36],[.07,.395],[.142,.374],[.205,.349],[.25,.351],[.292,.337],
      [.338,.316],[.366,.311],[.385,.364],[.416,.387],[.466,.42],
      [.505,.458],[.566,.443],[.614,.469],[.677,.439],[.706,.444],
      [.741,.414],[.77,.429],[.81,.406],[.83,.361],[.881,.336],
      [.92,.29],[.96,.276],[1,.24]
    ];
    canvas.addEventListener('webglcontextlost',event=>{
      event.preventDefault();
      this.ready=false;
      this.redraw();
    });
    canvas.addEventListener('webglcontextrestored',()=>{
      this.initialize();
      this.redraw();
    });
  }
  heightAt(x) {
    const i=this.ridge.findIndex(point=>point[0]>=x);
    if (i<=0) return this.ridge[i===0?0:this.ridge.length-1][1];
    const [a,h]=this.ridge[i-1], [b,k]=this.ridge[i];
    return h+(k-h)*(x-a)/(b-a);
  }
  initialize() {
    this.tried=true;
    try {
      const gl=this.gl=this.canvas.getContext('webgl2',{
        alpha:true,antialias:false,depth:false,stencil:false,powerPreference:'low-power',
        premultipliedAlpha:true,preserveDrawingBuffer:true
      });
      if (!gl) return;
      const shader=(type,source)=>{
        const s=gl.createShader(type);
        gl.shaderSource(s,source);gl.compileShader(s);
        if (!gl.getShaderParameter(s,gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
        return s;
      };
      const p=this.program=gl.createProgram();
      for (const [type,src] of [[gl.VERTEX_SHADER,lightVertex],[gl.FRAGMENT_SHADER,lightFragment]]) {
        const s=shader(type,src);
        gl.attachShader(p,s);
        gl.deleteShader(s);
      }
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      gl.useProgram(p);
      this.uniforms={};
      for(const key of ['frame','night','clock','touchWave']) this.uniforms[key]=gl.getUniformLocation(p,key);
      // R contains repeatable wind turbulence. G encodes a mountain silhouette
      // so that even tall columns of light disappear behind the snowy ridges.
      const pixels=new Uint8Array(256*256*2);
      let seed=8319;
      for(let i=0;i<256*256;i++){
        seed=(Math.imul(seed,1664525)+1013904223)>>>0;
        pixels[i*2]=seed>>>24;
        pixels[i*2+1]=Math.round(255*this.heightAt((i%256)/255));
      }
      gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RG8,256,256,0,gl.RG,gl.UNSIGNED_BYTE,pixels);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
      this.ready=true;
    } catch (e) {
      this.ready=false;
      console.warn('Упрощённое освещение',e.message);
    }
  }
  fit(w,h,mode) {
    this.mode=mode;
    const size=Math.max(w,h), fy=mode===1 ? .446 : .5;
    this.box=[(1-w/size)*.5,(1-h/size)*fy,w/size,h/size];
    if (mode>1) {this.canvas.hidden=true;return;}
    if (!this.tried) this.initialize();
    if (!this.ready) {this.canvas.hidden=true;return;}
    const limit=this.slow ? 590 : 1120;
    const scale=Math.min(1,limit/size);
    const width=Math.max(1,Math.round(w*scale)),height=Math.max(1,Math.round(h*scale));
    if (this.canvas.width!==width || this.canvas.height!==height) {
      this.canvas.width=width;
      this.canvas.height=height;
    }
    this.canvas.hidden=false;
    this.gl.viewport(0,0,width,height);
    this.gl.uniform4fv(this.uniforms.frame,this.box);
    this.gl.uniform1i(this.uniforms.night,mode);
  }
  draw(t) {
    if (!this.ready || this.mode>1) return;
    this.gl.uniform1f(this.uniforms.clock,t%4096);
    const point=this.point;
    this.gl.uniform3f(this.uniforms.touchWave,point?.x||0,point?.y||0,point ? t-point.time:10);
    this.gl.drawArrays(this.gl.TRIANGLES,0,3);
  }
  ripple(x,y,t) {
    const box=this.box;
    const v=box[1]+y*box[3];
    if (this.ready && v>(this.mode===1 ? .625 : .585)) this.point={x:box[0]+x*box[2],y:v,time:t};
  }
}

const lightVertex=`#version 300 es
out vec2 uv;
void main() {
  vec2 v=vec2(gl_VertexID==1?2.:0.,gl_VertexID==2?2.:0.);
  uv=vec2(v.x,1.-v.y);
  gl_Position=vec4(2.*v-1.,0.,1.);
}`;

const lightFragment=`#version 300 es
precision highp float;
uniform vec4 frame;
uniform bool night;
uniform float clock;
uniform vec3 touchWave;
uniform sampler2D wind;
in vec2 uv;
out vec4 color;

float noiseAt(vec2 p) { return texture(wind,p/256.).r; }
float sq(float v) { return v*v; }
float fall(float v) { return exp(-sq(v)); }

// Vertical curtains of charged particles. Their folds drift independently
// and appear to converge towards the zenith.
vec3 curtain(vec2 p,float t) {
  vec3 emission=vec3(0.);
  float x=(p.x-.5)*(.68+p.y*1.1)+.5;
  float rise=.055*max(0.,1.-frame.w);
  for (int i=0;i<2;i++) {
    float layer=float(i);
    float k=x+layer*.254;
    float fold=sin(13.*k+.36*t)+.72*sin(21.2*k-.28*t);
    float bend=sin(k*8.5+t*.34)+.49*sin(21.*k-t*.44)+.11*sin(37.*k+t*.65);
    float bottom=.30+rise+.052*bend-.045*layer+.038*pow(.5+.5*sin(fold*1.53+k*8.),4.);
    float dx=k+.014*sin(k*21.+t*.65)+.008*sin(t*.33+32.*k);
    float sweep=noiseAt(vec2(dx*19.+t*.65,21.+6.*layer+t*.31));
    float ray=noiseAt(vec2(dx*277.+t*2.,2.+21.*layer+t*.35));
    float fine=noiseAt(vec2(dx*703.+t*3.3,37.+t*.6));
    float width=.07+.17*sweep+.03*fold;
    float d=(bottom-p.y)/width;
    float density=(.64+.44*ray+.15*fine)*(.26+1.15*sweep)*(.82+.27*sin(16.*k+t*.72+fold));
    float gate=smoothstep(-.075,.08,d);
    vec3 low=mix(vec3(.10,1.,.60),vec3(.32,.69,.93),layer);
    vec3 high=mix(vec3(.08,.64,.74),vec3(.76,.23,.91),layer);
    vec3 haze=mix(low,high,smoothstep(.04,.63,d));
    float core=.5*fall((d-.09)*9.)+.49*fall((d-.23)*3.72);
    emission+=haze*density*(gate*(core+.24*fall((d-.51)*1.25))+.13*fall(d*2.))*(1.-.38*layer);
  }
  return emission;
}

// Intersect a perspective ray with the lake. Approximate the surface normal
// using the slopes of travelling waves and short capillary ripples.
vec3 waterNormal(vec2 q,float t) {
  vec2 s=vec2(0.);
  s+=vec2(.16,.98)*cos(dot(q,vec2(6.2,38.))+t*2.25);
  s+=vec2(-.35,.72)*cos(dot(q,vec2(-21.,43.))-t*2.1);
  s+=vec2(.24,.55)*cos(dot(q,vec2(31.,73.))+t*3.1);
  vec2 f=q*vec2(32.,93.);
  s+=vec2(noiseAt(f+vec2(.9,-2.)*t)-.5,noiseAt(f*1.67+t*1.5)-.5)*2.;
  return normalize(vec3(s.x*.048,1.,s.y*.045));
}

void main() {
  vec2 p=frame.xy+uv*frame.zw;
  float t=clock;
  float d=p.y-(night?.621:.581);
  if (d<=0.) {
    if (night) {
      float ridge=texture(wind,vec2(clamp(p.x,.003,.997),.5)).g;
      float mask=1.-smoothstep(ridge-.027,ridge+.002,p.y);
      vec3 field=1.-exp(-curtain(p,t)*1.34);
      float a=max(field.g,max(field.b,field.r));
      color=vec4(field,a*.62)*mask;
    } else {
      float halo=fall(length(p-vec2(.559,.457))/.15);
      color=vec4(1.,.67,.22,1.)*halo*(.115+.055*sin(t*.84));
    }
    return;
  }
  vec2 q=vec2(p.x-.5,.56)/(.112+d);
  vec3 normal=waterNormal(q,night?t*.50:t);
  // Circular capillary wavefronts foreshortened by the viewing angle.
  float ring=0.;
  if (touchWave.z<2.35) {
    vec2 delta=(p-touchWave.xy)*vec2(1.,2.6);
    float radius=length(delta);
    float front=radius-touchWave.z*.103;
    ring=sin(front*340.)*fall((front+.026)/.036)*exp(-touchWave.z*1.35);
    normal=normalize(normal+.23*ring*vec3(delta.x,0.,delta.y)/max(.002,radius));
  }
  vec3 eye=normalize(vec3(.5-p.x,.024+d,-1.));
  vec3 ray=reflect(-eye,normal);
  float fade=smoothstep(.0,.013,d);
  float sparkle=noiseAt(q*vec2(36.,215.)+vec2(.42,1.5)*t);
  float slope=smoothstep(-.1,.10,normal.z);
  if(night){
    vec2 mirror=vec2(p.x+normal.x*.31,.62-d*1.22+normal.z*.47);
    vec3 reflected=curtain(mirror,t)*smoothstep(.052,.255,d);
    vec3 lit=vec3(.02,.09,.20)*(.4+slope*.66)+reflected*(.13+.5*sparkle);
    float warm=fall((p.x-.647+normal.x*.38)/(.011+.064*d));
    lit+=vec3(1.,.58,.19)*warm*smoothstep(.54,.97,sparkle)*.78;
    color=vec4(lit+vec3(.44,.84,1.)*max(0.,ring),.43+.12*slope)*fade;
  } else {
    vec3 sun=normalize(vec3(.059,.124,1.));
    float highlight=clamp(dot(ray,sun),0.,1.);
    float strip=fall((p.x-.559+normal.x*.64)/(.033+.083*d));
    float sp=pow(highlight,780.)*.85+strip*(.35+sparkle*.9)*smoothstep(.24,.91,slope);
    float reflected=fall((p.x-.56)/(.11+.13*d));
    vec3 water=mix(vec3(.012,.075,.116),vec3(.12,.24,.30),slope);
    water=mix(water,vec3(.69,.255,.055)*(.22+.84*slope),reflected);
    vec3 lit=vec3(1.,.58,.16)*sp+vec3(.91,.97,.77)*pow(max(0.,sp-.46),2.);
    color=vec4(water*.48+lit+vec3(.82,.59,.33)*max(0.,ring),.49)*fade;
  }
}`;
