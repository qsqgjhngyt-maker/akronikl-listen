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
    this.record.width = this.record.height = 400;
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
  label() {
    const [,horizon,light,ink]=this.colors;
    const r=this.record.getContext('2d');
    r.clearRect(0,0,400,400);
    r.fillStyle='#090814';r.beginPath();r.arc(200,200,199,0,Math.PI*2);r.fill();
    for (let i=72;i<199;i+=3) {
      r.strokeStyle=i%21===0?'#81849983':'#74718c4d';
      r.beginPath();r.arc(200,200,i,0,2*Math.PI);r.stroke();
    }
    r.fillStyle=horizon;r.beginPath();r.arc(200,200,66,0,2*Math.PI);r.fill();
    r.fillStyle=light;r.beginPath();r.arc(200,200,60,Math.PI*.88,Math.PI*1.92);r.fill();
    r.strokeStyle=ink;r.lineWidth=2;
    r.beginPath();r.arc(200,200,57,0,2*Math.PI);r.stroke();
    r.fillStyle=ink;
    for (let i=-3;i<=3;i++){
      const h=[23,11,18,7][Math.abs(i)];
      r.fillRect(199+i*6,170-h/2,3,h);
    }
    r.fillRect(182,233,36,3);r.fillRect(189,239,22,2);
    r.beginPath();r.arc(200,200,8,0,2*Math.PI);r.fill();
    r.fillStyle='#ece3d3';r.beginPath();r.arc(200,200,4,0,2*Math.PI);r.fill();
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
  draw(c,h,t,slide) {
    const [sky,horizon,,ink]=this.colors;
    const g=c.createLinearGradient(0,0,640,h);
    g.addColorStop(0,sky);g.addColorStop(.56,ink);g.addColorStop(1,'#120e20');
    c.fillStyle=g;c.fillRect(0,0,640,h);
    const glow=c.createRadialGradient(390,0,0,390,h*.2,500);
    glow.addColorStop(0,horizon+'88');glow.addColorStop(1,horizon+'00');
    c.fillStyle=glow;c.fillRect(0,0,640,h);
    c.translate(320,h/2-9);
    const scale=Math.min(1.13,h/364);
    c.scale(scale,scale);
    c.save();
    c.translate(112-62*slide,0);
    c.save();c.rotate(t*.91);
    c.drawImage(this.record,-145,-145,290,290);
    c.restore();
    if (c.createConicGradient) {
      const shine=c.createConicGradient(.48,0,0);
      ['#ffffff00','#dcd8ff30','#ffffff00','#ffffff00','#ffffff00','#fff2ec42','#ffffff00','#ffffff00','#ffffff00']
        .forEach((color,i)=>shine.addColorStop(i/8,color));
      c.strokeStyle=shine;c.lineWidth=94;c.beginPath();c.arc(0,0,96,0,Math.PI*2);c.stroke();
    }
    c.restore();
    c.save();
    c.translate(-256,-150);
    c.shadowColor='#040513c9';c.shadowBlur=21;c.shadowOffsetX=10;c.shadowOffsetY=8;
    c.drawImage(this.sleeve,0,0,300,300);
    c.restore();
    c.fillStyle='#ffffff35';c.fillRect(-255,-150,4,300);
    c.fillStyle='#09061e55';c.fillRect(-249,-150,2,300);
    c.strokeStyle='#ffffff3b';c.lineWidth=1;c.strokeRect(-256,-150,300,300);
  }
}
