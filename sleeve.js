'use strict';

// Read only the current record's embedded JPEG/PNG. Never resolve external
// artwork URLs, even when the ID3 tag explicitly points to one.
const readSleeve = (() => {
  const limit = 6 * 1024 * 1024;
  const syncSize = (a,i) => (a[i]<<21) | (a[i+1]<<14) | (a[i+2]<<7) | a[i+3];
  const read = async (file,from,to) => new Uint8Array(await file.slice(from,to).arrayBuffer());
  async function id3(file) {
    const header = await read(file,0,10);
    if (String.fromCharCode(...header.subarray(0,3)) !== 'ID3') return;
    const version = header[3], size = syncSize(header,6);
    if ((version !== 3 && version !== 4) || size <= 0 || size > limit || header[5]&128) return;
    const a = await read(file,10,10+size);
    const v = new DataView(a.buffer);
    const length = i => version === 4 ? syncSize(a,i) : v.getUint32(i);
    let pos = header[5]&64 ? length(0)+(version===3 ? 4 : 0) : 0;
    let alternate;
    for (let i=0; i<256 && pos+10<=a.length; i++) {
      const name = v.getUint32(pos);
      const end = pos + 10 + length(pos+4);
      if (!name || end <= pos+10 || end > a.length) break;
      if (name === 0x41504943 && !a[pos+9]) { // APIC
        const encoding = a[pos+10];
        const mimeEnd = a.indexOf(0,pos+11);
        if (mimeEnd<0 || mimeEnd+2>=end) break;
        const kind = a[mimeEnd+1];
        const step = (encoding === 1 || encoding === 2) ? 2 : 1;
        let data = mimeEnd+2;
        while (data<end && (a[data] || (step===2 && a[data+1]))) data+=step;
        data+=step;
        if (data<end) {
          const image = a.subarray(data,end);
          if (kind===3) return image;
          if (kind===0) alternate=image;
        }
      }
      pos=end;
    }
    return alternate;
  }
  // Bound both the compressed payload and its dimensions before decoding.
  function dimensions(a) {
    const v = new DataView(a.buffer,a.byteOffset,a.length);
    if (v.getUint32(0)===0x89504e47 && v.getUint32(4)===0x0d0a1a0a) {
      return ['image/png',v.getUint32(16),v.getUint32(20)];
    }
    if (v.getUint16(0)!==0xffd8) return [];
    for (let i=2; i+9<a.length && a[i]===255; ) {
      const code=a[i+1], size=v.getUint16(i+2);
      if (code>=192 && code<=195) return ['image/jpeg',v.getUint16(i+7),v.getUint16(i+5)];
      if (size<2 || code===218) break;
      i+=size+2;
    }
    return [];
  }
  return async file => {
    if (!window.createImageBitmap) return;
    const a = /\.m4[ab]$/i.test(file.name) ? await window.readMp4Artwork(file) :
      /\.mp3$/i.test(file.name) ? await id3(file) : null;
    if (!a || a.length<24 || a.length>limit) return;
    const [type,w,h] = dimensions(a);
    if (!type || !w || !h || w*h>16000000 || Math.max(w,h)>6000) return;
    const scale=Math.min(1,512/Math.max(w,h));
    return createImageBitmap(new Blob([a],{type}),{
      resizeWidth:Math.max(1,Math.round(w*scale)), resizeHeight:Math.max(1,Math.round(h*scale))
    });
  };
})();

// Paint the cover, highlights and record once per change. Only the label and
// record markings rotate. The light and the sleeve stay fixed in the scene.
class Vinyl {
  constructor() {
    this.sleeve = document.createElement('canvas');
    this.sleeve.width = this.sleeve.height = 400;
    this.record = document.createElement('canvas');
  }
  prepare(file) {
    const seed = Array.from(file?.name || '').reduce((n,ch)=>(n*31+ch.charCodeAt(0))>>>0,0);
    const palettes = [
      ['#492742','#e17a62','#ffdd8a','#311934'],
      ['#191f4a','#9474de','#ffc89d','#241e48'],
      ['#14345c','#37bfa9','#fdcd89','#0f3442'],
      ['#42355e','#dc769e','#ffd88e','#462444']
    ];
    const [sky,horizon,light,ink] = this.colors=palettes[seed%palettes.length];
    const c = this.sleeve.getContext('2d');
    const g = c.createLinearGradient(0,0,0,400);
    g.addColorStop(0,sky);g.addColorStop(.7,horizon);g.addColorStop(1,ink);
    c.fillStyle=g;c.fillRect(0,0,400,400);
    c.fillStyle=light;
    c.beginPath();c.arc(226,172,91,0,Math.PI*2);c.fill();
    c.fillStyle=ink;
    for (let j=0;j<4;j++) {
      c.globalAlpha=.3+j*.22;
      c.beginPath();c.moveTo(0,400);
      for(let x=0;x<=400;x+=3){
        c.lineTo(x,213+37*j+32*Math.sin(x*.014+j*7.5+seed)+13*Math.cos(x*.043+j*9));
      }
      c.lineTo(400,400);c.fill();
    }
    c.globalAlpha=1;
    c.fillStyle='#ffebbd';
    c.font='bold 15px sans-serif';
    c.fillText('A K R O N I K L',25,40);
    for (let i=0;i<44;i++){
      const x=(i*31.333+7)%400, y=(i*i*1.64+67)%190;
      if (y>53 || x>160) c.fillRect(x,y,1+i%3,1+i%3);
    }
    c.fillStyle=light;
    for(let i=-4;i<=4;i++){
      const h=[37,17,28,16,8][Math.abs(i)];
      c.fillRect(49+i*6,355-h/2,3,h);
    }
    this.label();
  }
  // Separate the stationary studio reflection from the rotating label to
  // avoid aliasing the fine grooves at 33 1/3 RPM.
  label() {
    if (this.grooves) return;
    this.grooves=true;
    const r=this.record.getContext('2d');
    this.record.width=this.record.height=1024;
    r.translate(512,512);
    const disc=(radius,fill)=>{
      r.fillStyle=fill;r.beginPath();r.arc(0,0,radius,0,Math.PI*2);r.fill();
    };
    const highlight=(start,colors)=>{
      if(!r.createConicGradient) return colors[0];
      const g=r.createConicGradient(start,0,0);
      colors.forEach((color,i)=>g.addColorStop(i/(colors.length-1),color));
      return g;
    };
    disc(510,'#080609');
    disc(508,highlight(.48,['#292525','#f2dcc4','#554e48','#15151b','#678897','#13131b','#eee0cc','#383037','#292525']));
    disc(505,'#090911');
    disc(493,highlight(.57,['#09080a','#0c0b0b','#262322','#655a51','#211d1c','#08080b','#0e0e14','#08080c','#0b0a0c',
      '#191c21','#394655','#191e24','#101114','#0c0b0e','#09090c','#0b0b10','#09080a']));
    for(let i=190;i<495;i+=1.8) {
      r.lineWidth=.84;
      r.strokeStyle='rgba(255,239,205,'+(.06+.069*Math.sin(i*65)+.028*Math.sin(i*.086))+')';
      r.beginPath();r.arc(0,0,i,0,Math.PI*2);r.stroke();
    }
    for(const i of [187,201,245,303,370,432,492,502]) {
      r.lineWidth=i===187 ? 6:3.3;r.strokeStyle='#040406ad';
      r.beginPath();r.arc(0,0,i,0,Math.PI*2);r.stroke();
      r.lineWidth=1.1;r.strokeStyle='#fff5e441';
      r.beginPath();r.arc(0,0,i-2.3,0,Math.PI*2);r.stroke();
    }
    disc(182,'#07080a');disc(171,'#121214');
    r.strokeStyle='#ffffff48';r.lineWidth=1;
    r.beginPath();r.arc(0,0,169,0,Math.PI*2);r.stroke();
  }
  platter(c,x,y,radius,t) {
    c.save();c.translate(x,y);c.scale(radius/512,radius/512);
    c.drawImage(this.record,-512,-512);
    c.save();
    c.rotate(t*Math.PI*2/1.8);
    c.beginPath();c.arc(0,0,166,0,Math.PI*2);c.clip();
    c.fillStyle=this.colors[1];c.fillRect(-166,-166,332,332);
    c.drawImage(this.sleeve,-166,-166,332,332);
    c.strokeStyle='#eed4ad85';c.lineWidth=2;
    c.beginPath();c.arc(0,0,157,0,Math.PI*2);c.stroke();
    c.fillStyle='#fff0ca';c.textAlign='center';c.font='bold 13px sans-serif';
    c.fillText('A K R O N I K L',0,115);
    c.restore();
    c.strokeStyle='#0006';c.lineWidth=2;
    c.beginPath();c.arc(0,0,42,0,Math.PI*2);c.stroke();
    c.fillStyle='#070609';c.beginPath();c.arc(0,0,14,0,Math.PI*2);c.fill();
    const pin=c.createRadialGradient(-5,-4,0,0,0,12);
    pin.addColorStop(0,'#fff9e4');pin.addColorStop(.35,'#e4dbc8');pin.addColorStop(.83,'#655d56');pin.addColorStop(1,'#eee8dd');
    c.fillStyle=pin;c.beginPath();c.arc(0,0,11,0,Math.PI*2);c.fill();
    c.restore();
  }
  jacket(c,x,y,size,angle) {
    c.save();c.translate(x,y);c.rotate(angle);
    c.scale(size/400,size/400);
    c.shadowColor='#0d0405d6';c.shadowOffsetX=size*.026;c.shadowOffsetY=size*.035;c.shadowBlur=size*.075;
    c.fillStyle='#1d161a';c.fillRect(-200,-198,401,401);
    c.shadowColor='transparent';
    c.drawImage(this.sleeve,-200,-200);
    const foil=c.createLinearGradient(-187,-198,176,206);
    foil.addColorStop(0,'#fff0cd25');foil.addColorStop(.38,'#f4e5be08');
    foil.addColorStop(.72,'#16112316');foil.addColorStop(1,'#0b081552');
    c.fillStyle=foil;c.fillRect(-200,-200,400,400);
    c.fillStyle='#ffffff26';c.fillRect(-199,-200,5,400);
    c.fillStyle='#09061e55';c.fillRect(-193,-200,2,400);
    c.strokeStyle='#ffffff54';c.lineWidth=1;c.strokeRect(-200,-200,400,400);
    c.restore();
  }
  artwork(bitmap) {
    const c=this.sleeve.getContext('2d');
    const {width:w,height:h}=bitmap;
    // Sample a small thumbnail once. Give more weight to colourful areas
    // than to white margins or dark backgrounds.
    const swatch=document.createElement('canvas');
    swatch.width=swatch.height=12;
    const sample=swatch.getContext('2d');
    sample.drawImage(bitmap,0,0,12,12);
    const pixels=sample.getImageData(0,0,12,12).data;
    const rgb=[0,0,0];
    let total=0;
    for(let i=0;i<pixels.length;i+=4) {
      const [r,g,b,a]=pixels.subarray(i,i+4);
      const weight=(Math.max(r,g,b)-Math.min(r,g,b))*a/255;
      total+=weight;
      rgb.forEach((_,j)=>rgb[j]+=pixels[i+j]*weight);
    }
    if (total>1200) {
      const tint=(amount,base)=>'#'+rgb.map(n=>Math.round(base+amount*n/total).toString(16).padStart(2,'0')).join('');
      this.colors=[tint(.38,17),tint(.78,53),tint(.33,170),tint(.18,13)];
      this.label();
    }
    const scale=400/Math.max(w,h);
    c.fillStyle=this.colors[3];c.fillRect(0,0,400,400);
    c.drawImage(bitmap,200-w*scale/2,200-h*scale/2,w*scale,h*scale);
  }
  // Cache the wood, machined edges, platter and hardware. Only the stylus
  // and label need a different transform every frame.
  cabinet() {
    const deck=this.deck=document.createElement('canvas');
    deck.width=1500;deck.height=1209;
    const c=deck.getContext('2d');
    c.scale(1.5,1.5);
    const box=(x,y,w,h,r,color)=>{
      c.fillStyle=color;c.beginPath();
      if (c.roundRect) c.roundRect(x,y,w,h,r);
      else c.rect(x,y,w,h);
      c.fill();
    };
    const gr=(g,colors)=>{colors.forEach((f,i)=>g.addColorStop(i/(colors.length-1),f));return g;};
    const metal=['#0c0e15','#4e4846','#b2a492','#443e39','#c1b4a1','#fff4df','#aaa295','#3b4046','#151921','#0c0e15'];
    const edge=gr(c.createLinearGradient(47,0,799,755),metal);
    const slate=gr(c.createLinearGradient(40,-70,770,870),['#69615b','#463f3a','#211e1e','#141315','#16181b','#24242a']);
    box(0,0,1000,806,39,'#0a090c');
    box(1,0,998,799,39,edge);
    box(5,4,990,791,36,'#17161a');
    box(7,6,986,787,35,slate);
    c.save();c.beginPath();c.roundRect(7,6,986,787,35);c.clip();
    for(let i=8;i<795;i++){
      c.fillStyle=i%3?'#fff6c407':'#03020719';c.fillRect(0,i,1000,.68);
    }
    c.restore();
    const ring=(x,y,r,fill)=>{
      if (fill==='silver') fill=c.createConicGradient?gr(c.createConicGradient(.62,x,y),metal):edge;
      c.fillStyle=fill;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill();
    };
    const screw=(x,y)=>{
      ring(x+1,y+1,7,'#9c9182');ring(x,y,7,'#121113');ring(x,y,5,'silver');
      c.save();c.translate(x,y);c.rotate(-.57);c.fillStyle='#1a1818';c.fillRect(-4,-1,8,2);c.restore();
    };
    c.shadowColor='#000a';c.shadowBlur=22;c.shadowOffsetY=12;
    ring(392,398,365,'#070607');
    c.shadowColor='transparent';
    ring(392,398,364,'silver');ring(392,398,362,'#242323');
    for(let r=360;r>346;r-=4) {
      ring(392,398,r,'silver');
      ring(392,398,r-2,'#141212');
    }
    ring(392,398,346,'#03040a');
    c.save();
    c.translate(392,398);
    for(let i=0;i<190;i++){
      c.rotate(2*Math.PI/190);c.fillStyle='#f4eede75';c.fillRect(349,0,8,2.25);
    }
    c.restore();
    ring(868,176,81,'#100d0f');ring(868,176,77,'silver');ring(868,176,70,'#242426');
    ring(868,176,59,'#101012');ring(868,176,50,'silver');ring(868,176,44,'#15161a');
    ring(868,176,38,'silver');
    box(895,387,43,133,11,'#0c0d12');box(899,391,34,125,9,'#3c3c3d');
    box(907,400,17,91,6,'#0b0a0d');box(905,475,21,31,4,edge);
    screw(917,501);screw(837,126);screw(818,216);screw(926,184);
    const knob=(x,y,r)=>{
      c.fillStyle='#05050788';ring(x+4,y+6,r+3,c.fillStyle);
      ring(x,y,r+3,'#080708');ring(x,y,r,'silver');ring(x,y,r-4,'#28272a');
      ring(x,y,r-6,'silver');ring(x,y,r-9,'#1f1e20');ring(x,y,r-10,'silver');
      c.fillStyle='#fef9f4';c.fillRect(x-1.5,y-r+5,3,r*.35);
    };
    knob(874,683,46);knob(76,711,32);
    c.fillStyle='#fff3d8af';c.textAlign='center';c.font='bold 14px sans-serif';
    c.fillText('33',54,659);c.fillText('45',97,659);
    c.fillText('A K R O N I K L',874,763);
    c.fillStyle='#fff1d9c7';c.font='bold 19px sans-serif';
    c.fillText('A K R O N I K L',127,64);
    c.fillStyle='#fff4cd74';c.fillRect(57,76,140,1);
    ring(793,692,9,'#060507');ring(793,692,6,'#fc6528');
    const led=c.createRadialGradient(793,692,0,793,692,31);
    led.addColorStop(0,'#ffb273cc');led.addColorStop(1,'#ff571200');
    ring(793,692,31,led);
    screw(29,30);screw(29,770);screw(971,30);screw(971,770);
    this.arm=document.createElement('canvas');
    this.arm.width=1120;this.arm.height=144;
    const a=this.arm.getContext('2d');
    a.scale(1.5,1.5);a.translate(139,49);
    const rect=(x,y,w,h,f)=>{a.fillStyle=f;a.fillRect(x,y,w,h);};
    const steel=(y,h)=>gr(a.createLinearGradient(0,y,0,y+h),['#09090a','#454344','#a79a8b','#eee2c9','#f9f4e9','#767478','#25242a','#676363','#161514']);
    rect(-104,-12,622,24,steel(-12,24));
    rect(-128,-34,82,68,steel(-34,68));
    for(let i=-127;i<=-97;i+=3)rect(i,-34,1.5,68,'#15161a9c');
    rect(-97,-35,5,70,'#100e0e');rect(-55,-35,4,70,'#111');
    rect(-35,-28,81,56,steel(-28,56));
    rect(23,-28,6,56,'#2c2827');rect(40,-23,32,46,steel(-23,46));
    rect(50,-23,5,46,'#13141b');rect(72,-13,9,26,'#211f22');
    rect(435,-14,30,28,steel(-14,28));rect(461,-15,6,30,'#110e0b');
    a.translate(466,0);a.rotate(-.23);
    rect(0,-21,85,42,steel(-21,42));rect(9,-17,77,34,'#131418');
    rect(31,-15,55,30,'#272830');rect(72,-16,20,32,'#bc5731');rect(80,-16,6,32,'#e5af6b');
    rect(27,-42,8,28,'#aca297');rect(25,-44,22,5,'#e1cfb1');
    for(const i of [-9,9]){a.fillStyle='#aea697';a.beginPath();a.arc(20,i,4.5,0,Math.PI*2);a.fill();}
  }
  draw(c,w,h,t,slide,media,full) {
    c.save();
    c.imageSmoothingQuality='high';
    if(!full) {
      c.translate(w/2,h*.477);
      const k=Math.min(w/612,h/366);
      c.scale(k,k);
      c.save();c.translate(107-55*slide,0);
      c.shadowColor='#12080edd';c.shadowBlur=19;c.shadowOffsetY=6;
      c.fillStyle='#030308';c.beginPath();c.arc(0,0,149,0,Math.PI*2);c.fill();
      c.restore();
      this.platter(c,107-55*slide,0,150,t);
      this.jacket(c,-101,0,305,-.046);
    } else {
      if (!this.deck) this.cabinet();
      // Fit the entire platter on narrow phones, with the sleeve next to it.
      const portrait=h>w*1.25,wide=w>h*1.43;
      const k=portrait ? Math.min(w/1015,h/1300):wide ? Math.min(w/1560,h/945):Math.min(w/1120,h/949);
      c.translate(w*.5,h*(portrait ? .435 : .5));c.scale(k,k);
      if (portrait) this.jacket(c,-55,677,633,-.153);
      if (wide) this.jacket(c,-457,20,655,-.137);
      c.translate(wide?-281:-500,-403);
      c.save();
      c.shadowColor='#0c0607dd';c.shadowBlur=k*52;c.shadowOffsetY=31*k;c.shadowOffsetX=k*16;
      c.drawImage(this.deck,0,0,1000,806);
      c.restore();
      this.platter(c,392,398,343,t);
      // Pivot distance and effective arm length fix the stylus travel.
      const fraction=Number.isFinite(media.duration) && media.duration>0 ? Math.min(1,media.currentTime/media.duration):0;
      const radius=323-fraction*174;
      const distance=Math.hypot(476,222), length=550;
      const angle=Math.atan2(222,-476)-Math.acos((distance**2+length**2-radius**2)/(2*distance*length));
      c.save();c.translate(868,176);c.rotate(angle+.035);
      c.shadowColor='#000b';c.shadowBlur=7*k;c.shadowOffsetX=11*k;c.shadowOffsetY=9*k;
      c.drawImage(this.arm,-139,-49,1120/1.5,96);c.restore();
      const pin=c.createRadialGradient(860,165,2,868,176,28);
      ['#ffeed2','#6c6a67','#19191a','#a49680','#373437'].forEach((s,i)=>pin.addColorStop(i*.25,s));
      c.fillStyle=pin;c.beginPath();c.arc(868,176,27,0,Math.PI*2);c.fill();
      const gloss=c.createLinearGradient(0,0,530,740);
      gloss.addColorStop(0,'#ffe2ae12');gloss.addColorStop(.26,'#fdca8911');
      gloss.addColorStop(.53,'#eeab5c00');gloss.addColorStop(1,'#060c1918');
      c.fillStyle=gloss;c.beginPath();
      if (c.roundRect) c.roundRect(0,0,1000,806,38);
      else c.rect(0,0,1000,806);
      c.fill();
    }
    c.restore();
  }
}
