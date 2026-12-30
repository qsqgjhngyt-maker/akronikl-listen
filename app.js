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
  'Защита наушников включена по умолчанию для всех плейлистов. Настройка находится в меню «Звук». Если браузер сообщит о смене устройства или система прервёт звук, плеер остановится. Выберите в системе наушники, колонку или динамик телефона и нажмите «Продолжить». Защита останется включённой. Если вы оставили трек на паузе, нажмите на замок для повторной проверки.',
  'Браузер может пропустить отключение Bluetooth. Если телефон запоминает громкость динамика отдельно, перед подключением наушников выставьте громкость мультимедиа на телефоне на ноль.',
  'Кнопка с четырьмя уголками разворачивает обложку на весь экран. Коснитесь картинки, чтобы показать или скрыть кнопки. Сверху можно сменить сцену, открыть звук или свернуть плеер. Чтобы выйти, можно также провести вниз.',
  'При воспроизведении на весь экран плеер старается не давать экрану гаснуть. Чтобы сэкономить заряд, сверните обложку. Если браузер оставляет адресную строку, откройте плеер с домашнего экрана.',
  'Коснитесь обложки, чтобы сменить сцену. Проведите по ней влево или вправо, чтобы перейти к другой записи. «Спектр» реагирует на звук, а «Винил» показывает обложку из файла, если она есть.',
  'Потяните ползунок по звуковой волне или шкале времени, чтобы перемотать запись. Пролистайте длинный список вниз — внизу останутся кнопки плеера. Нажмите на название трека, чтобы вернуться наверх.',
  'В меню «Звук» выберите готовую настройку или отрегулируйте частоты, громкость и баланс. Плеер запомнит их для этого плейлиста. Там же можно отключить движение.',
  'Откройте «Плейлисты» → «Новый плейлист». Введите название, выберите файлы и нажмите «Создать». Для переключения нажмите на нужный список. Карандаш рядом с названием открывает переименование и удаление.',
  'Кнопка «+» рядом с закладками добавляет файлы в конец открытого списка. Нажмите «−» у трека или главы, чтобы убрать запись из плейлиста. Файл на устройстве сохранится.',
  'Нажмите «Вперемешку», чтобы слушать треки или главы в случайном порядке. Когда прозвучит весь список, плеер перемешает его заново и продолжит без остановки. Нажмите ещё раз, чтобы вернуться к обычному порядку.',
  '«Повтор» зацикливает текущий трек или главу. Если обе кнопки золотые, выключите «Повтор», чтобы продолжить в случайном порядке.',
  'У каждого списка свои закладки, скорость и место прослушивания. Кнопки «15» перематывают запись. Нажмите «Закладка», чтобы сохранить момент и добавить заметку.',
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

let store;
const temporary = new Map();
const modes = new Map();
let playlists = [], editing = null, busy = false;
let published, localFiles, book, current = -1, key, marks = [], objectUrls = [];
let changing = false, saving = false, rows = [], ready = false;
let repeatOne = false, shuffle = null, chapterTimer;
const track = () => book?.tracks[current];
const position = () => Math.max(0, audio.currentTime - (track()?.start || 0));
const length = () => track()?.seconds || 0;
const stem = file => file.name.replace(/\.[^.]+$/, '');
const remote = () => book && book === published;
const hasChapters = () => book?.continuous || remote();
const heading = i => book.tracks[i]?.chapter ? 'Глава ' + book.tracks[i].chapter :
  (remote() ? 'Глава ' : 'Трек ') + (i + 1);
const trackTitle = t => t.chapter && (book.list?.count > 1 || book.title !== t.fileTitle) ? t.fileTitle + ' · ' + t.title : t.title;
function storePosition() {
  if (!ready || !track()) return;
  set('time:' + key, [current, position()]);
}
function refreshHint() {
  $('hint').textContent = remote() ? 'Место и закладки сохраняются здесь' :
    volatile ? 'Копия не сохранилась. При следующем запуске выберите файл снова.' : 'Ваши файлы остаются на устройстве';
  $('forget').hidden = !book;
  $('forget').textContent = remote() ? 'Удалить загрузку' : 'Удалить плейлист';
  $('original').hidden = remote() ? !playlists.length : !published?.tracks.length;
  $('original').textContent = remote() ? 'Мои плейлисты' : 'Книга автора';
  const action = remote() ? 'Открыть файлы' : 'Добавить файлы';
  $('choose').setAttribute('aria-label', action);
  $('choose').title = action;
  $('choose').querySelector('span').textContent = action;
  $('choose').querySelector('use').setAttribute('href', remote() ? '#folder' : '#plus');
  $('save').hidden = !remote();
}
function clearBook() {
  preview.clear();
  cover.setTrack(null);
  $('mini').hidden = true;
  storePosition();
  if (book) modes.set(key, {shuffle, repeatOne});
  ready = false;
  changing = false;
  shuffle = null;
  setRepeat(false);
  pendingSeek = null;
  headphones.pause();
  audio.removeAttribute('src');
  audio.load();
  objectUrls.forEach(url => URL.revokeObjectURL(url));
  objectUrls = [];
  localFiles = null;
  volatile = false;
  book = null;
  current = -1;
  rows = [];
  $('tracks').replaceChildren();
  $('bookmarks').replaceChildren();
  $('player').hidden = $('library').hidden = true;
  $('empty').hidden = false;
  document.title = 'Akronikl · Аудиоплеер';
  if ('mediaSession' in navigator) navigator.mediaSession.metadata = null;
  refreshHint();
}
const defaultListName = files => files.length === 1 ?
  stem(files[0]).replace(/\s*[–—-]\s*главы\s+\d+.*$/i, '') || 'Мой плейлист' : 'Мой плейлист';
const fileStamp = f => [f.name, f.size, f.lastModified];
const newId = () => crypto.randomUUID ? crypto.randomUUID() : Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');
const sameName = (a,b) => a.toLocaleLowerCase('ru') === b.toLocaleLowerCase('ru');
function availableName(base) {
  let name = base;
  for (let n=2; playlists.some(item => sameName(item.name, name)); n++) name = base + ' ' + n;
  return name;
}
function audioFiles(input) {
  const files = Array.from(input.files).filter(f => f.type.startsWith('audio/') || /\.(m4b|m4a|mp3|ogg|wav|opus|flac|aac)$/i.test(f.name));
  return files.sort((a,b) => a.name.localeCompare(b.name, 'ru', {numeric:true}));
}
function fileCount(n) {
  const form = new Intl.PluralRules('ru').select(n);
  return n + ' ' + (form === 'one' ? 'файл' : form === 'few' ? 'файла' : 'файлов');
}
function listMessage(text = '') {
  $('listMessage').textContent = text;
  $('listMessage').hidden = !text;
}
function listStatus(text) {
  if ($('playlists').open) listMessage(text);
  else message(text);
}
async function libraryAction(action, progress = '') {
  if (busy) return;
  busy = true;
  const controls = ['lists','pick','choose','fillList','original','forget','saveList','deleteList','cancelList','closeLists','selectFiles','listName'];
  for (const id of controls) $(id).disabled = true;
  if (progress) listStatus(progress);
  try {
    await action();
    if (progress && $('status').textContent === progress) message();
    if (progress && $('listMessage').textContent === progress) listMessage();
  } catch (error) {
    listStatus(error.name === 'QuotaExceededError' ?
      'Не хватило места. Освободите память на устройстве и попробуйте снова.' :
      'Не удалось открыть или сохранить плейлист. Обновите страницу и попробуйте снова.');
  } finally {
    busy = false;
    for (const id of controls) $(id).disabled = false;
    if (saving && remote()) $('forget').disabled = true;
  }
}
async function loadLists() {
  playlists = await store.lists();
  if (playlists.some(list => list.id === 'last')) return;
  // The original player kept one File[] at "last". Point to it in place and
  // retain its original localStorage key, including track positions and notes.
  const files = await store.read('last');
  if (!files?.length) return;
  const legacy = {
    id:'last', key:'files:' + JSON.stringify(files.map(fileStamp)), name:defaultListName(files),
    count:files.length, originalCount:files.length, parts:['last'], revision:1, created:0
  };
  try {
    await store.write(null, legacy);
    playlists.unshift(legacy);
  } catch {
    playlists = await store.lists();
    if (!playlists.some(list => list.id === 'last')) playlists.unshift(legacy);
  }
}
async function readTracks(files, list, offset = 0) {
  const tracks = [];
  for (const [i, file] of files.entries()) {
    const mp4 = /\.m4[ab]$/i.test(file.name);
    // Preserve the old one-row-per-file layout for existing multi-file lists.
    const fileIndex = offset + i;
    const legacyRow = (list.originalCount > 1 || list.keepFlat) && fileIndex < list.originalCount;
    const chapters = mp4 && !legacyRow ? await window.readM4bChapters(file).catch(() => []) : [];
    const src = URL.createObjectURL(mp4 ? file.slice(0, file.size, 'audio/mp4') : file);
    const fileTitle = stem(file).replace(/^\d+\s*[-–—.]\s*/, '') || stem(file);
    if (!chapters.length) tracks.push({src, fileIndex, title:fileTitle, start:0});
    chapters.forEach(({start,title}, j) => {
      if (list.skipped?.[fileIndex]?.includes(j+1)) return;
      const end = chapters[j+1]?.start;
      tracks.push({
        src, fileIndex, start, end, fileTitle, chapter:j+1, title:title.replace(/^\d+\s*[-–—.]\s*/, '') || 'Глава ' + (j+1),
        seconds:end ? end - start : 0
      });
    });
  }
  return tracks;
}
async function openList(list, files) {
  if (book?.list?.id === list.id) { $('playlists').close(); return; }
  files = files || temporary.get(list.id) || await store.files(list);
  const tracks = await readTracks(files, list);
  clearBook();
  localFiles = files;
  objectUrls = [...new Set(tracks.map(t => t.src))];
  volatile = temporary.has(list.id);
  if (!volatile) set('activeList',list.id);
  $('playlists').close();
  show({list, artist:'На устройстве', title:list.name, id:list.key, tracks, continuous:tracks.every(t=>t.chapter)});
  if (volatile) message('Плейлист доступен только до закрытия страницы. Проверьте свободное место и доступ к хранилищу.');
}
async function createList(files, name = availableName(defaultListName(files))) {
  const id = newId();
  const list = {id, key:'playlist:' + id, name, count:files.length, parts:['audio:' + id], revision:1, created:Date.now()};
  try {
    await store.write(null, list, files);
    set('unsaved', false);
  } catch {
    // The rest of the library must survive storage denial or insufficient space.
    temporary.set(id, files);
  }
  playlists.push(list);
  await openList(list, files);
}
async function appendFiles(files) {
  const list = book.list;
  const seen = new Set(localFiles.map(f => JSON.stringify(fileStamp(f))));
  const fresh = files.filter(f => {
    const stamp = JSON.stringify(fileStamp(f));
    if (seen.has(stamp)) return false;
    seen.add(stamp);
    return true;
  });
  if (!fresh.length) return message('Эти файлы уже есть в плейлисте.');
  const next = {...list, parts:[...list.parts, 'audio:' + newId()], count:list.count+fresh.length, revision:list.revision+1};
  if (volatile) temporary.set(list.id, localFiles.concat(fresh));
  else await store.write(list, next, fresh);
  const added = await readTracks(fresh, next, list.count);
  playlists[playlists.indexOf(list)] = book.list = next;
  localFiles = localFiles.concat(fresh);
  objectUrls.push(...new Set(added.map(t=>t.src)));
  const start = book.tracks.length;
  book.tracks = book.tracks.concat(added);
  book.continuous = book.tracks.every(t=>t.chapter);
  if (shuffle) {
    for (let i=start; i<book.tracks.length; i++) shuffle.queue.push(i);
    mix(shuffle.queue);
  }
  renderTracks();
  if (current < 0) selectTrack(0);
  else paintTrack(current);
  renderMarks();
  displayMarks(false);
  message('В плейлисте теперь ' + fileCount(next.count) + '.');
}
async function renameList(list, name) {
  const next = {...list, name, revision:list.revision+1};
  if (!temporary.has(list.id)) await store.write(list, next);
  playlists[playlists.indexOf(list)] = next;
  if (book?.list?.id === list.id) {
    book.list = next;
    $('book').textContent = book.title = name;
    $('mixFor').textContent = name;
    document.title = name + ' · Akronikl';
    renderTracks();
    if (track()) paintTrack(current);
    renderMarks();
  }
  renderLists();
}
function confirmRemoval(list) {
  dialog('Удалить плейлист?', '«' + list.name + '» и его закладки будут удалены из плеера. Исходные файлы и другие плейлисты сохранятся.', 'Удалить', () => libraryAction(async () => {
    if (!temporary.has(list.id)) await store.write(list, null);
    temporary.delete(list.id);
    playlists = playlists.filter(item=>item.id!==list.id);
    const active = book?.list?.id === list.id;
    if (active) clearBook();
    modes.delete(list.key);
    try {
      for (const type of ['time:', 'marks:', 'rate:', 'sound:']) localStorage.removeItem(prefix + type + list.key);
      if (get('activeList')===list.id) localStorage.removeItem(prefix + 'activeList');
    } catch {}
    message();
    if (active) {
      $('playlists').close();
      if (playlists.length) await openList(playlists[0]);
      else if (published?.tracks.length) show(published);
    } else if ($('playlists').open) renderLists();
    refreshHint();
  }));
}
function confirmTrackRemoval(t) {
  if (busy || !book?.list) return;
  const index = book.tracks.indexOf(t);
  const kind = t.chapter ? 'главу' : 'трек';
  let text = '«' + trackTitle(t) + '» исчезнет только из плейлиста «' + book.title + '». Файл на устройстве останется.';
  if (marks.some(m => m.index === index)) text += '\n\nЗакладки этой записи будут удалены.';
  if (rows.length === 1) text += '\n\nПустой плейлист сохранится.';
  dialog('Убрать ' + kind + '?', text, 'Убрать', () => libraryAction(() => removeTrack(t)));
}
async function removeTrack(t) {
  const index = book.tracks.indexOf(t);
  if (index < 0 || !book.list) return;
  const list = book.list, file = t.fileIndex;
  const next = {...list, parts:list.parts.slice(), revision:list.revision+1, skipped:{...list.skipped}};
  const keepFile = book.tracks.some(other => other !== t && other.fileIndex === file);
  if (keepFile) {
    // A chapter shares its audio file with the other chapters.
    next.skipped[file] = [...(next.skipped[file] || []), t.chapter];
  } else {
    next.count--;
    if (file < list.originalCount) {
      next.keepFlat = list.keepFlat || list.originalCount > 1;
      next.originalCount--;
    }
    next.skipped = {};
    for (const [i, omitted] of Object.entries(list.skipped || {})) {
      if (+i !== file) next.skipped[i > file ? i-1 : i] = omitted;
    }
  }
  if (!volatile) await store.write(list, next, null, keepFile ? undefined : file);
  const active = index === current;
  const wasPlaying = !audio.paused;
  const remap = i => i > index ? i-1 : i;
  const keep = i => i !== index;
  clearTimeout(chapterTimer);
  if (active) {
    ready = false;
    changing = false;
    preview.clear();
    headphones.pause();
  }
  playlists[playlists.indexOf(list)] = book.list = next;
  book.tracks.splice(index,1);
  if (!keepFile) {
    localFiles.splice(file,1);
    if (volatile) temporary.set(list.id,localFiles);
    book.tracks.forEach(item=>{ if (item.fileIndex > file) item.fileIndex--; });
    objectUrls = objectUrls.filter(url=>url!==t.src);
    URL.revokeObjectURL(t.src);
  }
  book.continuous = book.tracks.every(item=>item.chapter);
  marks = marks.filter(m=>keep(m.index)).map(m=>({...m,index:remap(m.index)}));
  set('marks:' + key, marks);
  renderTracks();
  renderMarks();
  if (shuffle) {
    shuffle.queue = shuffle.queue.filter(keep).map(remap);
    shuffle.history = shuffle.history.filter(keep).map(remap).slice(-rows.length);
  }
  if (rows.length < 2) setShuffle(false);
  if (!rows.length) {
    $('mini').hidden = true;
    cover.setTrack(null);
    current = -1;
    pendingSeek = null;
    setRepeat(false);
    audio.removeAttribute('src');
    audio.load();
    if ('mediaSession' in navigator) navigator.mediaSession.metadata = null;
    set('time:' + key,[0,0]);
  } else if (active) {
    let target = index % rows.length;
    if (shuffle) {
      if (!shuffle.queue.length) shuffle.queue = mix(rows.map((_,i)=>i));
      target = shuffle.queue.pop();
    }
    set('time:' + key,[target,0]);
    selectTrack(target,0,wasPlaying);
  } else {
    paintTrack(remap(current));
    storePosition();
    syncContinuous();
  }
  message(t.chapter ? 'Глава убрана из плейлиста.' : 'Трек убран из плейлиста.');
}
function icon(id) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
  const use = document.createElementNS(svg.namespaceURI,'use');
  svg.setAttribute('aria-hidden','true');
  use.setAttribute('href','#'+id);
  svg.append(use);
  return svg;
}
function renderLists() {
  editing = null;
  $('listFiles').value = '';
  $('listsHeading').textContent = 'Плейлисты';
  $('listEditor').hidden = true;
  $('listBrowser').hidden = false;
  listMessage();
  const entries = $('listEntries');
  entries.replaceChildren();
  for (const list of playlists) {
    const active = list.id === book?.list?.id;
    const row = element('div',null,'listEntry');
    const open = element('button',null,'openList');
    open.setAttribute('aria-current',String(active));
    const info = element('span',list.name);
    const status = temporary.has(list.id) ? ' · До закрытия' : active ? ' · Открыт' : '';
    info.append(element('small',fileCount(list.count) + status));
    open.append(icon(active ? 'check' : 'playlist-icon'),info);
    open.onclick = () => libraryAction(() => openList(list), 'Открываем плейлист…');
    const edit = element('button',null,'editList');
    edit.title = 'Изменить плейлист';
    edit.setAttribute('aria-label','Изменить плейлист «' + list.name + '»');
    edit.append(icon('edit'));
    edit.onclick = () => editList(list);
    row.append(open,edit);
    entries.append(row);
  }
}
function showLists() {
  renderLists();
  $('playlists').showModal();
}
function editList(list = null) {
  if (busy) return;
  editing = list;
  $('listsHeading').textContent = list ? 'Изменить плейлист' : 'Новый плейлист';
  $('listBrowser').hidden = true;
  $('listEditor').hidden = false;
  $('listName').value = list?.name || '';
  $('listFiles').value = '';
  $('selection').textContent = '';
  $('newFiles').hidden = !!list;
  $('deleteList').hidden = !list;
  $('saveList').textContent = list ? 'Сохранить' : 'Создать';
  listMessage();
  $('listName').focus();
  $('listName').select();
}
function bindLists() {
  $('lists').onclick = showLists;
  $('closeLists').onclick = () => $('playlists').close();
  $('playlists').oncancel = e => { if (busy) e.preventDefault(); };
  $('playlists').onclose = () => { $('listFiles').value = ''; editing = null; };
  $('newList').onclick = () => editList();
  $('cancelList').onclick = () => { renderLists(); $('newList').focus(); };
  $('deleteList').onclick = () => confirmRemoval(editing);
  $('selectFiles').onclick = () => $('listFiles').click();
  $('listFiles').accept = $('appendFiles').accept = $('files').accept;
  $('listFiles').onchange = () => {
    const files = audioFiles($('listFiles'));
    $('selection').textContent = files.length===1 ? files[0].name : fileCount(files.length);
    listMessage(files.length ? '' : 'Выберите аудиофайлы.');
  };
  $('listEditor').onsubmit = e => {
    e.preventDefault();
    const name = $('listName').value.trim();
    if (!name) return listMessage('Введите название плейлиста.');
    if (playlists.some(list=>list!==editing && sameName(list.name,name))) return listMessage('Такой плейлист уже есть. Введите другое название.');
    if (editing) return libraryAction(() => renameList(editing, name), 'Сохраняем название…');
    const files = audioFiles($('listFiles'));
    if (!files.length) return listMessage('Выберите хотя бы один аудиофайл.');
    libraryAction(() => createList(files, name), 'Сохраняем плейлист на устройстве…');
  };
  $('pick').onclick = () => $('files').click();
  $('fillList').onclick = () => $('appendFiles').click();
  $('choose').onclick = () => $(remote() ? 'files' : 'appendFiles').click();
  $('files').onchange = $('appendFiles').onchange = e => {
    const files = audioFiles(e.target);
    e.target.value = '';
    if (!files.length) return message('Выберите звуковой файл.');
    const append = e.target === $('appendFiles');
    libraryAction(() => append ? appendFiles(files) : createList(files), 'Сохраняем аудио на устройстве…');
  };
  $('original').onclick = () => {
    if (remote()) showLists();
    else { clearBook(); show(published); }
  };
  $('forget').onclick = () => {
    if (!remote()) return confirmRemoval(book.list);
    dialog('Удалить загрузку?', 'Будет удалена только копия из плеера. Закладки сохранятся.', 'Удалить', async () => {
      try {
        const cache = await caches.open(AUDIO);
        await Promise.all(published.tracks.map(t => cache.delete(t.src)));
        await downloadState();
        message();
      } catch { message('Не удалось удалить локальную копию.'); }
    });
  };
}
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
  studio.load(key,book.title);
  $('rate').value = get('rate:' + key, remote() || book.list?.id === 'last' ? get('rate','1') : '1');
  renderTracks();
  marks = get('marks:' + key, []);
  renderMarks();
  displayMarks(false);
  message();
  const [index, offset] = get('time:' + key, [0,0]);
  selectTrack(book.tracks[index] ? index : 0, offset, false);
  const previous = modes.get(key);
  setShuffle(!!previous?.shuffle, previous?.shuffle);
  setRepeat(!!previous?.repeatOne);
  if (remote()) downloadState();
}
function renderTracks() {
  const empty = !book.tracks.length;
  $('deck').hidden = $('library').hidden = empty;
  $('mix').hidden = empty;
  $('noTracks').hidden = !empty;
  const chapters = hasChapters();
  $('listLabel').textContent = chapters ? 'Главы' : 'Треки';
  $('previous').setAttribute('aria-label', chapters ? 'Предыдущая глава' : 'Предыдущий трек');
  $('following').setAttribute('aria-label', chapters ? 'Следующая глава' : 'Следующий трек');
  $('seek').setAttribute('aria-label', chapters ? 'Время в главе' : 'Время в треке');
  $('tracks').replaceChildren();
  rows = book.tracks.map((t,i) => {
    const row = element('button', null, 'track');
    row.append(element('span', pad(i + 1), 'index'), element('span', trackTitle(t)), element('time', t.seconds ? pretty(Math.round(t.seconds)) : ''));
    row.onclick = () => chooseTrack(i);
    const line = element('div',null,'trackLine');
    line.append(row);
    if (!remote()) {
      const remove = element('button',null,'removeTrack');
      remove.title = 'Убрать из плейлиста';
      remove.setAttribute('aria-label','Убрать из плейлиста «' + trackTitle(t) + '»');
      remove.append(icon('minus'));
      remove.onclick = () => confirmTrackRemoval(t);
      line.append(remove);
    }
    $('tracks').append(line);
    return row;
  });
  $('chapters').querySelector('small').textContent = rows.length;
  $('shuffle').hidden = rows.length < 2;
}
// Only shuffle playback indices. Rows, saved positions and bookmarks keep their original indices.
function shuffledRest(first) {
  return mix(rows.map((_, i) => i).filter(i => i !== first));
}
function mix(order) {
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}
function setShuffle(enabled, previous) {
  shuffle = enabled && rows.length > 1 ? previous || {history:[], queue:shuffledRest(current)} : null;
  $('shuffle').setAttribute('aria-pressed', String(!!shuffle));
  $('shuffle').title = shuffle ? 'Вернуть обычный порядок' : 'Включить случайный порядок';
  updateNavigation();
  if (track()?.chapter && ready) syncContinuous();
}
if ($('shuffle')) $('shuffle').onclick = () => setShuffle(!shuffle);
function updateNavigation() {
  $('previous').disabled = !rows.length || (shuffle ? !shuffle.history.length : current === 0);
  $('following').disabled = !rows.length || (!shuffle && current === rows.length - 1);
  $('miniPrevious').disabled = $('previous').disabled;
  $('miniNext').disabled = $('following').disabled;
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
  if (!same) { preview.clear(); headphones.pause(); audio.src = t.src; }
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
  if (current >= 0 && current !== i) cover.change(i>current ? 1 : -1);
  current = i;
  cover.setTrack(localFiles?.[track().fileIndex] || null);
  $('miniTitle').textContent = trackTitle(track());
  audio.loop = repeatOne && !track().chapter;
  $('number').textContent = heading(i);
  const showTitle = track().chapter || book.tracks.length > 1 || (book.list && book.title !== defaultListName(localFiles));
  $('title').textContent = showTitle ? trackTitle(track()) : '';
  cinema.sync();
  updateNavigation();
  rows.forEach((row, index) => row.setAttribute('aria-current', String(index === i)));
  if ('mediaSession' in navigator && window.MediaMetadata) {
    navigator.mediaSession.metadata = new MediaMetadata({
      title:trackTitle(track()), artist:book.artist, album:book.title,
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
  const ratio = Math.max(0,Math.min(1,time/(total||1)));
  $('scrubTime').textContent = pretty(time);
  seek.parentElement.style.setProperty('--at',ratio*100+'%');
  $('mini').style.setProperty('--at',ratio*100+'%');
  preview.draw(ratio);
}
function setRepeat(enabled) {
  repeatOne = enabled;
  // One file per track can loop natively, even while the screen is locked.
  audio.loop = enabled && !track()?.chapter;
  $('repeat').setAttribute('aria-pressed', String(enabled));
  $('repeat').title = enabled ? 'Выключить повтор' : 'Включить повтор';
  clearTimeout(chapterTimer);
  if (enabled || shuffle) syncContinuous();
}
if ($('repeat')) $('repeat').onclick = () => setRepeat(!repeatOne);
function syncContinuous() {
  clearTimeout(chapterTimer);
  if (headphones.held || !track()?.chapter || !ready || changing) return;
  // Chapters in an M4B share a source. Check the boundary between timeupdate events.
  if (repeatOne || shuffle || book.list?.skipped?.[track().fileIndex]) {
    const remaining = track().end ? (track().end - audio.currentTime) / audio.playbackRate : Infinity;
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
  while (book.tracks[i-1]?.src === track().src && book.tracks[i].start > audio.currentTime) i--;
  while (book.tracks[i+1]?.src === track().src && book.tracks[i+1].start <= audio.currentTime) i++;
  if (i !== current) paintTrack(i);
}
audio.onloadedmetadata = () => {
  if (!track()) return;
  preview.load(!track().chapter && localFiles?.[track().fileIndex], audio.duration);
  if (pendingSeek !== null && Math.abs(audio.currentTime - pendingSeek) > 0.15) audio.currentTime = pendingSeek;
  pendingSeek = null;
  let n = current;
  while (book.tracks[n+1]?.src === track().src) n++;
  const t = book.tracks[n];
  if (!t.end && Number.isFinite(audio.duration) && (!t.seconds || !remote())) t.seconds = Math.max(0, audio.duration - t.start);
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
  if (headphones.held || !track()) return;
  if (repeatOne) return selectTrack(current, 0, play);
  if (shuffle || current + 1 < rows.length) return nextTrack(play);
  headphones.pause();
  selectTrack(0, 0, false);
  message(hasChapters() ? 'Книга прослушана.' : 'Воспроизведение завершено.');
}
audio.onended = () => finishTrack(true);
function playing() {
  const held = headphones.held;
  for (const id of ['play','miniPlay']) {
    $(id).querySelector('use').setAttribute('href', held ? '#lock' : audio.paused ? '#triangle' : '#pause');
    $(id).setAttribute('aria-label', held ? 'Проверить вывод звука' : audio.paused ? 'Воспроизвести' : 'Пауза');
  }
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
  if (!track()) return;
  if (audio.error && !headphones.held) selectTrack(current, position(), false);
  if (!headphones.begin()) return;
  studio.activate(cover.liveSpectrum);
  try { await audio.play(); if (!saving && ready) message(); }
  catch (e) { if (e.name !== 'AbortError' && !audio.error) message('Нажмите кнопку воспроизведения ещё раз.'); }
}
$('play').onclick = () => audio.paused ? startAudio() : headphones.pause();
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
$('rate').onchange = e => {
  audio.playbackRate = +e.target.value;
  set('rate:' + key, e.target.value);
};
document.addEventListener('visibilitychange', storePosition);
window.addEventListener('pagehide', storePosition);
document.addEventListener('keydown', e => {
  if (!track() || document.querySelector('dialog[open]') || e.target.closest('input,select,button,textarea') || e.metaKey || e.altKey || e.ctrlKey) return;
  const button = {Space:'play', ArrowLeft:'back', ArrowRight:'forward'}[e.code];
  if (button) { e.preventDefault(); $(button).click(); }
});
if ('mediaSession' in navigator) {
  const commands = {
    play:startAudio, pause:() => headphones.pause(), previoustrack:() => $('previous').click(),
    nexttrack:() => $('following').click(), seekforward:() => jump(15), seekbackward:() => jump(-15),
    seekto:e => { if (Number.isFinite(e.seekTime)) audio.currentTime = e.seekTime; }
  };
  for (const [action, handler] of Object.entries(commands)) {
    try {
      navigator.mediaSession.setActionHandler(action, details => {
        if (headphones && !headphones.held) return handler(details);
      });
    } catch {}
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
    go.append(element('time', heading(index) + ' · ' + pretty(time)), element('span', note || (book.tracks[index] && trackTitle(book.tracks[index]))));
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
  const [catalog] = await Promise.all([
    fetch('./library.json').then(r => r.json()).catch(() => ({tracks:[]})),
    loadLists().catch(() => message('Хранилище недоступно. Новые плейлисты останутся только до закрытия страницы.'))
  ]);
  published = catalog;
  const active = get('activeList');
  const list = playlists.find(item => item.id === active) || playlists[0];
  if (list && (!catalog.tracks.length || get('mode') === 'local')) {
    await openList(list);
    if (get('unsaved', false)) message('Последняя загрузка не сохранилась. Открыт предыдущий плейлист.');
  } else if (catalog.tracks.length) {
    show(catalog);
  }
}
let studio, cover, preview, cinema, headphones;
function boot() {
  // A service worker can change between navigation and loading scripts.
  // Retry a mismatched shell once, before opening a playlist or playing audio.
  const retryKey = prefix + 'shell-retry';
  if (!$('guardSwitch') || typeof HeadphoneGuard !== 'function' ||
      !$('cinema') || typeof CinemaMode !== 'function' || typeof LightField !== 'function' ||
      !$('mixer') || typeof PlayerSound !== 'function' || !PlayerSound.prototype.silence || typeof LivingCover !== 'function' ||
      typeof Vinyl !== 'function' || typeof PlaylistStore !== 'function') {
    try {
      if (!sessionStorage.getItem(retryKey)) {
        sessionStorage.setItem(retryKey,'1');
        message('Обновляем плеер…');
        setTimeout(()=>location.reload(),450);
        return;
      }
    } catch {}
    message('Обновление загрузилось не полностью. Подключитесь к интернету и откройте плеер ещё раз.');
    return;
  }
  try { sessionStorage.removeItem(retryKey); } catch {}
  store = new PlaylistStore(namespace);
  bindLists();
  studio = new PlayerSound(audio,get,set);
  headphones = new HeadphoneGuard(audio,studio,() => {
    clearTimeout(chapterTimer);
    storePosition();
    playing();
    cinema.show();
  },() => { playing(); startAudio(); });
  if (headphones.held) playing();
  cover = new LivingCover(audio,studio,get,set);
  cinema = new CinemaMode(cover,audio,track);
  preview = new SeekPreview();
  new IntersectionObserver(([entry])=>{
    const above = !entry.isIntersecting && entry.boundingClientRect.bottom <= 0;
    $('mini').hidden = !above || !track() || $('deck').hidden;
  }).observe(document.querySelector('.transport'));
  $('returnToPlayer').onclick = () => $('player').scrollIntoView({block:'center',behavior:cover.reduced.matches || !cover.motion ? 'instant' : 'smooth'});
  $('miniPrevious').onclick = () => $('previous').click();
  $('miniNext').onclick = () => $('following').click();
  $('miniPlay').onclick = () => $('play').click();
  libraryAction(init);
}
boot();
