'use strict';

// A single artwork and the original transport move into the viewer. The
// media element, its audio graph and the playback queue are never recreated.
class CinemaMode {
  constructor(cover, audio, getTrack) {
    this.cover=cover;
    this.audio=audio;
    this.getTrack=getTrack;
    this.panel=$('cinema');
    this.main=document.querySelector('main');
    this.controls=$('cinemaControls');
    this.active=false;
    this.native=false;
    this.serial=0;
    this.bindTransport();
    $('expand').onclick=()=>this.enter();
    $('shrinkPlayer').onclick=()=>this.exit();
    $('nextScene').onclick=()=>{ cover.next(); this.show(); };
    $('cinemaSound').onclick=()=>$('mix').click();
    $('cinemaPick').onclick=()=>{
      this.exit();
      ($('player').hidden ? $('pick') : $('fillList')).click();
    };
    this.controls.addEventListener('pointerdown',()=>{
      this.holding=true;
      this.keyboard=false;
      clearTimeout(this.timer);
    });
    const release=()=>{
      if (!this.holding) return;
      this.holding=false;
      this.schedule();
    };
    for(const e of ['pointerup','pointercancel']) window.addEventListener(e,release);
    this.controls.addEventListener('input',()=>this.schedule());
    this.controls.addEventListener('click',()=>this.schedule());
    this.panel.addEventListener('pointermove',e=>{
      if (this.active && e.pointerType==='mouse' && e.buttons===0 && (e.movementX || e.movementY)) {
        this.keyboard=false;
        this.show();
      }
    });
    document.addEventListener('keydown',e=>{
      if (!this.active || this.dialogOpen) return;
      if (e.key==='Escape') {
        e.preventDefault();
        this.exit();
      } else if (e.key==='Tab') {
        this.keyboard=true;
        this.show();
      } else if (e.code==='Space' && e.target===cover.art && this.getTrack()) {
        e.preventDefault();
        if (!e.repeat) $('play').click();
        this.show();
      }
    });
    const synchronize=()=>{
      if (!this.active) return;
      if (this.fullElement===document.documentElement) this.native=true;
      else if (this.native) this.exit(false);
    };
    document.addEventListener('fullscreenchange',synchronize);
    document.addEventListener('webkitfullscreenchange',synchronize);
    for(const id of ['mixer','modal','guardDialog']) $(id)?.addEventListener('close',()=>this.show());
    for(const e of ['playing','pause','ended','error','emptied']) audio.addEventListener(e,()=>this.stayAwake());
    document.addEventListener('visibilitychange',()=>this.stayAwake());
    window.addEventListener('pagehide',()=>{if (this.active) this.exit(false);});
  }
  get fullElement() { return document.fullscreenElement || document.webkitFullscreenElement; }
  bindTransport() {
    // Some mobile browsers discard the synthesized click immediately after
    // a fling. Complete a short tap directly, excluding drags and long presses.
    const bar=document.querySelector('.transport');
    let tap;
    bar.addEventListener('touchstart',event=>{
      const button=event.target.closest('button:enabled');
      const point=event.touches[0];
      tap=button && event.touches.length===1 ?
        {button,x:point.clientX,y:point.clientY,time:event.timeStamp}:null;
    },{passive:true});
    bar.addEventListener('touchcancel',()=>{tap=null;},{passive:true});
    bar.addEventListener('touchend',event=>{
      const start=tap;
      tap=null;
      if (!start || !event.cancelable || event.touches.length || event.timeStamp-start.time>650) return;
      const point=event.changedTouches[0];
      if (Math.hypot(point.clientX-start.x,point.clientY-start.y)>12) return;
      event.preventDefault();
      start.button.click();
    },{passive:false});
  }
  get dialogOpen() { return !!document.querySelector('dialog[open]'); }
  get keepOn() {
    return this.active && !document.hidden && !this.audio.paused && !this.audio.ended && !this.audio.error;
  }
  async stayAwake() {
    if (!this.keepOn) {
      this.lock?.release().catch(()=>{});
      this.lock=null;
    } else if (navigator.wakeLock && !this.lock && !this.pendingLock) {
      this.pendingLock=true;
      try {
        const lock=await navigator.wakeLock.request('screen');
        if (!this.keepOn) { await lock.release(); return; }
        this.lock=lock;
        lock.addEventListener('release',()=>{if (this.lock===lock) this.lock=null;});
      } catch { /* Power saving and browser settings take precedence. */ }
      finally { this.pendingLock=false; }
    }
  }
  enter() {
    if (this.active || this.dialogOpen) return;
    this.active=true;
    this.native=this.keyboard=this.holding=false;
    const id=++this.serial;
    this.scrollY=window.scrollY;
    this.panel.hidden=false;
    document.documentElement.classList.add('cinemaOpen');
    this.cover.full=this;
    this.panel.prepend(this.cover.art);
    this.cover.art.removeAttribute('title');
    $('console').append($('playback'));
    this.main.inert=true;
    this.sync();
    this.show();
    this.cover.art.focus({preventScroll:true});
    this.cover.resize();
    this.cover.refresh();
    // Browsers without element fullscreen (including some phone browsers)
    // keep the exact same UI in the available viewport.
    const root=document.documentElement;
    const request=root.requestFullscreen || root.webkitRequestFullscreen;
    if (request && !this.fullElement && (document.fullscreenEnabled || document.webkitFullscreenEnabled)) {
      try {
        Promise.resolve(request.call(root,{navigationUI:'hide'})).then(()=>{
          if (id!==this.serial) return;
          if (!this.active) this.leaveNative();
          else this.native=this.fullElement===root;
        }).catch(()=>{});
      } catch {}
    }
    this.stayAwake();
  }
  leaveNative() {
    const exit=document.exitFullscreen || document.webkitExitFullscreen;
    if (exit && this.fullElement===document.documentElement) {
      try { Promise.resolve(exit.call(document)).catch(()=>{}); } catch {}
    }
  }
  exit(leave=true) {
    if (!this.active) return;
    this.active=false;
    clearTimeout(this.timer);
    this.stayAwake();
    if (leave && this.native) this.leaveNative();
    this.native=false;
    this.main.inert=false;
    this.cover.full=null;
    $('artArea').prepend(this.cover.art);
    $('deck').append($('playback'));
    $('playback').hidden=false;
    this.panel.hidden=true;
    document.documentElement.classList.remove('cinemaOpen');
    this.cover.art.title='Сменить обложку';
    this.cover.describe();
    this.cover.resize();
    this.cover.refresh();
    window.scrollTo(0,this.scrollY);
    $('expand').focus({preventScroll:true});
  }
  sync() {
    if (!this.active) return;
    const current=this.getTrack();
    $('cinemaInfo').hidden=$('cinemaSound').hidden=$('playback').hidden=!current;
    $('cinemaPick').hidden=!!current;
    if (!current) return;
    const album=$('book').textContent;
    $('cinemaTitle').textContent=$('title').textContent || album;
    $('cinemaAlbum').textContent=($('title').textContent ? album+'  ·  ' : '')+$('number').textContent;
  }
  toggle() {
    this.keyboard=false;
    if (this.controls.inert) this.show();
    else this.hide();
  }
  show() {
    if (!this.active) return;
    this.controls.inert=false;
    this.panel.classList.remove('clean');
    this.cover.art.setAttribute('aria-label','Скрыть управление');
    this.schedule();
  }
  schedule() {
    clearTimeout(this.timer);
    if (this.active && !this.holding && !this.keyboard && !this.dialogOpen) {
      this.timer=setTimeout(()=>this.hide(),3200);
    }
  }
  hide() {
    clearTimeout(this.timer);
    if (!this.active || this.holding || this.dialogOpen) return;
    if (this.controls.contains(document.activeElement)) this.cover.art.focus({preventScroll:true});
    this.controls.inert=true;
    this.panel.classList.add('clean');
    this.cover.art.setAttribute('aria-label','Показать управление');
  }
}
