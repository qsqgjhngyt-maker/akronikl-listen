'use strict';

// A web app cannot reserve Android's Bluetooth route. Treat a device change
// or an unsolicited system pause as unsafe, even without device labels.
// Never ask for microphone access and never resume on a reconnect.
class HeadphoneGuard {
  constructor(media, sound, onHold, resume) {
    this.media = media;
    this.sound = sound;
    this.onHold = onHold;
    this.enabled = get('headphoneGuard',true) !== false;
    this.held = get('headphoneHold',null);
    this.notice = $('guardDialog');
    this.devices = navigator.mediaDevices;
    this.refreshSetting();
    $('guardSwitch').onclick = () => {
      this.enabled = !this.enabled;
      set('headphoneGuard',this.enabled);
      this.refreshSetting();
      this.resetDevices();
      if (this.enabled && this.started) this.checkDevices();
      // Switching off cannot release a previous stop or start playback.
    };
    $('guardStay').onclick = () => this.notice.close();
    $('guardResume').onclick = event => {
      if (!event.isTrusted || !this.notice.open || document.hidden || !this.held) return;
      this.notice.close();
      this.media.pause();
      this.held = null;
      this.resetDevices();
      set('headphoneHold',null);
      this.media.muted = !!this.wasMuted;
      sound.silence(false);
      resume();
    };
    const changed = () => this.stop('device');
    this.devices?.addEventListener?.('devicechange',changed);
    media.addEventListener('sinkchange',changed);
    sound.onContext = ctx => {
      let wasRunning = ctx.state === 'running';
      ctx.addEventListener('sinkchange',changed);
      ctx.addEventListener('statechange',() => {
        if (ctx.state === 'running') wasRunning = true;
        if (this.requested && (ctx.state === 'interrupted' ||
            (wasRunning && ctx.state === 'suspended'))) this.stop('system');
      });
      ctx.addEventListener('error',() => this.stop('system'));
    };
    media.addEventListener('pause',() => {
      // Content controls and Media Session pause explicitly clear requested.
      // An ordinary end of track also emits pause, followed by ended.
      if (this.requested && media.paused && !media.ended && !media.error) this.stop('system');
    });
    // Native controls / an OS resume can bypass the page's play button.
    for (const type of ['play','playing','volumechange']) {
      media.addEventListener(type,() => {
        if (this.held && (!media.paused || !media.muted)) this.silence();
        else if (type === 'play' && !media.paused && !this.requested) this.begin();
      },true);
    }
    document.addEventListener('visibilitychange',() => {
      if (document.hidden) return;
      if (this.pending) this.show();
      this.checkDevices();
    });
    document.addEventListener('close',() => { if (this.pending) this.show(); },true);
    window.addEventListener('storage',event => {
      if (event.key === prefix+'headphoneHold' && event.newValue === '"device"') {
        this.stop('device',false);
      }
    });
    if (this.held) this.silence();
  }
  refreshSetting() {
    $('guardSwitch').setAttribute('aria-checked',String(this.enabled));
    $('guardHint').textContent = !this.enabled ?
      'Дополнительная пауза выключена. Звуком управляет система.' :
      this.devices && 'ondevicechange' in this.devices ?
      'Пауза при смене устройства. Браузер может пропустить отключение наушников.' :
      'Браузер не сообщает о смене устройства. После системной паузы потребуется подтверждение.';
  }
  resetDevices() {
    this.snapshot = null;
    this.scan = null;
  }
  // A change can be deferred or missed while the tab is hidden. Compare only
  // what the browser already exposes, in memory, on return to the foreground.
  async checkDevices() {
    if (!this.enabled || !this.started || this.held || document.hidden ||
        !this.devices?.enumerateDevices || this.scan) return;
    const token = this.scan = {};
    try {
      const devices = await this.devices.enumerateDevices();
      if (token !== this.scan || this.held) return;
      const now = JSON.stringify(devices.filter(d => d.kind.startsWith('audio'))
        .map(d => [d.kind,d.deviceId,d.groupId,d.label]));
      if (this.snapshot && now !== this.snapshot) this.stop('device');
      else this.snapshot = now;
    } catch { /* System pauses remain observable even without a device list. */ }
    finally { if (this.scan === token) this.scan = null; }
  }
  begin() {
    if (this.held) {
      this.show();
      return false;
    }
    this.requested = this.started = true;
    if (!this.snapshot) this.checkDevices();
    return true;
  }
  pause() {
    this.requested = false;
    this.media.pause();
  }
  silence() {
    try {
      this.media.muted = true;
      this.sound.silence(true);
    } finally {
      this.pause();
    }
  }
  stop(reason, broadcast = true) {
    if (!this.enabled || this.held || !this.started) return;
    const active = this.requested || !this.media.paused;
    this.held = reason;
    this.wasMuted = this.media.muted;
    // Cut both the native and processed paths before any storage or UI work.
    this.silence();
    this.resetDevices();
    if (broadcast) set('headphoneHold',reason);
    this.onHold();
    if (active) this.show();
  }
  show() {
    if (!this.held || this.notice.open) return;
    this.pending = document.hidden || !!document.querySelector('dialog[open]');
    if (this.pending) return;
    $('guardReason').textContent = this.held === 'device' ?
      'Наушники могли отключиться.' : 'Система прервала воспроизведение.';
    this.notice.showModal();
  }
}
