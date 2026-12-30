'use strict';

// Values are in dB, from bass to treble. The neutral profile can play natively.
const profiles = {
  'Оригинал':[0,0,0,0,0], 'Аудиокнига':[-5,-2,2,4,0], 'Ночной':[-4,-1,2,1,-4],
  'Поп':[2,-1,2,3,2], 'Рок':[4,2,-2,3,4], 'Электро':[5,1,-3,2,4],
  'Джаз':[2,2,1,0,3], 'Классика':[1,0,-1,2,3], 'Бас':[6,3,0,-1,0]
};
const frequencies = [80,250,1000,3500,10000];

class PlayerSound {
  constructor(media, read, save) {
    this.media = media;
    this.read = read;
    this.save = save;
    this.Context = window.AudioContext || window.webkitAudioContext;
    this.settings = this.defaults();
    this.inputs = [];
    this.build();
    if (!this.Context) this.unavailable();
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && !this.media.paused && this.context) this.activate();
    });
  }
  defaults() {
    return {name:'Оригинал', gains:[0,0,0,0,0], volume:100, pan:0, enabled:true};
  }
  load(key, title) {
    this.key = 'sound:' + key;
    $('mixFor').textContent = title;
    const settings = this.read(this.key, null);
    this.settings = settings && Array.isArray(settings.gains) && settings.gains.length === 5 &&
      settings.gains.every(x => Number.isFinite(x) && Math.abs(x) <= 9) &&
      Number.isFinite(settings.volume) && settings.volume >= 0 && settings.volume <= 100 &&
      Number.isFinite(settings.pan) && Math.abs(settings.pan) <= 100 ? settings : this.defaults();
    this.update(false);
  }
  build() {
    for (const [name, gains] of Object.entries(profiles)) {
      const button = document.createElement('button');
      button.textContent = name;
      button.onclick = () => {
        Object.assign(this.settings, {name, gains:gains.slice(), enabled:true});
        this.update();
      };
      $('presets').append(button);
    }
    for (const [i, hz] of frequencies.entries()) {
      const label = document.createElement('label');
      const slider = document.createElement('input');
      const value = document.createElement('output');
      const name = document.createElement('span');
      Object.assign(slider, {type:'range', min:'-9', max:'9', step:'1', value:'0'});
      slider.setAttribute('aria-label', hz + ' Гц');
      slider.setAttribute('aria-orientation','vertical');
      name.textContent = hz < 1000 ? hz + ' Гц' : String(hz/1000).replace('.',',') + ' кГц';
      slider.oninput = () => {
        this.settings.gains[i] = +slider.value;
        this.settings.name = 'Вручную';
        this.settings.enabled = true;
        this.update();
      };
      label.append(value, slider, name);
      $('bands').append(label);
      this.inputs.push({slider, value});
    }
    $('mix').onclick = () => $('mixer').showModal();
    $('closeMix').onclick = $('doneMix').onclick = () => $('mixer').close();
    $('eqPower').onclick = () => { this.settings.enabled = !this.settings.enabled; this.update(); };
    $('volume').oninput = () => { this.settings.volume = +$('volume').value; this.update(); };
    $('pan').oninput = () => { this.settings.pan = +$('pan').value; this.update(); };
    $('resetMix').onclick = () => { this.settings = this.defaults(); this.update(); };
  }
  update(save = true) {
    const {name, gains, enabled, volume, pan} = this.settings;
    const active = enabled && name !== 'Оригинал';
    $('mixName').textContent = active ? name : '';
    $('mixName').hidden = !active;
    $('mix').classList.toggle('tuned', active || pan !== 0 || volume !== 100);
    $('eqPower').setAttribute('aria-checked', String(enabled));
    $('mixer').classList.toggle('bypass', !enabled);
    for (const button of $('presets').children) {
      button.setAttribute('aria-pressed', String(enabled && button.textContent === name));
    }
    const y = gains.map(g => 50 - g * 50 / 9);
    let path = 'M0 ' + y[0] + ' H10';
    this.inputs.forEach(({slider, value}, i) => {
      slider.value = gains[i];
      value.textContent = (gains[i] > 0 ? '+' : '') + gains[i] + ' дБ';
      slider.setAttribute('aria-valuetext',value.textContent);
      if (i) path += ' C' + (i*20) + ' ' + y[i-1] + ' ' + (i*20) + ' ' + y[i] + ' ' + (10+i*20) + ' ' + y[i];
    });
    $('eqCurve').setAttribute('d',path+' H100');
    $('eqFill').setAttribute('d',path+' H100 V100 H0 Z');
    $('volume').value = volume;
    $('pan').value = pan;
    $('level').textContent = volume + '%';
    $('stereo').textContent = pan ? (pan<0 ? 'Л ' : 'П ') + Math.abs(pan) : 'Центр';
    $('volume').setAttribute('aria-valuetext',$('level').textContent);
    $('pan').setAttribute('aria-valuetext',pan ? Math.abs(pan) + '% ' + (pan<0?'влево':'вправо') : 'По центру');
    for (const [id,pct] of [['volume',volume],['pan',(pan+100)/2]]) $(id).style.setProperty('--fill',pct+'%');
    if (save) {
      this.save(this.key, this.settings);
      this.activate();
    }
    this.apply();
  }
  unavailable() {
    this.failed = true;
    $('mixWarning').hidden = false;
    $('mixWarning').textContent = 'Обработка звука недоступна в этом браузере. Можно слушать оригинал.';
    $('mixer').querySelectorAll('#presets button, input, #eqPower').forEach(el=>el.disabled=true);
  }
  // Called in a user gesture. No audio graph for untreated playback unless the
  // user selects the live spectrum. Keep a single source for the media element.
  activate(spectrum = false) {
    if (this.failed) return;
    const s = this.settings;
    if (!this.context && !spectrum && !(s.enabled && s.name !== 'Оригинал') && s.volume === 100 && !s.pan) return;
    try {
      if (!this.context) {
        const ctx = this.context = new this.Context();
        this.filters = frequencies.map((hz,i)=>{
          const band = ctx.createBiquadFilter();
          band.type = i === 0 ? 'lowshelf' : i === 4 ? 'highshelf' : 'peaking';
          band.frequency.value = Math.min(hz,ctx.sampleRate*.45);
          band.Q.value = .85;
          return band;
        });
        this.pan = ctx.createStereoPanner?.();
        $('panRow').hidden = !this.pan;
        this.master = ctx.createGain();
        this.analyser = ctx.createAnalyser();
        this.analyser.fftSize = 2048;
        this.analyser.smoothingTimeConstant = .78;
        this.bins = new Uint8Array(this.analyser.frequencyBinCount);
        // Separate from the volume control so that a preset or a pending gain
        // ramp cannot turn sound back on during a headphone interruption.
        this.outputGate = ctx.createGain();
        this.outputGate.gain.value = this.silenced ? 0 : 1;
        const chain = [...this.filters, this.pan, this.master, this.analyser, this.outputGate, ctx.destination].filter(Boolean);
        for (let i=1; i<chain.length; i++) chain[i-1].connect(chain[i]);
        this.onContext?.(ctx);
        this.apply(true);
      }
      const ctx = this.context;
      const connect = () => {
        if (this.source || ctx.state !== 'running') return;
        this.source = ctx.createMediaElementSource(this.media);
        this.source.connect(this.filters[0]);
      };
      if (ctx.state === 'running') connect();
      else ctx.resume().then(connect).catch(()=>this.unavailable());
    } catch { this.unavailable(); }
  }
  silence(value) {
    this.silenced = value;
    if (this.outputGate) this.outputGate.gain.value = value ? 0 : 1;
  }
  apply(immediate = false) {
    if (!this.master || this.failed) return;
    const {enabled, gains, volume, pan, name} = this.settings;
    const t = this.context.currentTime;
    const ramp = (param, value) => {
      if (immediate) param.value = value;
      else param.setTargetAtTime(value, t, .022);
    };
    this.filters.forEach((filter,i)=>ramp(filter.gain, enabled ? gains[i] : 0));
    if (this.pan) ramp(this.pan.pan, pan/100);
    // Leave headroom for overlapping boosts and the stereo downmix.
    const boost = enabled ? Math.max(0,...gains)*1.25 + (name === 'Ночной' ? 5 : 0) : 0;
    const trim = boost + (this.pan ? 3*Math.abs(pan)/100 : 0);
    ramp(this.master.gain, Math.pow(volume/100,1.4) * Math.pow(10,-trim/20));
  }
  spectrum() {
    if (!this.source || this.context.state !== 'running') return null;
    this.analyser.getByteFrequencyData(this.bins);
    return this.bins;
  }
}
