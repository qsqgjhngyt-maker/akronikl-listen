'use strict';

// The same scene keeps its clock and audio connection in both layouts.
class LivingCover {
  constructor(media,sound,get,set) {
    this.media=media;
    this.sound=sound;
    this.canvas=$('scene');
    this.ctx=this.canvas.getContext('2d');
    this.art=$('artwork');
    this.plate=$('plate');
    this.names=['Закат','Сияние','Спектр','Винил'];
    this.plates=['dusk.webp','fjord.webp','cosmos.webp','walnut.webp'];
    this.light=new LightField($('sky'),()=>this.resize());
    this.mode=Number(get('scene',0)) || 0;
    this.motion=get('motion',true);
    this.reduced=matchMedia('(prefers-reduced-motion: reduce)');
    this.visible=true;
    this.t=0;
    this.drops=Array.from({length:590},(_,i)=>[
      (i*.6180339887)%1, ((i+1)*.34157+i*i*.06131)%1, (i*13.163)%6.283
    ]);
    this.set=set;
    this.frame=time=>{
      if (!this.last || time-this.last>=31) {
        const elapsed=this.last ? time-this.last : 0;
        this.t+=Math.min(120,elapsed)/1000;
        this.last=time;
        if (elapsed>66 && this.full && !this.light.slow) {
          this.slow=(this.slow||0)+1;
          if (this.slow>=9) {this.light.slow=true;this.resize();}
        } else this.slow=0;
        this.draw();
      }
      this.raf=requestAnimationFrame(this.frame);
    };
    this.art.onclick=event=>{
      if (event.detail && this.swiped) {this.swiped=false;return;}
      if (this.full) {
        if (event.detail && this.mode<2 && this.animated && (!media.paused || !this.full.getTrack())) {
          const area=this.art.getBoundingClientRect();
          this.light.ripple((event.clientX-area.left)/area.width,(event.clientY-area.top)/area.height,this.t);
        }
        this.full.toggle();
      }
      else this.next();
    };
    this.gestures();
    const onMotion=()=>{
      if (this.liveSpectrum && !media.paused) sound.activate(true);
      if (!this.animated) this.clearFade();
      this.refresh();
    };
    $('motion').onclick=()=>{
      this.motion=!this.motion;
      set('motion',this.motion);
      onMotion();
    };
    this.reduced.addEventListener('change',onMotion);
    for(const event of ['play','playing','pause','ended','emptied','waiting']) {
      media.addEventListener(event,()=>this.refresh());
    }
    document.addEventListener('visibilitychange',()=>this.refresh());
    new IntersectionObserver(([entry])=>{
      this.visible=entry.isIntersecting;
      this.refresh();
    }).observe(this.art);
    new ResizeObserver(()=>this.resize()).observe(this.art);
    this.switchTo(this.names[this.mode] ? this.mode : 0);
  }
  get animated() {return this.motion && !this.reduced.matches;}
  get liveSpectrum() {return this.mode===2 && this.animated;}
  resize() {
    const w=this.art.clientWidth,h=this.art.clientHeight;
    if (!w || !h) return;
    const scale=Math.min(2,window.devicePixelRatio||1,(this.full ? 1920:950)/Math.max(w,h));
    const width=Math.max(1,Math.round(w*scale)),height=Math.max(1,Math.round(h*scale));
    if (this.canvas.width!==width || this.canvas.height!==height) {
      this.clearFade();
      this.canvas.width=width;
      this.canvas.height=height;
    }
    this.light.fit(width,height,this.mode);
    this.draw();
  }
  next() {
    this.fade();
    this.switchTo((this.mode+1)%this.names.length);
    if (this.liveSpectrum && !this.media.paused) this.sound.activate(true);
    this.set('scene',this.mode);
  }
  clearFade() {
    this.oldFrame?.remove();
    this.oldFrame=null;
  }
  fade() {
    this.clearFade();
    if (!this.ctx || !this.visible || !this.animated || !this.art.animate) return;
    const frame=this.oldFrame=document.createElement('canvas');
    const {width:w,height:h}=this.canvas, s=Math.max(w,h);
    frame.width=w;frame.height=h;
    frame.setAttribute('aria-hidden','true');
    const c=frame.getContext('2d');
    const [x,y]=this.light.box || [0,0];
    if (this.plate.naturalWidth) c.drawImage(this.plate,-x*s,-y*s,s,s);
    if (!$('sky').hidden) c.drawImage($('sky'),0,0,w,h);
    c.drawImage(this.canvas,0,0);
    this.canvas.after(frame);
    const anim=frame.animate([{opacity:1},{opacity:0}],{duration:480,easing:'ease-in-out',fill:'forwards'});
    anim.onfinish=()=>{frame.remove();if (frame===this.oldFrame) this.oldFrame=null;};
  }
  setTrack(file) {
    if (file===this.file) return;
    clearTimeout(this.tagTimer);
    this.file=file;
    this.prepared=false;
    if (this.mode===3) {
      this.fade();
      this.prepareRecord();
      this.draw();
    } else this.record=null;
  }
  prepareRecord() {
    if (this.prepared || !this.ctx) return;
    this.prepared=true;
    const file=this.file;
    this.record ||= new Vinyl();
    this.record.prepare(file);
    this.palette();
    this.recordStart=this.t;
    if (!file) return;
    this.tagTimer=setTimeout(async()=>{
      let bitmap;
      try {
        bitmap=await readSleeve(file);
        if (!bitmap || file!==this.file || !this.record) return;
        this.record.artwork(bitmap);
        this.palette();
        if (this.mode===3) this.draw();
      } catch { /* Missing or invalid artwork leaves the illustrated sleeve. */ }
      finally { bitmap?.close(); }
    },90);
  }
  palette() {
    const [sky,horizon]=this.record.colors;
    document.body.style.setProperty('--record-halo',horizon+'55');
    document.body.style.setProperty('--record-mist',sky);
  }
  describe() {
    const label=this.names[this.mode], next=this.names[(this.mode+1)%this.names.length];
    if (!this.full) this.art.setAttribute('aria-label','Обложка «'+label+'». Сменить на «'+next+'»');
    $('nextScene').setAttribute('aria-label','Сцена «'+label+'». Сменить на «'+next+'»');
    $('sceneName').textContent=$('sceneLabel').textContent=label;
    for(const el of [this.art,$('nextScene')]) {
      el.querySelectorAll('.dots i').forEach((dot,i)=>dot.classList.toggle('current',i===this.mode));
    }
  }
  switchTo(mode) {
    this.mode=mode;
    this.light.point=null;
    document.body.dataset.scene=String(mode);
    this.plate.style.objectPosition=mode===1?'50% 44.6%':'50% 50%';
    if (this.plate.getAttribute('src')!==this.plates[mode]) this.plate.src=this.plates[mode];
    if (mode===3) this.prepareRecord();
    this.describe();
    this.resize();
    this.refresh();
  }
  refresh() {
    cancelAnimationFrame(this.raf);
    this.last=0;
    const playing=!this.media.paused && !this.media.ended && this.media.readyState>=2;
    const preview=this.full && !this.full.getTrack();
    document.body.classList.toggle('isPlaying',playing);
    document.body.classList.toggle('still',!this.animated);
    $('motion').setAttribute('aria-checked',String(this.animated));
    $('motion').disabled=this.reduced.matches;
    $('motion').title=this.reduced.matches ? 'В системе включено уменьшение движения' : '';
    this.draw();
    if ((playing || preview) && this.animated && this.visible && !document.hidden) this.raf=requestAnimationFrame(this.frame);
  }
  gestures() {
    let start;
    // A swipe consumes its own touch. Finish it before returning the artwork
    // and the transport to a different parent.
    this.art.addEventListener('touchend',e=>{
      if (this.swiped && e.cancelable) e.preventDefault();
    },{passive:false});
    this.art.onpointerdown=e=>{
      this.swiped=false;
      if (!e.isPrimary || e.button!==0 || (!this.full && ($('deck').hidden || $('player').hidden))) return;
      start={x:e.clientX,y:e.clientY};
      this.art.setPointerCapture(e.pointerId);
    };
    this.art.onpointermove=e=>{
      if (!start || !e.isPrimary || !this.animated || this.full) return;
      const dx=e.clientX-start.x;
      if (Math.abs(dx)>8 && Math.abs(e.clientY-start.y)<Math.abs(dx)) {
        this.art.style.setProperty('--drag',Math.max(-24,Math.min(24,dx*.22))+'px');
      }
    };
    this.art.onpointercancel=()=>{ start=null; this.art.style.removeProperty('--drag'); };
    this.art.onpointerup=e=>{
      if (!start || !e.isPrimary) return;
      const dx=e.clientX-start.x,dy=e.clientY-start.y;
      start=null;
      this.art.style.removeProperty('--drag');
      if (Math.max(Math.abs(dx),Math.abs(dy))>12) this.swiped=true;
      if (this.full && Math.abs(dy)>75 && Math.abs(dy)>Math.abs(dx)*1.5) {
        if (dy>0) requestAnimationFrame(()=>this.full?.exit());
        else {this.next();this.full.show();}
      } else if (Math.abs(dx)>46 && Math.abs(dx)>Math.abs(dy)*1.4) {
        if (this.full && !this.full.getTrack()) this.next();
        else $(dx<0?'following':'previous').click();
        this.full?.show();
      }
    };
  }
  change(direction) {
    if (!this.animated || !this.visible || !this.art.animate) return;
    if (!this.full) this.art.animate([{opacity:.66,translate:(direction*14)+'px 0'},{opacity:1,translate:'0 0'}],{duration:310,easing:'ease-out'});
    $(this.full?'cinemaTitle':'caption').animate([{opacity:.2,translate:(direction*12)+'px 0'},{opacity:1,translate:'0 0'}],{duration:260,easing:'ease-out'});
  }
  glow(x,y,r,color) {
    const c=this.ctx, halo=c.createRadialGradient(x,y,0,x,y,r);
    halo.addColorStop(0,color); halo.addColorStop(1,color.slice(0,7)+'00');
    c.fillStyle=halo;
    c.fillRect(x-r,y-r,r*2,r*2);
  }
  draw() {
    const c=this.ctx;
    if (!c || !this.light.box) return;
    const {width:w,height:h}=this.canvas;
    c.resetTransform();
    c.clearRect(0,0,w,h);
    c.save();
    if (this.mode<2) {
      const [x,y]=this.light.box,s=Math.max(w,h);
      c.setTransform(s/1000,0,0,s/1000,-x*s,-y*s);
      this.light.draw(this.t);
      if (!this.light.ready && this.mode===1) this.silk();
      this.reflections();
      if (this.mode===0) this.sunset();
      else this.stars();
    } else if (this.mode===2) {
      c.translate(w/2,h*.485);
      const scale=Math.min(w,h)/640;
      c.scale(scale,scale);
      this.spectrum(w/scale,h/scale);
    } else {
      const slide=this.animated && !this.media.paused ? Math.max(0,1-2*(this.t-this.recordStart))**3 : 0;
      this.record.draw(c,w,h,this.t,slide,this.media,!!this.full);
    }
    c.restore();
  }
  // CPU path for browsers without WebGL. Cache the colour profiles for the
  // light curtains and project them to the same horizon as the GPU scene.
  silk() {
    const c=this.ctx,t=this.t;
    this.ribbons ||= ['#9286ff','#46ffc6'].map(color=>{
      const ribbon=document.createElement('canvas');
      ribbon.width=4;ribbon.height=270;
      const ctx=ribbon.getContext('2d'),g=ctx.createLinearGradient(0,0,0,270);
      g.addColorStop(0,color+'00');g.addColorStop(.63,color+'59');g.addColorStop(.88,color+'bb');g.addColorStop(1,color+'00');
      ctx.fillStyle=g;ctx.fillRect(0,0,4,270);
      return ribbon;
    });
    c.save();
    c.globalCompositeOperation='screen';
    for(let k=0;k<2;k++){
      for(let x=0;x<1000;x+=3){
        const base=260+53*k+58*Math.sin(x*.008+t*.34+k*2)+21*Math.sin(x*.029-t*.54);
        const y=Math.min(1000*this.light.heightAt(x/1000),base+25);
        const h=186+62*Math.cos(x*.013+t*.4+k)+19*Math.sin(x*.075+t);
        c.globalAlpha=.46+.1*Math.sin(x*.16+t)+.06*Math.cos(x*.32-t*.3);
        c.drawImage(this.ribbons[k],x,y-h,6,h);
        if (y>245) {
          c.globalAlpha=.21;
          c.drawImage(this.ribbons[k],x,900+.4*(300-y),5,112);
        }
      }
    }
    c.restore();
  }
  reflections() {
    const night=this.mode===1,c=this.ctx,t=this.t;
    const n=this.light.ready ? 240 : this.drops.length;
    c.save();
    for(let i=0;i<n;i++) {
      const [u,v,a]=this.drops[i];
      const d=v*v,phase=a+v*46+t*(.9+u*1.4);
      const glint=Math.sin(phase*1.7)*.5+.5;
      const w=(1+d*9)*(.6+glint);
      const path=i%3!==0;
      const x=path ? (night ? 647:559)+(u-.5)*(night ? 41+105*d:90+140*d)+Math.cos(phase*1.3)*w*.6 : u*1000;
      const y=(night?621:581)+d*(night?379:419)+Math.sin(phase)*v*3;
      c.globalAlpha=(path ? .72:.33)*glint**4;
      c.fillStyle=path ? (night?'#ffc781':'#fff5c3'):(night?'#8df7e7':'#ffe5a4');
      c.fillRect(x-w/2,y,w,.42+d*1.42);
      if (path && glint>.94 && i%4===0) this.glow(x,y,w*.88,night?'#ffae6866':'#ffb54298');
    }
    c.restore();
  }
  sunset() {
    const c=this.ctx,t=this.t;
    const pulse=.5+.5*Math.cos(3.15*t);
    this.glow(352,355,3+5*pulse,'#ff5d1266');
    c.globalAlpha=.45+.54*pulse;
    c.fillStyle='#ffeab2';c.beginPath();c.arc(352,355,1.4,0,Math.PI*2);c.fill();
    c.globalAlpha=1;
    this.glow(559,457,70+12*Math.sin(t*1.3),'#ffed9e5e');
    // Each bird alternates a short wing beat with a gliding phase.
    const drift=(t+10)%38;
    if (drift<29) for(let j=0;j<5;j++){
      const x=drift*41-51-j*19,y=363-32*Math.sin(x*.006)+8*Math.sin(j*18)+j*3.6;
      const s=1.75+(j%3)*.43;
      const wing=-.42+Math.sin(t*10.2+j*2.74)*(.6+.43*Math.sin(t*2.2+j));
      c.save();c.translate(x,y);c.scale(s,s);c.rotate(-.15+.1*Math.sin(t+j));
      c.fillStyle='#24182aca';c.beginPath();
      c.moveTo(-3,wing*1.7);c.quadraticCurveTo(-1,wing-.8,0,0);c.quadraticCurveTo(1,-.75+wing,3,wing*2);
      c.quadraticCurveTo(1.23,wing-.3,0,.8);c.quadraticCurveTo(-1,wing-.33,-3,wing*1.7);c.fill();
      c.restore();
    }
    for (let i=0;i<32;i++){
      const [u,v,a]=this.drops[i];
      const x=(u*1000+t*(1+a))%1000,y=568+v*376-25*Math.sin(.26*t+a);
      c.globalAlpha=.55*(.5+.5*Math.sin(t*.9+a));
      this.glow(x,y,2+v*5,'#ffc8688a');
      c.fillStyle='#fff0bf';c.beginPath();c.arc(x,y,.55+u,0,Math.PI*2);c.fill();
    }
    c.globalAlpha=1;
  }
  stars() {
    const c=this.ctx,t=this.t;
    for (let i=0;i<190;i++){
      const [u,v,a]=this.drops[i];
      const x=u*1000,y=v*396;
      if (y>=this.light.heightAt(u)*1000) continue;
      c.globalAlpha=.2+.74*(.5+.5*Math.sin(t*(.55+u)+a))**3;
      c.fillStyle='#d7f3ff';
      c.beginPath();c.arc(x,y,(.25+.75*v),0,Math.PI*2);c.fill();
      if(i%8===0) this.glow(x,y,5,'#86fcffad');
    }
    const phase=(t+7)%11;
    if (phase<1.25) {
      const x=738-344*phase,y=139+126*phase;
      const trail=c.createLinearGradient(x,y,x+113,y-42);
      trail.addColorStop(0,'#f0fbff');trail.addColorStop(1,'#bcf5ff00');
      c.globalAlpha=.85*Math.sin(Math.PI*phase/1.25);
      c.lineWidth=1.2;c.strokeStyle=trail;
      c.beginPath();c.moveTo(x,y);c.lineTo(x+113,y-42);c.stroke();
      this.glow(x,y,7,'#a0e6fff0');
    }
    c.globalAlpha=1;
  }
  spectrum(w,h) {
    const c=this.ctx,t=this.t;
    const bins=this.media.paused || !this.liveSpectrum ? null:this.sound.spectrum();
    const band=i=>bins?bins[i]/255:0;
    const bass=(band(2)+band(3)+band(5)+band(7))*.25;
    const r=156+bass*22;
    this.glow(0,0,Math.max(w,h)*.56,'#020412e8');
    this.glow(-80,-55,286+60*bass,'#314cff56');
    this.glow(96,51,235+72*band(26),'#f648aa4a');
    this.glow(0,0,r*1.1,'#04051bf1');
    const tint=c.createLinearGradient(-r,-r,r,r);
    tint.addColorStop(0,'#66afff');tint.addColorStop(.28,'#90fff6');
    tint.addColorStop(.54,'#ddc4ff');tint.addColorStop(.79,'#ff8e90');tint.addColorStop(1,'#ffe28c');
    c.strokeStyle=c.fillStyle=tint;
    c.lineCap='round';
    c.save();
    c.globalCompositeOperation='lighter';
    // Project an inclined swarm in perspective, moving faster on inner orbits.
    for (const [u,v,a] of this.drops) {
      const radius=r*(.53+1.27*u)+15*Math.sin(t*.51+a);
      const angle=a+t*.16/(.28+u);
      const depth=.7*Math.sin(angle)*Math.sin(v*6.28);
      const k=650/(650+radius*depth);
      const x=radius*Math.sin(angle)*k,y=radius*Math.cos(angle)*k*(.44+.66*v);
      const bright=.45+.55*Math.sin(t+v*131);
      c.globalAlpha=Math.max(.06,(.45+bright*.52)*(.58+.37*band(12))*(1-.41*depth));
      c.beginPath();c.arc(x,y,Math.max(.32,(.25+.93*v)*k),0,Math.PI*2);c.fill();
    }
    const bands=170;
    for(let i=0;i<bands;i++){
      const a=i*Math.PI*2/bands,f=Math.min(i,bands-i)*2/bands;
      const lo=Math.floor(2*Math.pow(260,f)),hi=Math.ceil(2*Math.pow(260,f+2/bands));
      let amplitude=0;
      if (bins) for(let j=lo;j<=hi;j++) amplitude=Math.max(amplitude,band(j));
      const inner=r+5*Math.sin(a*5+t)+3*Math.sin(8*a-t);
      const outer=inner+3+100*amplitude**1.49;
      c.globalAlpha=.76+.23*amplitude;
      c.lineWidth=2.35;
      const x=Math.sin(a),y=-Math.cos(a);
      c.beginPath();c.moveTo(x*inner,y*inner);c.lineTo(x*outer,y*outer);c.stroke();
      if (amplitude>.1) {
        c.globalAlpha=.6;c.beginPath();c.arc(x*(outer+6),y*(outer+6),1.18,0,Math.PI*2);c.fill();
      }
    }
    for(let j=0;j<14;j++) {
      c.globalAlpha=j%6===0?.69:.19;
      c.lineWidth=j%6===0?1.75:.82;
      c.beginPath();
      for(let k=0;k<=180;k++){
        const a=k*Math.PI/90;
        const radial=r*(.8-j*.009+.078*Math.sin(3*a+t*.96+j*.21)+.034*Math.sin(7*a-t*.89+j*.14));
        const radius=radial+band(8+j*5)*13*Math.sin(5*a+t+.16*j);
        c.lineTo(radius*Math.sin(a),radius*Math.cos(a));
      }
      c.closePath();c.stroke();
    }
    c.globalAlpha=.96;c.strokeStyle='#fff7e8';c.lineWidth=7.4;
    c.shadowColor='#88dcff';c.shadowBlur=18;
    for(let i=-3;i<=3;i++){
      const d=[20,41,26,11][Math.abs(i)]+16*band([4,8,35,148][Math.abs(i)]);
      c.beginPath();c.moveTo(i*15,-d);c.lineTo(i*15,d);c.stroke();
    }
    c.restore();
  }
}

// Decode only bounded, individual songs at reduced sample rate. The media
// element remains responsible for playback, including unsupported codecs.
class SeekPreview {
  constructor() {
    this.canvas = $('wave');
    this.cache = new WeakMap();
    this.ratio = 0;
    this.token = 0;
    this.count = 90;
    new ResizeObserver(()=>{
      this.count = Math.max(40, Math.round($('seek').clientWidth/4.4));
      this.draw(this.ratio);
    }).observe($('seek'));
  }
  clear() {
    this.token++;
    clearTimeout(this.timer);
    this.peaks = null;
    this.canvas.hidden = true;
  }
  load(file,seconds) {
    this.clear();
    const token=this.token;
    if (!file || file.size>14*1024*1024 || !(seconds>0 && seconds<=360) || !window.OfflineAudioContext) return;
    const analyse=async()=>{
      if (this.working) {
        this.timer=setTimeout(analyse,250);
        return;
      }
      this.working = true;
      try {
        if (!this.cache.has(file)) {
          const data=await file.arrayBuffer();
          if(token!==this.token) return;
          this.decoder ||= new OfflineAudioContext(1,1,8000);
          const decoded=await this.decoder.decodeAudioData(data);
          const peaks=new Float32Array(512);
          for(let j=0;j<Math.min(2,decoded.numberOfChannels);j++){
            const samples=decoded.getChannelData(j), scale=peaks.length/samples.length;
            for(let i=0;i<samples.length;i++){
              const k=Math.floor(i*scale);
              peaks[k]=Math.max(peaks[k],Math.abs(samples[i]));
            }
          }
          const max=Math.max(...peaks);
          if (max>.001) for (let i=0;i<peaks.length;i++) peaks[i]/=max;
          this.cache.set(file,max>.001 ? peaks : null);
        }
        if(token!==this.token) return;
        this.peaks=this.cache.get(file);
        if (!this.peaks) return;
        this.canvas.hidden=false;
        this.draw(this.ratio);
      } catch { /* The regular seek bar is always available. */ }
      finally { this.working=false; }
    };
    this.timer=setTimeout(analyse,180);
  }
  draw(ratio) {
    this.ratio=ratio;
    if (!this.peaks) return;
    const c=this.canvas.getContext('2d'), w=this.canvas.width, h=this.canvas.height;
    if (!c) return this.clear();
    const step=w/this.count;
    c.clearRect(0,0,w,h);
    c.lineWidth=step*.58;c.lineCap='round';
    for(let i=0;i<this.count;i++){
      let peak=0;
      const start=Math.floor(i*512/this.count), end=Math.ceil((i+1)*512/this.count);
      for(let j=start;j<end;j++) peak+=this.peaks[j];
      const size=Math.min(1,peak/(end-start))*h*.42;
      const x=(i+.5)*step;
      c.strokeStyle=x<w*ratio?'#f5c486':'#668693';
      c.beginPath();c.moveTo(x,h/2-.8-size);c.lineTo(x,h/2+.8+size);c.stroke();
    }
  }
}
