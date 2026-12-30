'use strict';

// The scene runs only while the cover is on screen. All geometry is in a
// 640-unit coordinate space shared with the original radio-tower artwork.
class LivingCover {
  constructor(media, sound, get, set) {
    this.media = media;
    this.sound = sound;
    this.canvas = $('scene');
    this.ctx = this.canvas.getContext('2d');
    this.art = $('artwork');
    this.names = ['Закат','Сияние','Спектр','Винил'];
    this.mode = Number(get('scene',0)) || 0;
    this.motion = get('motion',true);
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)');
    this.visible = true;
    this.t = 0;
    this.stars = Array.from({length:120},(_,i)=>[
      (i*137.376)%639, (i*i*29.38+23)%632, .6+(i%5)*.29
    ]);
    this.set = set;
    this.frame = time => {
      if (!this.last || time-this.last >= 32) {
        this.t += this.last ? Math.min(80,time-this.last)/1000 : 0;
        this.last = time;
        this.draw();
      }
      this.raf = requestAnimationFrame(this.frame);
    };
    this.art.onclick = event => {
      if (event.detail && this.swiped) { this.swiped = false; return; }
      this.fade();
      this.switchTo((this.mode+1)%this.names.length);
      if (this.liveSpectrum && !media.paused) sound.activate(true);
      set('scene',this.mode);
    };
    this.gestures();
    $('motion').onclick = () => {
      this.motion = !this.motion;
      set('motion',this.motion);
      if (this.liveSpectrum && !media.paused) sound.activate(true);
      this.refresh();
    };
    this.reduced.addEventListener('change',()=>{
      if (this.liveSpectrum && !media.paused) sound.activate(true);
      this.refresh();
    });
    for (const event of ['play','playing','pause','ended','emptied','waiting']) {
      media.addEventListener(event,()=>this.refresh());
    }
    document.addEventListener('visibilitychange',()=>this.refresh());
    new IntersectionObserver(([entry])=>{
      this.visible = entry.isIntersecting;
      this.refresh();
    }).observe(this.art);
    new ResizeObserver(()=>{
      if (!this.art.clientWidth) return;
      this.canvas.height = Math.round(640*this.art.clientHeight/this.art.clientWidth);
      this.draw();
    }).observe(this.art);
    this.switchTo(this.names[this.mode] ? this.mode : 0);
  }
  get liveSpectrum() {
    return this.mode===2 && this.motion && !this.reduced.matches;
  }
  // Fade the outgoing frame over the new scene, including the SVG layer.
  fade() {
    this.oldFrame?.remove();
    if (!this.ctx || !this.visible || !this.motion || this.reduced.matches || !this.art.animate) return;
    const frame=this.oldFrame=document.createElement('canvas');
    frame.width=this.canvas.width;
    frame.height=this.canvas.height;
    frame.setAttribute('aria-hidden','true');
    const c=frame.getContext('2d');
    const bg=this.art.querySelector('img');
    if (this.mode===0 && bg.naturalWidth) c.drawImage(bg,0,(frame.height-640)*.46,640,640);
    c.drawImage(this.canvas,0,0);
    this.canvas.after(frame);
    const anim=frame.animate([{opacity:1},{opacity:0,transform:'scale(1.045)'}],
      {duration:400,easing:'ease-in-out',fill:'forwards'});
    anim.onfinish=()=>{ frame.remove(); if (frame===this.oldFrame) this.oldFrame=null; };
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
  switchTo(mode) {
    this.mode = mode;
    document.body.dataset.scene = String(mode);
    $('sceneName').textContent = this.names[mode];
    if (mode===3) this.prepareRecord();
    this.art.setAttribute('aria-label','Обложка «'+this.names[mode]+'». Сменить на «'+this.names[(mode+1)%this.names.length]+'»');
    this.art.querySelectorAll('.dots i').forEach((dot,i)=>dot.classList.toggle('current',i===mode));
    this.refresh();
  }
  refresh() {
    cancelAnimationFrame(this.raf);
    this.last = 0;
    const playing = !this.media.paused && !this.media.ended && this.media.readyState>=2;
    const animated = this.motion && !this.reduced.matches;
    document.body.classList.toggle('isPlaying',playing);
    document.body.classList.toggle('still',!animated);
    $('motion').setAttribute('aria-checked',String(animated));
    $('motion').disabled = this.reduced.matches;
    $('motion').title = this.reduced.matches ? 'В системе включено уменьшение движения' : '';
    this.draw();
    if (playing && animated && this.visible && !document.hidden) this.raf = requestAnimationFrame(this.frame);
  }
  gestures() {
    let start;
    this.art.onpointerdown = e => {
      this.swiped = false;
      if (!e.isPrimary || e.button!==0 || $('deck').hidden || $('player').hidden) return;
      start = {x:e.clientX,y:e.clientY};
      this.art.setPointerCapture(e.pointerId);
    };
    this.art.onpointermove = e => {
      if (!start || !e.isPrimary || this.reduced.matches || !this.motion) return;
      const dx=e.clientX-start.x;
      if (Math.abs(dx)>8 && Math.abs(e.clientY-start.y)<Math.abs(dx)) {
        this.art.style.setProperty('--drag',Math.max(-24,Math.min(24,dx*.22))+'px');
      }
    };
    this.art.onpointercancel = () => { start=null; this.art.style.removeProperty('--drag'); };
    this.art.onpointerup = e => {
      if (!start || !e.isPrimary) return;
      const dx=e.clientX-start.x, dy=e.clientY-start.y;
      start=null;
      this.art.style.removeProperty('--drag');
      if (Math.max(Math.abs(dx),Math.abs(dy))>12) this.swiped=true;
      if (Math.abs(dx)>46 && Math.abs(dx)>Math.abs(dy)*1.4) $(dx<0?'following':'previous').click();
    };
  }
  change(direction) {
    if (this.reduced.matches || !this.motion || !this.visible || !this.art.animate) return;
    this.art.animate([{opacity:.66,translate:(direction*14)+'px 0'},{opacity:1,translate:'0 0'}],{duration:310,easing:'ease-out'});
    $('caption').animate([{opacity:.2,translate:(direction*12)+'px 0'},{opacity:1,translate:'0 0'}],{duration:260,easing:'ease-out'});
  }
  glow(x,y,r,color) {
    const c=this.ctx, halo=c.createRadialGradient(x,y,0,x,y,r);
    halo.addColorStop(0,color); halo.addColorStop(1,color.slice(0,7)+'00');
    c.fillStyle=halo;
    c.fillRect(x-r,y-r,r*2,r*2);
  }
  starsAt(limit) {
    const c=this.ctx;
    c.fillStyle='#ffefd7';
    for(const [x,y,r] of this.stars) {
      if(y>limit) continue;
      c.globalAlpha=.48+.37*Math.sin(this.t*.87+x);
      c.beginPath();c.arc(x,y,r,0,2*Math.PI);c.fill();
    }
    c.globalAlpha=1;
  }
  draw() {
    const c=this.ctx;
    if (!c) return;
    const h=this.canvas.height;
    c.clearRect(0,0,640,h);
    c.save();
    if (this.mode===3) {
      const slide=this.motion && !this.reduced.matches && !this.media.paused ? Math.max(0,1-2*(this.t-this.recordStart))**3 : 0;
      this.record.draw(c,h,this.t,slide);
    } else if (this.mode===2) this.spectrum(h);
    else {
      c.translate(0,-(640-h)*.46);
      if (this.mode===1) this.aurora();
      else this.sunset();
    }
    c.restore();
  }
  sunset() {
    const c=this.ctx,t=this.t;
    this.starsAt(235);
    this.glow(338,278,176+14*Math.sin(t*1.3),'#ffc56e55');
    this.glow(105,197,38,'#ffa94885');
    c.lineWidth=2;
    for(let i=0;i<3;i++){
      const phase=(i/3+t*.23)%1;
      c.strokeStyle='rgba(255,211,151,'+ .63*(1-phase) +')';
      c.beginPath();c.arc(105,197,10+phase*86,0,2*Math.PI);c.stroke();
    }
    c.fillStyle='#ffe8b0';
    for(let i=0;i<28;i++){
      const y=415+i*4.5, x=345+66*Math.sin(y*.029+4.1)+19*Math.sin(i*8+t);
      c.globalAlpha=.26+.24*Math.sin(t*1.56+i*1.8);
      c.fillRect(x,y,8+i%6*4,2);
    }
    c.globalAlpha=1;
  }
  aurora() {
    const c=this.ctx,t=this.t;
    const sky=c.createLinearGradient(0,0,0,640);
    ['#081329','#113650','#226071','#0c3046','#050f21'].forEach((s,i)=>sky.addColorStop(i/4,s));
    c.fillStyle=sky;c.fillRect(0,0,640,640);
    this.starsAt(330);
    this.ribbons ||= ['#b791fa','#5af5cb'].map(color=>{
      const ribbon=document.createElement('canvas');
      ribbon.width=3;ribbon.height=224;
      const ctx=ribbon.getContext('2d'), g=ctx.createLinearGradient(0,0,0,224);
      g.addColorStop(0,color+'00');g.addColorStop(.67,color+'58');g.addColorStop(.82,color+'8e');g.addColorStop(1,color+'00');
      ctx.fillStyle=g;ctx.fillRect(0,0,3,224);
      return ribbon;
    });
    for(let k=0;k<2;k++){
      c.save();
      c.globalCompositeOperation='screen';
      for(let x=0;x<640;x+=3){
        const y=228+45*k+52*Math.sin(x*.009+t*.34+k*2)+20*Math.sin(x*.021-t*.5);
        const h=100+58*Math.cos(x*.012+t*.27+k)+31*Math.sin(x*.062+t);
        c.globalAlpha=.68+.24*Math.sin(x*.06+t);
        c.drawImage(this.ribbons[k],x,y-h,3,h+40);
      }
      c.restore();
    }
    this.glow(445,236,115,'#e4f3fa55');
    c.fillStyle='#f9f2cf';c.beginPath();c.arc(445,236,27,0,Math.PI*2);c.fill();
    for (let k=0;k<3;k++){
      c.fillStyle=['#254363','#182f4d','#0a2137'][k];
      c.beginPath();c.moveTo(0,386);
      for(let x=0;x<=640;x+=8){
        const y=317+k*22+31*Math.sin(.017*x+2*k)+9*Math.cos(.051*x+5*k)+5*Math.cos(.15*x);
        c.lineTo(x,y);
      }
      c.lineTo(640,386);c.fill();
    }
    this.glow(441,400,131,'#62cfcd48');
    for(let i=0;i<110;i++){
      const z=(i*7.318)%240;
      const x=447+(18+z*.55)*Math.sin(i*34.89+t*.48);
      c.fillStyle=i%4 ? '#80ebd958' : '#ffe5ab96';
      c.fillRect(x,388+z,(i%12)*3+3,1.5+z/220);
    }
    c.fillStyle='#08172b';
    for(let i=0;i<45;i++){
      const x=i*6, y=422+x*.34, h=Math.max(10,130-x*.49)*(1+.26*Math.sin(i*123));
      c.beginPath();c.moveTo(x-14,y+2);c.lineTo(x,y-h);c.lineTo(x+13,y+2);c.fill();
    }
    c.beginPath();c.moveTo(0,403);c.lineTo(288,505);c.lineTo(457,640);c.lineTo(0,640);c.fill();
  }
  spectrum(h) {
    const c=this.ctx,t=this.t, r=Math.min(640,h)*.265;
    c.fillStyle='#0c152b';c.fillRect(0,0,640,h);
    this.glow(198+50*Math.sin(.5*t),h*.53,310,'#4338a9a0');
    this.glow(443,h*.4,245,'#1e85a57f');
    this.starsAt(h);
    c.translate(320,h*.49);
    const bins=this.media.paused || !this.liveSpectrum ? null : this.sound.spectrum();
    const tint=c.createLinearGradient(-r,-r,r,r);
    tint.addColorStop(0,'#9fb2ff');tint.addColorStop(.52,'#86f9e3');tint.addColorStop(1,'#ffc583');
    c.strokeStyle=tint;c.lineCap='round';
    for(let i=0;i<128;i++){
      const angle=i*Math.PI/64, f=Math.min(i,128-i)/64;
      const start=Math.floor(Math.pow(460,f)), end=Math.ceil(Math.pow(460,f+1/64));
      let amplitude=0;
      if(bins) for(let j=start;j<=end;j++) amplitude=Math.max(amplitude,bins[j]/255);
      c.save();c.rotate(angle);c.lineWidth=r*.025;
      c.beginPath();c.moveTo(0,-r);c.lineTo(0,-r*(1.05+.62*amplitude));c.stroke();c.restore();
    }
    for(let j=0;j<3;j++) {
      c.globalAlpha=.78-j*.18;
      c.lineWidth=2;
      c.beginPath();
      for(let k=0;k<=180;k++){
        const a=k*Math.PI/90, radius=r*(.8-j*.052+.046*Math.sin(5*a+t*1.2+j)+.027*Math.sin(7*a-t*.82));
        c.lineTo(radius*Math.sin(a),radius*Math.cos(a));
      }
      c.closePath();c.stroke();
    }
    c.globalAlpha=1;c.lineWidth=r*.054;
    for(let i=-3;i<=3;i++){
      const energy=bins ? bins[[2,8,35,148][Math.abs(i)]]/255 : 0;
      const d=r*([.2,.34,.15,.078][Math.abs(i)]+.15*energy);
      c.beginPath();c.moveTo(i*r*.099,-d);c.lineTo(i*r*.099,d);c.stroke();
    }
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
