'use strict';
const $ = id => document.getElementById(id);
const audio = $('sound');
const namespace = 'akronikl:' + new URL('.', location.href).pathname;
const prefix = namespace + ':';
const AUDIO = 'akronikl-audio-v1';
const standalone = matchMedia('(display-mode: standalone)');
const installed = () => standalone.matches || navigator.standalone === true;
const isApple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const pad = n => String(n).padStart(2, '0');
const pretty = t => {
  if (!(t >= 0 && Number.isFinite(t))) return '–:––';
  const n = Math.floor(t);
  return (n >= 3600 ? Math.floor(n / 3600) + ':' : '') + pad(Math.floor(n / 60) % 60) + ':' + pad(n % 60);
};
const message = (text = '') => {
  $('status').textContent = text;
  $('status').hidden = !text;
};
function get(key, other) {
  try { return JSON.parse(localStorage.getItem(prefix + key)) ?? other; } catch { return other; }
}
function set(key, value) {
  try { localStorage.setItem(prefix + key, JSON.stringify(value)); }
  catch { message('Браузер запретил сохранять место и закладки.'); }
}
function element(tag, text, className) {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  if (className) el.className = className;
  return el;
}
function dialog(title, text, action, done, memo = false) {
  const modal = $('modal');
  if (modal.open) return;
  $('heading').textContent = title;
  $('message').textContent = text;
  $('cancel').hidden = !done;
  $('memo').hidden = !memo;
  $('memo').value = '';
  $('ok').textContent = action || 'Понятно';
  modal.returnValue = '';
  modal.onclose = () => { if (modal.returnValue === 'yes' && done) done($('memo').value.trim()); };
  modal.showModal();
  if (memo) $('memo').focus();
}
let installer, pendingSeek = null, volatile = false;
$('install').hidden = installed();
window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  installer = e;
  $('install').hidden = installed();
});
window.addEventListener('appinstalled', () => { $('install').hidden = true; installer = null; });
$('install').onclick = async () => {
  if (installer) {
    const prompt = installer;
    installer = null;
    try { await prompt.prompt(); await prompt.userChoice; return; } catch {}
  }
  const instructions = isApple ?
    'В Safari нажмите «Поделиться» и выберите «На экран Домой». Если есть переключатель «Открывать как веб-приложение», включите его. Нажмите «Добавить».\n\nОткройте плеер с домашнего экрана и выберите файлы в приложении.' :
    /android/i.test(navigator.userAgent) ?
    'Откройте страницу в Chrome. В меню ⋮ выберите «Добавить на главный экран», затем «Установить». Если доступен только ярлык, его тоже можно добавить.' :
    'В Chrome или Edge нажмите значок установки в адресной строке. Либо откройте меню браузера и выберите установку сайта как приложения.\n\nВ Safari на Mac выберите «Файл» → «Добавить в Dock».';
  dialog('Установить плеер', instructions);
};
$('help').onclick = () => dialog('Как слушать', [
  'Выберите музыку или аудиокнигу. Плеер упорядочит треки по именам файлов. Если в книге есть оглавление, вы увидите список глав.',
  'Нажмите «Вперемешку», чтобы слушать треки или главы в случайном порядке. Когда прозвучит весь список, плеер перемешает его заново и продолжит без остановки. Нажмите ещё раз, чтобы вернуться к обычному порядку.',
  '«Повтор» зацикливает текущий трек или главу. Если обе кнопки золотые, выключите «Повтор», чтобы продолжить в случайном порядке.',
  'Плеер запоминает место. Кнопки «15» перематывают запись. Нажмите «Закладка», чтобы сохранить момент и добавить заметку.',
  'Файлы с устройства и заметки хранятся в этом браузере. Очистка данных сайта может их удалить. Сохраните оригиналы отдельно.',
  published?.tracks.length ? 'Для прослушивания книги автора без сети нажмите «Скачать» и дождитесь окончания загрузки.' : ''
].filter(Boolean).join('\n\n'));

let registration;
if ('serviceWorker' in navigator) {
  registration = navigator.serviceWorker.register('./sw.js', {updateViaCache:'none'}).then(reg => {
    if (reg.active) reg.update().catch(() => {});
    return navigator.serviceWorker.ready;
  }).catch(() => null);
}

let db;
function filesInBrowser(value) {
  if (!db) db = new Promise((resolve, reject) => {
    const open = indexedDB.open(namespace, 1);
    open.onupgradeneeded = () => open.result.createObjectStore('books');
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  return db.then(base => new Promise((resolve, reject) => {
    const tx = base.transaction('books', value === undefined ? 'readonly' : 'readwrite');
    const table = tx.objectStore('books');
    const op = value === undefined ? table.get('last') : value === null ? table.delete('last') : table.put(value, 'last');
    tx.oncomplete = () => resolve(op.result);
    tx.onabort = () => reject(tx.error);
    tx.onerror = () => reject(tx.error);
  }));
}
let published, localFiles, book, current = -1, key, marks = [], objectUrls = [];
let changing = false, saving = false, rows = [], ready = false;
let repeatOne = false, shuffle = null, chapterTimer;
const track = () => book?.tracks[current];
const position = () => Math.max(0, audio.currentTime - (track()?.start || 0));
const length = () => track()?.seconds || 0;
const stem = file => file.name.replace(/\.[^.]+$/, '');
const remote = () => book && book === published;
const hasChapters = () => book?.continuous || remote();
const heading = i => (hasChapters() ? 'Глава ' : 'Трек ') + (i + 1);
function storePosition() {
  if (!ready || !track()) return;
  set('time:' + key, [current, position()]);
}
function refreshHint() {
  $('hint').textContent = remote() ? 'Место и закладки сохраняются здесь' :
    volatile ? 'Копия не сохранилась. При следующем запуске выберите файл снова.' : 'Ваши файлы остаются на устройстве';
  $('forget').hidden = !book;
  $('forget').textContent = remote() ? 'Удалить загрузку' : 'Убрать из плеера';
  $('original').hidden = remote() ? !localFiles : !published?.tracks.length;
  $('original').textContent = remote() ? 'Мои файлы' : 'Книга автора';
  $('save').hidden = !remote();
}
function clearBook() {
  storePosition();
  ready = false;
  shuffle = null;
  setRepeat(false);
  pendingSeek = null;
  audio.pause();
  audio.removeAttribute('src');
  audio.load();
  objectUrls.forEach(url => URL.revokeObjectURL(url));
  objectUrls = [];
  book = null;
  current = -1;
  $('player').hidden = $('library').hidden = true;
  $('empty').hidden = false;
  document.title = 'Akronikl · Аудиоплеер';
  if ('mediaSession' in navigator) navigator.mediaSession.metadata = null;
  refreshHint();
}
function localBook(files) {
  const list = files.map(file => {
    const source = /\.m4[ab]$/i.test(file.name) ? file.slice(0, file.size, 'audio/mp4') : file;
    const url = URL.createObjectURL(source);
    objectUrls.push(url);
    return {title:stem(file).replace(/^\d+\s*[-–—.]\s*/, ''), src:url, start:0};
  });
  return {
    artist: 'На устройстве',
    title: files.length === 1 ? stem(files[0]).replace(/\s*[–—-]\s*главы\s+\d+.*$/i, '') : 'Мой плейлист',
    tracks:list,
    id: 'files:' + JSON.stringify(files.map(f => [f.name, f.size, f.lastModified]))
  };
}
async function useFiles(files, persist) {
  const chapters = files.length === 1 && /\.m4[ab]$/i.test(files[0].name) ?
    await window.readM4bChapters(files[0]).catch(() => []) : [];
  clearBook();
  localFiles = files;
  if (persist) volatile = false;
  const source = localBook(files);
  if (chapters.length) {
    const src = source.tracks[0].src;
    source.tracks = chapters.map(({title,start},i) => ({
      src, start, title:title.replace(/^\d+\s*[-–—.]\s*/, '') || 'Глава ' + (i+1), seconds:chapters[i+1] ? chapters[i+1].start - start : 0
    }));
    source.continuous = true;
  }
  show(source);
  if (persist) {
    message('Сохраняем аудио на устройстве…');
    try {
      await filesInBrowser(files);
      set('unsaved',false);
      if (book === source) { volatile = false; refreshHint(); message(); }
    } catch {
      set('unsaved',true);
      if (book === source) { volatile = true; refreshHint(); }
      if (book === source) message('Места для копии не хватило или хранилище недоступно. После закрытия выберите файл снова.');
    }
  }
}
$('pick').onclick = $('choose').onclick = () => $('files').click();
$('files').onchange = async e => {
  const files = Array.from(e.target.files).filter(f => f.type.startsWith('audio/') || /\.(m4b|m4a|mp3|ogg|wav|opus|flac|aac)$/i.test(f.name));
  e.target.value = '';
  if (!files.length) return message('Выберите звуковой файл.');
  files.sort((a,b) => a.name.localeCompare(b.name, 'ru', {numeric:true}));
  try { await useFiles(files, true); } catch { message('Не удалось открыть аудио. Проверьте формат записи.'); }
};
$('original').onclick = () => {
  if (remote()) useFiles(localFiles, false);
  else { clearBook(); show(published); }
};
$('forget').onclick = () => {
  const author = remote();
  dialog(author ? 'Удалить загрузку?' : 'Убрать из плеера?', 'Плеер удалит только локальные копии. Исходные файлы и закладки сохранятся.', 'Удалить', async () => {
    try {
      if (author) {
        const cache = await caches.open(AUDIO);
        await Promise.all(published.tracks.map(t => cache.delete(t.src)));
        await downloadState();
      } else {
        if (!volatile) await filesInBrowser(null);
        else await filesInBrowser(null).catch(() => {});
        volatile = false;
        set('unsaved', false);
        localFiles = null;
        clearBook();
        if (published?.tracks.length) show(published);
      }
      message();
    } catch { message('Не удалось удалить локальную копию.'); }
  });
};
function show(source) {
  book = source;
  key = book.id || 'web:' + book.tracks.map(t => t.src).join('|');
  set('mode', remote() ? 'published' : 'local');
  refreshHint();
  $('player').hidden = $('library').hidden = false;
  $('empty').hidden = true;
  $('author').textContent = book.artist;
  document.title = book.title + ' · Akronikl';
  $('book').textContent = book.title;
  const chapters = hasChapters();
  $('listLabel').textContent = chapters ? 'Главы' : 'Треки';
  $('previous').setAttribute('aria-label', chapters ? 'Предыдущая глава' : 'Предыдущий трек');
  $('following').setAttribute('aria-label', chapters ? 'Следующая глава' : 'Следующий трек');
  $('seek').setAttribute('aria-label', chapters ? 'Время в главе' : 'Время в треке');
  $('tracks').replaceChildren();
  rows = book.tracks.map((t,i) => {
    const row = element('button', null, 'track');
    row.append(element('span', pad(i + 1), 'index'), element('span', t.title), element('time', t.seconds ? pretty(Math.round(t.seconds)) : ''));
    row.onclick = () => chooseTrack(i);
    $('tracks').append(row);
    return row;
  });
  $('chapters').querySelector('small').textContent = rows.length;
  $('shuffle').hidden = rows.length < 2;
  setShuffle(false);
  marks = get('marks:' + key, []);
  renderMarks();
  displayMarks(false);
  message();
  const [index, offset] = get('time:' + key, [0,0]);
  selectTrack(book.tracks[index] ? index : 0, offset, false);
  if (remote()) downloadState();
}
// Only shuffle playback indices. Rows, saved positions and bookmarks keep their original indices.
function shuffledRest(first) {
  const order = rows.map((_, i) => i).filter(i => i !== first);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}
function setShuffle(enabled) {
  shuffle = enabled && rows.length > 1 ? {history:[], queue:shuffledRest(current)} : null;
  $('shuffle').setAttribute('aria-pressed', String(!!shuffle));
  $('shuffle').title = shuffle ? 'Вернуть обычный порядок' : 'Включить случайный порядок';
  updateNavigation();
  if (book.continuous && ready) syncContinuous();
}
$('shuffle').onclick = () => setShuffle(!shuffle);
function updateNavigation() {
  $('previous').disabled = shuffle ? !shuffle.history.length : current === 0;
  $('following').disabled = !shuffle && current === rows.length - 1;
}
function previousTrack() {
  if (!shuffle) return selectTrack(current - 1, 0, true);
  if (!shuffle.history.length) return;
  shuffle.queue.push(current);
  selectTrack(shuffle.history.pop(), 0, true);
}
function nextTrack(play = true) {
  if (!shuffle) return selectTrack(current + 1, 0, play);
  // Backtracking across rounds and then jumping to a row can leave adjacent duplicates.
  const {queue} = shuffle;
  while (queue[queue.length - 1] === current) queue.pop();
  // At a round boundary, pick any track except the one that just finished.
  const next = queue[queue.length - 1] ?? (current + 1 + Math.floor(Math.random() * (rows.length - 1))) % rows.length;
  chooseTrack(next, 0, play);
}
function chooseTrack(i, offset = 0, play = true) {
  if (!book?.tracks[i]) return;
  if (shuffle && i !== current) {
    // Keep a full pass of history, even across reshuffles, without growing forever.
    const {history, queue} = shuffle;
    if (history.length === rows.length) history.shift();
    history.push(current);
    if (!queue.length) shuffle.queue = shuffledRest(i);
    else {
      // A row or bookmark can bring a pending track forward.
      const pending = queue.lastIndexOf(i);
      if (pending !== -1) queue.splice(pending, 1);
    }
  }
  selectTrack(i, offset, play);
}
function selectTrack(i, offset = 0, play = false) {
  const t = book?.tracks[i];
  if (!t) return;
  ready = false;
  const same = audio.getAttribute('src') === t.src && !audio.error;
  if (!same) { audio.pause(); audio.src = t.src; }
  paintTrack(i);
  const target = (t.start || 0) + Math.max(0, offset);
  pendingSeek = same && audio.readyState >= 1 ? null : target;
  audio.currentTime = target;
  audio.playbackRate = +$('rate').value;
  if (same && audio.readyState >= 1) { ready = true; storePosition(); }
  showTime(offset);
  if (play) startAudio();
}
function paintTrack(i) {
  current = i;
  $('number').textContent = heading(i);
  $('title').textContent = book.tracks.length > 1 ? track().title : '';
  updateNavigation();
  rows.forEach((row, index) => row.setAttribute('aria-current', String(index === i)));
  if ('mediaSession' in navigator && window.MediaMetadata) {
    navigator.mediaSession.metadata = new MediaMetadata({
      title:track().title, artist:book.artist, album:book.title,
      artwork:[{src:'icon-512.png',sizes:'512x512',type:'image/png'}]
    });
  }
}
function showTime(time) {
  const total = length();
  $('now').textContent = pretty(time);
  $('total').textContent = total ? pretty(Math.round(total)) : '–:––';
  const seek = $('seek');
  seek.disabled = !total;
  seek.max = total || 1;
  seek.value = time;
  seek.setAttribute('aria-valuetext', pretty(time) + ' из ' + $('total').textContent);
  seek.style.setProperty('--at', Math.min(100, time / (total || 1) * 100) + '%');
}
function setRepeat(enabled) {
  repeatOne = enabled;
  // One file per track can loop natively, even while the screen is locked.
  audio.loop = enabled && !book?.continuous;
  $('repeat').setAttribute('aria-pressed', String(enabled));
  $('repeat').title = enabled ? 'Выключить повтор' : 'Включить повтор';
  clearTimeout(chapterTimer);
  if (enabled || shuffle) syncContinuous();
}
$('repeat').onclick = () => setRepeat(!repeatOne);
function syncContinuous() {
  clearTimeout(chapterTimer);
  if (!book?.continuous || !ready || changing) return;
  // Chapters in an M4B share a source. Check the boundary between timeupdate events.
  if (repeatOne || shuffle) {
    const next = book.tracks[current + 1];
    const remaining = next ? (next.start - audio.currentTime) / audio.playbackRate : Infinity;
    if (remaining <= 0 && !repeatOne) {
      if (!audio.ended) finishTrack(!audio.paused);
    } else if (remaining <= 0 || audio.currentTime < track().start - 0.05) {
      audio.currentTime = track().start;
    } else if (remaining < 1 && !audio.paused) {
      chapterTimer = setTimeout(syncContinuous, Math.max(10, remaining * 1000));
    }
    return;
  }
  let i = current;
  while (i > 0 && book.tracks[i].start > audio.currentTime) i--;
  while (i < rows.length - 1 && book.tracks[i+1].start <= audio.currentTime) i++;
  if (i !== current) paintTrack(i);
}
audio.onloadedmetadata = () => {
  if (!track()) return;
  if (pendingSeek !== null && Math.abs(audio.currentTime - pendingSeek) > 0.15) audio.currentTime = pendingSeek;
  pendingSeek = null;
  const n = book.continuous ? rows.length - 1 : current;
  const t = book.tracks[n];
  if (Number.isFinite(audio.duration) && (!t.seconds || !remote())) t.seconds = Math.max(0, audio.duration - t.start);
  if (t.seconds) rows[n].lastChild.textContent = pretty(Math.round(t.seconds));
  ready = true;
  audio.playbackRate = +$('rate').value;
  showTime(position());
};
let lastSaved = 0;
audio.ontimeupdate = () => {
  if (!ready || changing) return;
  syncContinuous();
  showTime(position());
  if (Date.now() - lastSaved > 2200) { storePosition(); lastSaved = Date.now(); }
};
function finishTrack(play) {
  if (!track()) return;
  if (repeatOne) return selectTrack(current, 0, play);
  if (shuffle || (!book.continuous && current + 1 < rows.length)) return nextTrack(play);
  selectTrack(0, 0, false);
  message(hasChapters() ? 'Книга прослушана.' : 'Воспроизведение завершено.');
}
audio.onended = () => finishTrack(true);
function playing() {
  $('play').firstChild.firstChild.setAttribute('href', audio.paused ? '#triangle' : '#pause');
  $('play').setAttribute('aria-label', audio.paused ? 'Воспроизвести' : 'Пауза');
  if ('mediaSession' in navigator) navigator.mediaSession.playbackState = audio.paused ? 'paused' : 'playing';
}
audio.onplay = playing;
audio.onpause = () => { playing(); storePosition(); };
audio.onseeked = () => { syncContinuous(); storePosition(); };
audio.onerror = () => {
  if (!track()) return;
  message(remote() ? 'Не удаётся загрузить главу. Проверьте связь или выберите скачанную запись.' :
    'Браузер не смог воспроизвести этот файл. Попробуйте MP3 или WAV.');
};
async function startAudio() {
  if (audio.error && track()) { selectTrack(current, position(), false); }
  try { await audio.play(); if (!saving && ready) message(); }
  catch (e) { if (e.name !== 'AbortError' && !audio.error) message('Нажмите кнопку воспроизведения ещё раз.'); }
}
$('play').onclick = () => audio.paused ? startAudio() : audio.pause();
$('previous').onclick = previousTrack;
$('following').onclick = () => nextTrack();
function jump(dt) {
  if (!ready) return;
  audio.currentTime = Math.max(0, Math.min(audio.duration, audio.currentTime + dt));
}
$('back').onclick = () => jump(-15);
$('forward').onclick = () => jump(15);
$('seek').oninput = e => { changing = true; showTime(+e.target.value); };
$('seek').onchange = e => {
  changing = false;
  audio.currentTime = (track().start || 0) + +e.target.value;
};
$('seek').onpointercancel = () => { changing = false; };
$('rate').value = get('rate','1');
$('rate').onchange = e => {
  audio.playbackRate = +e.target.value;
  set('rate', e.target.value);
};
document.addEventListener('visibilitychange', storePosition);
window.addEventListener('pagehide', storePosition);
document.addEventListener('keydown', e => {
  if (!book || $('modal').open || e.target.closest('input,select,button,textarea') || e.metaKey || e.altKey || e.ctrlKey) return;
  const button = {Space:'play', ArrowLeft:'back', ArrowRight:'forward'}[e.code];
  if (button) { e.preventDefault(); $(button).click(); }
});
if ('mediaSession' in navigator) {
  const commands = {
    play:startAudio, pause:() => audio.pause(), previoustrack:() => $('previous').click(),
    nexttrack:() => $('following').click(), seekforward:() => jump(15), seekbackward:() => jump(-15),
    seekto:e => { if (Number.isFinite(e.seekTime)) audio.currentTime = e.seekTime; }
  };
  for (const [action, handler] of Object.entries(commands)) {
    try { navigator.mediaSession.setActionHandler(action, handler); } catch {}
  }
}

function displayMarks(enabled) {
  $('chapters').setAttribute('aria-pressed', String(!enabled));
  $('marks').setAttribute('aria-pressed', String(enabled));
  $('tracks').hidden = enabled;
  $('bookmarks').hidden = !enabled;
}
$('marks').onclick = () => displayMarks(true);
$('chapters').onclick = () => displayMarks(false);
function renderMarks() {
  $('marks').querySelector('small').textContent = marks.length;
  const list = $('bookmarks');
  list.replaceChildren();
  if (!marks.length) list.append(element('p','Нажмите «Закладка» под кнопкой воспроизведения, чтобы отметить момент.'));
  marks.forEach(({index, time, note}, i) => {
    const row = element('div', null, 'mark');
    const go = element('button');
    go.append(element('time', heading(index) + ' · ' + pretty(time)), element('span', note || book.tracks[index]?.title));
    go.onclick = () => chooseTrack(index, time);
    const remove = element('button', 'Удалить');
    remove.onclick = () => dialog('Удалить закладку?', note || pretty(time), 'Удалить', () => {
      marks.splice(i,1);
      set('marks:' + key, marks);
      renderMarks();
    });
    row.append(go,remove);
    list.append(row);
  });
}
$('add').onclick = () => {
  const time = position(), index = current;
  dialog('Закладка', heading(index) + ' · ' + pretty(time), 'Сохранить', note => {
    marks.push({time, index, note});
    marks.sort((a,b) => a.index - b.index || a.time - b.time);
    set('marks:' + key, marks);
    renderMarks();
    displayMarks(true);
  }, true);
};
async function saved(cache, track) {
  const response = await cache.match(track.src, {ignoreVary:true});
  return response?.status === 200 && +response.headers.get('Content-Length') === track.bytes;
}
async function downloadState() {
  if (!remote() || saving) return;
  const btn = $('save');
  try {
    const cache = await caches.open(AUDIO);
    const checks = await Promise.all(published.tracks.map(t => saved(cache,t)));
    if (!remote()) return;
    const all = checks.every(Boolean);
    const any = checks.some(Boolean);
    btn.querySelector('span').textContent = all ? 'Скачано' : any ? 'Докачать' : 'Скачать';
    btn.disabled = all;
    $('forget').hidden = !any;
    $('hint').textContent = all ? 'Все главы доступны без сети' : 'Место и закладки сохраняются здесь';
  } catch { btn.hidden = $('forget').hidden = true; }
}
$('save').onclick = () => {
  const size = Math.ceil(published.tracks.reduce((sum,t) => sum + t.bytes,0) / 1e6);
  dialog('Слушать без сети', 'Все главы займут около ' + size + ' МБ на устройстве. Оставьте плеер открытым до конца загрузки.', 'Скачать', download);
};
async function download() {
  saving = true;
  $('save').disabled = $('forget').disabled = true;
  try {
    if (!await Promise.race([registration, new Promise(resolve => setTimeout(() => resolve(null), 20000))])) throw Error('Offline mode unavailable');
    const cache = await caches.open(AUDIO);
    for (const [i,t] of published.tracks.entries()) {
      if (await saved(cache,t)) continue;
      message('Загружаем главу ' + (i+1) + ' из ' + published.tracks.length + '…');
      const response = await fetch(t.src, {cache:'no-store'});
      if (response.status !== 200) throw Error('Incomplete file');
      const bytes = await response.arrayBuffer();
      if (bytes.byteLength !== t.bytes) throw Error('Wrong size');
      const digest = await crypto.subtle.digest('SHA-256', bytes);
      if ([...new Uint8Array(digest)].map(b => b.toString(16).padStart(2,'0')).join('') !== t.sha256) throw Error('Damaged file');
      await cache.put(t.src, new Response(bytes,{headers:{'Content-Type':'audio/mpeg','Content-Length':String(t.bytes)}}));
    }
    message('Книга сохранена. Можно слушать без интернета.');
  } catch {
    message('Загрузка прервалась. Проверьте свободное место и связь, затем повторите загрузку.');
  } finally {
    saving = false;
    $('save').disabled = $('forget').disabled = false;
    await downloadState();
  }
}
async function init() {
  const [catalog, local] = await Promise.all([
    fetch('./library.json').then(r => r.json()).catch(() => ({tracks:[]})),
    filesInBrowser().catch(() => null)
  ]);
  published = catalog;
  if (book) { refreshHint(); return; }
  if (get('unsaved', false)) { message('Аудио не сохранилось. Выберите файлы ещё раз.'); return; }
  localFiles = local;
  if (local?.length && (!catalog.tracks.length || get('mode') === 'local')) {
    try { await useFiles(local, false); return; } catch { message('Выберите файлы ещё раз.'); }
  }
  if (catalog.tracks.length) show(catalog);
}
init();
