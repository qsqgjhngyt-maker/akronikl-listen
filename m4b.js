(() => {
  'use strict';

  // Only read top-level headers, the movie metadata and any referenced text samples.
  const MAX_METADATA = 32 * 1024 * 1024;
  const MAX_CHAPTERS = 4096;
  const u32 = (view, pos) => view.getUint32(pos);
  const u64 = (view, pos) => u32(view, pos) * 0x100000000 + u32(view, pos + 4);
  const typeAt = (view, pos) => String.fromCharCode(
    view.getUint8(pos), view.getUint8(pos + 1), view.getUint8(pos + 2), view.getUint8(pos + 3)
  );

  function requireValid(condition) {
    if (!condition) throw new Error('Invalid chapter metadata');
  }

  async function slice(file, offset, length) {
    requireValid(Number.isSafeInteger(offset) && offset >= 0 && offset + length <= file.size);
    const data = await file.slice(offset, offset + length).arrayBuffer();
    requireValid(data.byteLength === length);
    return new DataView(data);
  }

  function header(view, pos, available) {
    let size = u32(view, pos);
    const type = typeAt(view, pos + 4);
    const length = size === 1 ? 16 : 8;
    if (size === 1) size = u64(view, pos + 8);
    else if (size === 0) size = available;
    requireValid(Number.isSafeInteger(size) && size >= length && size <= available);
    return { type, size, length };
  }

  async function movie(file) {
    let pos = 0;
    for (let i = 0; i < 512 && pos + 8 <= file.size; i++) {
      const left = file.size - pos;
      const { type, size, length } = header(await slice(file, pos, Math.min(left, 16)), 0, left);
      if (type === 'moov') {
        requireValid(size - length <= MAX_METADATA);
        return slice(file, pos + length, size - length);
      }
      pos += size;
    }
    return null;
  }

  function* children(view, name) {
    if (!view) return;
    let pos = 0;
    for (let i = 0; i < 4096 && pos + 8 <= view.byteLength; i++) {
      const { type, size, length } = header(view, pos, view.byteLength - pos);
      if (type === name) yield new DataView(view.buffer, view.byteOffset + pos + length, size - length);
      pos += size;
    }
  }

  const child = (view, name) => children(view, name).next().value;
  const field = view => u32(view, view.getUint8(0) === 1 ? 20 : 12);

  function chapter(list, view, offset, length, start) {
    requireValid(length > 0 && offset + length <= view.byteLength);
    requireValid(Number.isFinite(start) && start >= 0 && (!list.length || start > list[list.length - 1].start));
    const bytes = new Uint8Array(view.buffer, view.byteOffset + offset, length);
    const encoding = bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be'
      : bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : 'utf-8';
    const title = new TextDecoder(encoding, { fatal: true }).decode(bytes).replace(/\0/g, '').trim();
    requireValid(title.length > 0);
    list.push({ title, start });
  }

  function nero(box) {
    const result = [];
    const version = box.getUint8(0);
    requireValid(version <= 1);
    let pos = version === 1 ? 8 : 4;
    const count = box.getUint8(pos++);
    for (let i = 0; i < count; i++) {
      const ticks = u64(box, pos);
      requireValid(Number.isSafeInteger(ticks));
      const len = box.getUint8(pos + 8);
      chapter(result, box, pos + 9, len, ticks / 10000000);
      pos += 9 + len;
    }
    return result;
  }

  function editOffset(moov, track, scale) {
    const edit = child(child(track, 'edts'), 'elst');
    if (!edit || !u32(edit, 4)) return 0;
    const wide = edit.getUint8(0) === 1;
    const count = u32(edit, 4);
    requireValid(count <= 2);
    let delay = 0;
    for (let i = 0; i < count; i++) {
      const pos = 8 + i * (wide ? 20 : 12);
      const first = wide ? Number(edit.getBigInt64(pos + 8)) : edit.getInt32(pos + 4);
      requireValid(u32(edit, pos + (wide ? 16 : 8)) === 0x10000);
      if (first === -1 && !i) delay = (wide ? u64(edit, pos) : u32(edit, pos)) / field(child(moov, 'mvhd'));
      else {
        requireValid(first >= 0 && i === count - 1);
        return delay - first / scale;
      }
    }
    throw new Error('Empty edit');
  }

  // QuickTime stores chapter titles as length-prefixed samples in a referenced track.
  async function textTrack(file, moov, track) {
    const mdia = child(track, 'mdia');
    const scale = field(child(mdia, 'mdhd'));
    const table = child(child(mdia, 'minf'), 'stbl');
    const kind = typeAt(child(table, 'stsd'), 12);
    requireValid(scale && (kind === 'text' || kind === 'tx3g'));
    const delay = editOffset(moov, track, scale);
    const sizes = child(table, 'stsz');
    const fixed = u32(sizes, 4);
    const count = u32(sizes, 8);
    requireValid(count > 0 && count <= MAX_CHAPTERS);
    const times = child(table, 'stts');
    const starts = [];
    let ticks = 0;
    for (let i = 0; i < u32(times, 4); i++) {
      const samples = u32(times, 8 + i * 8);
      const duration = u32(times, 12 + i * 8);
      requireValid(samples && starts.length + samples <= count);
      for (let j = 0; j < samples; j++) {
        starts.push(delay + ticks / scale);
        ticks += duration;
      }
    }
    requireValid(starts.length === count);

    const wide = child(table, 'co64');
    const offsets = wide || child(table, 'stco');
    const chunks = u32(offsets, 4);
    const map = child(table, 'stsc');
    const entries = u32(map, 4);
    requireValid(chunks && chunks <= count && entries && entries <= chunks && u32(map, 8) === 1);
    const result = [];
    let entry = 0;
    for (let n = 0; n < chunks; n++) {
      if (entry + 1 < entries && u32(map, 8 + (entry + 1) * 12) === n + 1) entry++;
      const samples = u32(map, 12 + entry * 12);
      requireValid(samples && result.length + samples <= count);
      let pos = wide ? u64(offsets, 8 + n * 8) : u32(offsets, 8 + n * 4);
      for (let j = 0; j < samples; j++) {
        const index = result.length;
        const size = fixed || u32(sizes, 12 + index * 4);
        requireValid(size >= 2 && pos + size <= file.size);
        const data = await slice(file, pos, Math.min(size, 65537));
        chapter(result, data, 2, data.getUint16(0), starts[index]);
        pos += size;
      }
    }
    requireValid(result.length === count && entry === entries - 1);
    return result;
  }

  window.readMp4Artwork = async file => {
    const moov = await movie(file);
    const meta = child(child(moov,'udta'),'meta') || child(moov,'meta');
    if (!meta || meta.byteLength < 12) return;
    // The FullBox version/flags precede the iTunes metadata atoms.
    const items = child(new DataView(meta.buffer,meta.byteOffset+4,meta.byteLength-4),'ilst');
    const data = child(child(items,'covr'),'data');
    if (data && data.byteLength > 8) return new Uint8Array(data.buffer,data.byteOffset+8,data.byteLength-8);
  };

  window.readM4bChapters = async file => {
    let list = [];
    try {
      const moov = await movie(file);
      if (!moov) return list;
      const box = child(child(moov, 'udta'), 'chpl') || child(moov, 'chpl');
      if (box) {
        try { list = nero(box); } catch { /* Try the alternate text track. */ }
        if (list.length && list.length < 255) return list;
      }
      const ids = new Set();
      const tracks = Array.from(children(moov, 'trak'));
      for (const track of tracks) {
        const refs = child(child(track, 'tref'), 'chap');
        if (refs && refs.byteLength <= MAX_CHAPTERS * 4) {
          for (let pos = 0; pos + 4 <= refs.byteLength; pos += 4) ids.add(u32(refs, pos));
        }
      }
      for (const track of tracks) {
        if (!ids.has(field(child(track, 'tkhd')))) continue;
        try {
          const chapters = await textTrack(file, moov, track);
          if (chapters.length >= list.length) return chapters;
        } catch { /* Another referenced track may be usable. */ }
      }
    } catch { /* Metadata is optional. Keep plain file playback available. */ }
    return list;
  };
})();
