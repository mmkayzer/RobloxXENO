import { classify, normalizeText } from '../../screenbox/src/lib/classifier';
import { CATEGORIES, categoryInfo, type CategoryId } from '../../screenbox/src/lib/categories';
import { findDuplicateGroups, type DupGroup } from '../../screenbox/src/lib/duplicates';
import { clearAll, del, getAll, getBlobs, put, type Col, type Shot } from './db';
import { prepare } from './imaging';
import { disposeOcr, recognize } from './ocr';
import { catIcon, icon } from './icons';

/* ================= state ================= */
type Route = 'home' | 'shots' | 'cols' | 'search' | 'settings' | 'col' | 'dups';
const S = {
  shots: [] as Shot[],
  cols: [] as Col[],
  route: 'home' as Route,
  routeArg: '',
  cat: null as CategoryId | null,
  q: '',
  limit: 60,
  sel: new Set<string>(),
  ocr: { running: false, done: 0, total: 0, error: '' },
  importing: null as null | { done: number; total: number },
  viewer: null as string | null,
  showText: false,
  dups: { groups: null as null | DupGroup[], running: false, sel: new Set<string>() },
};

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const fmtDate = (ms: number, long = false) =>
  new Date(ms).toLocaleDateString('ru-RU', long ? { day: 'numeric', month: 'long', year: 'numeric' } : { day: 'numeric', month: 'short' });
const byDate = (a: Shot, b: Shot) => b.created - a.created || a.id.localeCompare(b.id);
const shotById = (id: string) => S.shots.find((s) => s.id === id);

/* ================= thumbnails (lazy) ================= */
const thumbUrl = new Map<string, string>();
let thumbObserver: IntersectionObserver | null = null;

function thumbImg(id: string, cls = ''): string {
  const url = thumbUrl.get(id);
  return `<img class="${cls}" data-thumb="${esc(id)}" alt="" decoding="async" ${url ? `src="${url}"` : ''}>`;
}
function observeThumbs() {
  thumbObserver ??= new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      const img = e.target as HTMLImageElement;
      thumbObserver!.unobserve(img);
      const id = img.dataset.thumb!;
      getBlobs(id).then((b) => {
        if (!b) return;
        let url = thumbUrl.get(id);
        if (!url) { url = URL.createObjectURL(b.thumb); thumbUrl.set(id, url); }
        img.src = url;
      }).catch(() => undefined);
    }
  }, { rootMargin: '600px 0px' });
  document.querySelectorAll<HTMLImageElement>('img[data-thumb]:not([src])').forEach((i) => thumbObserver!.observe(i));
}

/* ================= actions ================= */
async function save(shot: Shot) { await put('shots', shot); }

async function toggleFav(id: string) {
  const s = shotById(id); if (!s) return;
  s.fav = !s.fav; await save(s); refresh();
}
async function setCategory(id: string, cat: CategoryId) {
  const s = shotById(id); if (!s) return;
  s.cat = cat; s.catManual = true; await save(s); refresh();
}
async function addToCollection(ids: string[], colId: number) {
  for (const id of ids) {
    const s = shotById(id);
    if (s && !s.cols.includes(colId)) { s.cols.push(colId); await save(s); }
  }
  refresh();
}
async function removeFromCollection(ids: string[], colId: number) {
  for (const id of ids) {
    const s = shotById(id);
    if (s) { s.cols = s.cols.filter((c) => c !== colId); await save(s); }
  }
  refresh();
}
/** Removes screenshots from ScreenBox only. A web app cannot delete photos from the iPhone library. */
async function removeShots(ids: string[]) {
  const gone = new Set(ids);
  for (const id of ids) {
    await del('shots', id); await del('blobs', id);
    const u = thumbUrl.get(id); if (u) { URL.revokeObjectURL(u); thumbUrl.delete(id); }
  }
  S.shots = S.shots.filter((s) => !gone.has(s.id));
  S.sel.clear();
  S.dups.sel = new Set([...S.dups.sel].filter((i) => !gone.has(i)));
  if (S.dups.groups) S.dups.groups = S.dups.groups.map((g) => ({ ...g, ids: g.ids.filter((i) => !gone.has(i)) })).filter((g) => g.ids.length > 1);
  if (S.viewer && gone.has(S.viewer)) closeViewer();
  refresh();
}
async function createCollection(name: string): Promise<number> {
  const col = { name: name.trim(), created: Date.now() } as Col;
  col.id = (await put('cols', col)) as number;
  S.cols.unshift(col);
  refresh();
  return col.id;
}

/* ================= import ================= */
async function importFiles(files: FileList | File[]) {
  const list = [...files].filter((f) => f.type.startsWith('image/') || /\.(png|jpe?g|heic|heif|webp)$/i.test(f.name));
  if (!list.length) return;
  const known = new Set(S.shots.map((s) => s.id));
  S.importing = { done: 0, total: list.length };
  let failed = 0;
  for (const f of list) {
    const id = `${f.name}|${f.size}|${f.lastModified}`;
    try {
      if (!known.has(id)) {
        const p = await prepare(f);
        await put('blobs', { id, thumb: p.thumb, full: p.full });
        const shot: Shot = {
          id, name: f.name, w: p.w, h: p.h, created: f.lastModified || Date.now(), added: Date.now(),
          fav: false, cat: null, catManual: false, status: 0, text: '', hash: p.hash, cols: [],
        };
        await save(shot);
        S.shots.push(shot); known.add(id);
      }
    } catch { failed++; }
    S.importing!.done++;
    scheduleRefresh();
  }
  S.importing = null;
  if (failed) toast(`Не удалось прочитать файлов: ${failed}`);
  refresh();
  void startOcr();
}

/* ================= OCR queue ================= */
async function startOcr() {
  if (S.ocr.running) return;
  const todo = S.shots.filter((s) => s.status === 0).sort(byDate);
  if (!todo.length) return;
  S.ocr = { running: true, done: 0, total: todo.length, error: '' };
  let streak = 0;
  for (const shot of todo) {
    if (document.visibilityState === 'hidden') break; // iOS freezes background pages; resume when visible again
    try {
      const b = await getBlobs(shot.id);
      if (!b) throw new Error('нет сохранённого изображения');
      const text = await recognize(b.full);
      shot.text = text; shot.status = 1; shot.err = undefined;
      if (!shot.catManual) shot.cat = classify(text).category;
      streak = 0;
    } catch (e) {
      shot.status = 2; shot.err = e instanceof Error ? e.message : String(e);
      streak++;
    }
    await save(shot);
    S.ocr.done++;
    scheduleRefresh();
    if (streak >= 3) { S.ocr.error = shot.err ?? 'ошибка распознавания'; break; }
  }
  S.ocr.running = false;
  refresh();
}

/* ================= overlays ================= */
function overlay(html: string, cls = ''): HTMLElement {
  const el = document.createElement('div');
  el.className = `overlay ${cls}`;
  el.innerHTML = html;
  document.body.appendChild(el);
  requestAnimationFrame(() => el.classList.add('in'));
  return el;
}
function closeOverlay(el: HTMLElement) { el.classList.remove('in'); setTimeout(() => el.remove(), 200); }

function sheet(title: string, items: { value: string; label: string; icon?: string; danger?: boolean; check?: boolean }[]): Promise<string | null> {
  return new Promise((resolve) => {
    const el = overlay(`<div class="sheet"><div class="grab"></div><h3>${esc(title)}</h3>
      ${items.map((i) => `<button class="row-btn ${i.danger ? 'danger' : ''}" data-v="${esc(i.value)}">${i.icon ? icon(i.icon, 20) : ''}<span>${esc(i.label)}</span>${i.check ? icon('check', 18) : ''}</button>`).join('')}
      <button class="row-btn cancel" data-v="">Отмена</button></div>`, 'dim');
    el.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      const b = t.closest<HTMLElement>('[data-v]');
      if (b || t === el) { closeOverlay(el); resolve(b?.dataset.v || null); }
    });
  });
}
function confirmBox(title: string, text: string, ok: string, danger = false): Promise<boolean> {
  return new Promise((resolve) => {
    const el = overlay(`<div class="dialog"><h3>${esc(title)}</h3><p>${esc(text)}</p>
      <div class="dlg-btns"><button data-v="0" class="btn secondary">Отмена</button><button data-v="1" class="btn ${danger ? 'danger' : ''}">${esc(ok)}</button></div></div>`, 'dim center');
    el.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-v]');
      if (b || e.target === el) { closeOverlay(el); resolve(b?.dataset.v === '1'); }
    });
  });
}
function promptBox(title: string, initial = ''): Promise<string | null> {
  return new Promise((resolve) => {
    const el = overlay(`<form class="dialog"><h3>${esc(title)}</h3>
      <input id="pb" class="input" maxlength="60" value="${esc(initial)}" autocomplete="off" placeholder="Название">
      <div class="dlg-btns"><button type="button" data-v="0" class="btn secondary">Отмена</button><button type="submit" class="btn">Готово</button></div></form>`, 'dim center');
    const input = el.querySelector<HTMLInputElement>('#pb')!;
    setTimeout(() => input.focus(), 250);
    el.addEventListener('submit', (e) => { e.preventDefault(); closeOverlay(el); resolve(input.value.trim() || null); });
    el.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('[data-v="0"]') || e.target === el) { closeOverlay(el); resolve(null); }
    });
  });
}
let toastTimer: number | undefined;
function toast(text: string) {
  let t = document.getElementById('toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; document.body.appendChild(t); }
  t.textContent = text; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = window.setTimeout(() => t!.classList.remove('show'), 2600);
}

async function pickCollection(ids: string[]) {
  const items = S.cols.map((c) => ({ value: String(c.id), label: c.name, icon: 'folder' }));
  items.unshift({ value: 'new', label: 'Новая коллекция…', icon: 'plus' });
  const v = await sheet(ids.length === 1 ? 'В коллекцию' : `В коллекцию: ${ids.length}`, items);
  if (!v) return;
  let colId = Number(v);
  if (v === 'new') {
    const name = await promptBox('Новая коллекция');
    if (!name) return;
    colId = await createCollection(name);
  }
  await addToCollection(ids, colId);
  toast('Добавлено в коллекцию');
}
async function pickCategory(id: string) {
  const s = shotById(id); if (!s) return;
  const v = await sheet('Категория', CATEGORIES.map((c) => ({ value: c.id, label: c.title, check: s.cat === c.id })));
  if (v) await setCategory(id, v as CategoryId);
}
async function confirmRemove(ids: string[]): Promise<boolean> {
  const ok = await confirmBox(
    ids.length === 1 ? 'Убрать скриншот?' : `Убрать скриншоты: ${ids.length}?`,
    'Они исчезнут только из ScreenBox. Из галереи iPhone веб-приложение удалять не может — оригиналы останутся в «Фото».',
    'Убрать', true);
  if (ok) await removeShots(ids);
  return ok;
}

/* ================= viewer ================= */
let viewerUrl = '';
async function openViewer(id: string) {
  S.viewer = id; S.showText = false;
  const b = await getBlobs(id);
  if (viewerUrl) URL.revokeObjectURL(viewerUrl);
  viewerUrl = b ? URL.createObjectURL(b.full) : '';
  renderViewer();
}
function closeViewer() {
  S.viewer = null;
  $('viewer').classList.remove('open');
  if (viewerUrl) { URL.revokeObjectURL(viewerUrl); viewerUrl = ''; }
}
function renderViewer() {
  const el = $('viewer');
  const s = S.viewer ? shotById(S.viewer) : null;
  if (!s) { el.classList.remove('open'); return; }
  const info = s.status === 0 ? 'Этот скриншот ещё не распознан.' : s.status === 2 ? `Не удалось распознать: ${s.err ?? 'ошибка'}` : s.text || 'Текст на скриншоте не найден.';
  el.innerHTML = `
    <div class="v-top"><button class="icon-btn" data-act="v-close">${icon('x', 22)}</button>
      <div class="v-meta"><b>${esc(s.name)}</b><span>${fmtDate(s.created, true)} · ${esc(categoryInfo(s.cat).title)}</span></div></div>
    <div class="v-img"><img src="${viewerUrl}" alt=""></div>
    ${S.showText ? `<div class="v-text"><div class="v-text-body" id="vtext">${esc(info)}</div>
      ${s.text ? `<button class="link" data-act="v-copy">${icon('copy', 16)} Скопировать текст</button>` : ''}</div>` : ''}
    <div class="v-bar">
      <button data-act="v-fav" class="${s.fav ? 'on' : ''}">${icon('heart', 24, s.fav)}<span>Избранное</span></button>
      <button data-act="v-col">${icon('folder', 24)}<span>Коллекция</span></button>
      <button data-act="v-cat">${icon('tag', 24)}<span>Категория</span></button>
      <button data-act="v-text" class="${S.showText ? 'on' : ''}">${icon('text', 24)}<span>Текст</span></button>
      <button data-act="v-del" class="danger">${icon('trash', 24)}<span>Убрать</span></button>
    </div>`;
  el.classList.add('open');
}

/* ================= rendering ================= */
let refreshTimer: number | undefined;
function scheduleRefresh() { clearTimeout(refreshTimer); refreshTimer = window.setTimeout(refresh, 350); }
function refresh() { clearTimeout(refreshTimer); render(); if (S.viewer) renderViewer(); }

function progressCard(): string {
  const waiting = S.shots.filter((s) => s.status === 0).length;
  if (S.importing) {
    const { done, total } = S.importing;
    return `<div class="card"><div class="between"><b>Добавляю скриншоты</b><span class="dim num">${done} из ${total}</span></div><div class="bar"><i style="width:${(done / total) * 100}%"></i></div></div>`;
  }
  if (S.ocr.error) {
    return `<div class="card"><b>Распознавание остановлено</b><p class="dim">${esc(S.ocr.error)}</p><button class="btn secondary" data-act="ocr-retry">Повторить</button></div>`;
  }
  if (S.ocr.running || waiting > 0) {
    const total = S.ocr.total || waiting;
    return `<div class="card"><div class="between"><b>${S.ocr.running ? 'Распознаю текст' : 'Распознавание ждёт'}</b><span class="dim num">осталось ${waiting}</span></div>
      <div class="bar"><i style="width:${total ? (S.ocr.done / total) * 100 : 0}%"></i></div>
      <p class="dim small">Держите приложение открытым: iPhone замораживает страницу в фоне.</p>
      ${S.ocr.running ? '' : '<button class="btn secondary" data-act="ocr-retry">Продолжить</button>'}</div>`;
  }
  return '';
}

function counts() {
  const total = S.shots.length;
  const analyzed = S.shots.filter((s) => s.status === 1).length;
  const failed = S.shots.filter((s) => s.status === 2).length;
  const byCat: Record<string, number> = {};
  S.shots.forEach((s) => { if (s.cat) byCat[s.cat] = (byCat[s.cat] ?? 0) + 1; });
  return { total, analyzed, failed, waiting: total - analyzed - failed, fav: S.shots.filter((s) => s.fav).length, byCat };
}

function tile(id: string, selected: boolean): string {
  const s = shotById(id)!;
  return `<button class="tile ${selected ? 'sel' : ''}" data-act="tile" data-id="${esc(id)}">${thumbImg(id)}
    ${s.fav ? `<span class="fav-dot">${icon('heart', 11, true)}</span>` : ''}${selected ? `<span class="chk">${icon('check', 14)}</span>` : ''}</button>`;
}

function selectionBar(forCol?: number): string {
  if (!S.sel.size) return '';
  return `<div class="selbar"><span class="selcount">Выбрано: ${S.sel.size}</span><div>
    <button data-act="sel-col">${icon('folder', 22)}<span>В коллекцию</span></button>
    <button data-act="sel-fav">${icon('heart', 22)}<span>Избранное</span></button>
    ${forCol != null ? `<button data-act="sel-unlink">${icon('x', 22)}<span>Убрать</span></button>` : ''}
    <button data-act="sel-del" class="danger">${icon('trash', 22)}<span>Удалить</span></button>
    <button data-act="sel-clear">${icon('x', 22)}<span>Отмена</span></button></div></div>`;
}

function catChips(): string {
  return `<div class="chips"><button class="chip ${S.cat === null ? 'on' : ''}" data-act="cat" data-c="">Все</button>${
    CATEGORIES.map((c) => `<button class="chip ${S.cat === c.id ? 'on' : ''}" data-act="cat" data-c="${c.id}">${catIcon(c.id, 15)}${c.title}</button>`).join('')}</div>`;
}

function grid(list: Shot[]): string {
  const part = list.slice(0, S.limit);
  return `<div class="grid">${part.map((s) => tile(s.id, S.sel.has(s.id))).join('')}</div>${list.length > S.limit ? '<div id="more" class="more">Загружаю…</div>' : ''}`;
}

const importButton = (label = 'Добавить скриншоты') => `<button class="btn" data-act="pick">${icon('plus', 18)} ${label}</button>`;

function viewHome(): string {
  const c = counts();
  const used = CATEGORIES.filter((x) => (c.byCat[x.id] ?? 0) > 0).length;
  const recent = [...S.shots].sort(byDate).slice(0, 12);
  const favs = S.shots.filter((s) => s.fav).sort(byDate).slice(0, 12);
  return `<header class="head"><h1>ScreenBox</h1><p class="dim">Ваши скриншоты, разобранные по темам</p></header>
    ${progressCard()}
    ${c.total === 0 ? `<div class="card center-card">${icon('photos', 40)}<h3>Добавьте скриншоты</h3>
      <p class="dim">Нажмите кнопку и выберите снимки в «Фото» (удобно открыть альбом «Снимки экрана»). Всё остаётся на этом iPhone: текст распознаётся офлайн.</p>${importButton()}</div>` : ''}
    <div class="tiles">
      <div class="card stat">${icon('photos', 20)}<b class="num">${c.total}</b><span class="dim">Скриншотов</span></div>
      <div class="card stat">${icon('grid', 20)}<b class="num">${used}</b><span class="dim">Категорий</span></div>
      <div class="card stat">${icon('heart', 20)}<b class="num">${c.fav}</b><span class="dim">В избранном</span></div>
      <div class="card stat">${icon('folder', 20)}<b class="num">${S.cols.length}</b><span class="dim">Коллекций</span></div></div>
    ${c.total ? `<h2>Статистика библиотеки</h2><div class="card"><div class="between"><span>Распознано</span><span class="num">${c.analyzed} из ${c.total}</span></div>
      <div class="bar"><i style="width:${(c.analyzed / c.total) * 100}%"></i></div>
      ${c.failed ? `<p class="dim small">Не удалось обработать: ${c.failed} (Настройки → повторить)</p>` : ''}</div>
      <h2>Категории</h2><div class="card list">${CATEGORIES.map((x) => {
        const n = c.byCat[x.id] ?? 0;
        return `<button class="cat-row" data-act="goto-cat" data-c="${x.id}"><div class="between"><span class="lbl">${catIcon(x.id)} ${x.title}</span><span class="dim num">${n}</span></div>
          <div class="bar"><i style="width:${(n / c.total) * 100}%"></i></div></button>`;
      }).join('')}</div>` : ''}
    ${recent.length ? `<div class="between"><h2>Последние</h2><button class="link" data-act="goto" data-r="shots">Все</button></div><div class="hscroll">${recent.map((s) => `<button class="hthumb" data-act="open" data-id="${esc(s.id)}">${thumbImg(s.id)}</button>`).join('')}</div>` : ''}
    ${favs.length ? `<h2>Избранное</h2><div class="hscroll">${favs.map((s) => `<button class="hthumb" data-act="open" data-id="${esc(s.id)}">${thumbImg(s.id)}</button>`).join('')}</div>` : ''}`;
}

function viewShots(): string {
  const list = S.shots.filter((s) => !S.cat || s.cat === S.cat).sort(byDate);
  return `<header class="head row"><div><h1>Скриншоты</h1><p class="dim">${S.cat ? `${categoryInfo(S.cat).title}: ${list.length}` : `Всего: ${list.length}`} · удерживайте, чтобы выбрать</p></div>
      <button class="icon-btn" data-act="pick" aria-label="Добавить">${icon('plus', 22)}</button></header>
    ${progressCard()}${catChips()}
    ${list.length ? grid(list) : `<div class="empty">${icon('photos', 44)}<h3>Здесь пока пусто</h3><p class="dim">${S.shots.length ? 'В этой категории нет скриншотов.' : 'Добавьте скриншоты кнопкой «+».'}</p></div>`}
    ${selectionBar()}`;
}

function viewCols(): string {
  return `<header class="head row"><div><h1>Коллекции</h1><p class="dim">Свои подборки скриншотов</p></div>
      <button class="btn small-btn" data-act="new-col">${icon('plus', 16)} Новая</button></header>
    ${S.cols.length ? `<div class="cols">${S.cols.map((c) => {
      const items = S.shots.filter((s) => s.cols.includes(c.id)).sort(byDate);
      return `<button class="col-card" data-act="open-col" data-id="${c.id}">
        <div class="cover">${items[0] ? thumbImg(items[0].id) : icon('folder', 30)}</div><b>${esc(c.name)}</b><span class="dim small">${items.length} шт.</span></button>`;
    }).join('')}</div>` : `<div class="empty">${icon('folder', 44)}<h3>Коллекций пока нет</h3><p class="dim">Создайте коллекцию, затем выберите скриншоты (удерживайте) и добавьте их.</p></div>`}`;
}

function viewCol(): string {
  const col = S.cols.find((c) => String(c.id) === S.routeArg);
  if (!col) return `<div class="empty"><h3>Коллекция не найдена</h3><button class="btn" data-act="goto" data-r="cols">К коллекциям</button></div>`;
  const list = S.shots.filter((s) => s.cols.includes(col.id)).sort(byDate);
  return `<header class="head row"><button class="icon-btn" data-act="goto" data-r="cols" aria-label="Назад">${icon('back', 22)}</button>
      <div class="grow"><h1>${esc(col.name)}</h1><p class="dim">${list.length} шт.</p></div>
      <button class="icon-btn" data-act="col-menu" aria-label="Меню">${icon('more', 22)}</button></header>
    ${list.length ? grid(list) : `<div class="empty">${icon('photos', 44)}<h3>Коллекция пуста</h3><p class="dim">Выберите скриншоты на вкладке «Скриншоты» и добавьте их сюда.</p></div>`}
    ${selectionBar(col.id)}`;
}

function viewSearch(): string {
  return `<header class="head"><h1>Поиск</h1></header>
    <label class="searchbox">${icon('search', 18)}<input id="q" type="search" inputmode="search" enterkeyhint="search" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="Текст внутри скриншотов" value="${esc(S.q)}"></label>
    ${catChips()}<div id="results"></div>`;
}

function searchResults(): string {
  const waiting = S.shots.filter((s) => s.status === 0).length;
  const tokens = normalizeText(S.q).split(/[^\p{L}\p{N}]+/u).filter(Boolean).slice(0, 8);
  if (!tokens.length) {
    return `<div class="empty">${icon('search', 44)}<h3>Ищите по тексту на картинках</h3><p class="dim">${waiting ? `Распознано ${S.shots.length - waiting} из ${S.shots.length}. Остальные появятся в поиске после распознавания.` : 'Например: имя, номер, сумма, название магазина.'}</p></div>`;
  }
  const hits = S.shots.filter((s) => !S.cat || s.cat === S.cat).map((s) => {
    const hay = normalizeText(`${s.text}\n${s.name}`);
    if (!tokens.every((t) => hay.includes(t))) return null;
    const score = tokens.reduce((n, t) => n + hay.split(t).length - 1, 0);
    return { s, score, at: hay.indexOf(tokens[0]) };
  }).filter((x): x is { s: Shot; score: number; at: number } => !!x).sort((a, b) => b.score - a.score || byDate(a.s, b.s)).slice(0, 80);
  if (!hits.length) return `<div class="empty">${icon('search', 44)}<h3>Ничего не найдено</h3><p class="dim">${waiting ? `Распознавание ещё идёт: осталось ${waiting}.` : 'Попробуйте другое слово или уберите фильтр категории.'}</p></div>`;
  const re = new RegExp(`(${tokens.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi');
  return hits.map(({ s, at }) => {
    const flat = s.text.replace(/\s+/g, ' ');
    const i = Math.max(0, Math.min(at, flat.length) - 40);
    const snippet = esc(flat.slice(i, i + 130)).replace(re, '<mark>$1</mark>');
    return `<button class="hit" data-act="open" data-id="${esc(s.id)}"><div class="hit-thumb">${thumbImg(s.id)}</div>
      <div class="hit-body"><span class="accent small">${esc(categoryInfo(s.cat).title)} · ${fmtDate(s.created)}</span><span class="snip">${i > 0 ? '…' : ''}${snippet || esc(s.name)}</span></div></button>`;
  }).join('');
}

function viewDups(): string {
  const d = S.dups;
  const groups = d.groups;
  return `<header class="head row"><button class="icon-btn" data-act="goto" data-r="settings" aria-label="Назад">${icon('back', 22)}</button><div class="grow"><h1>Дубликаты</h1></div></header>
    <p class="dim">Ищем одинаковые и очень похожие скриншоты по картинке и распознанному тексту. Ничего не удаляется без вашего подтверждения.</p>
    ${S.shots.some((s) => s.status === 0) ? `<div class="card"><b>Не всё распознано</b><p class="dim">Сравнение текста точнее после распознавания всех снимков.</p></div>` : ''}
    <button class="btn" data-act="dups-run" ${d.running ? 'disabled' : ''}>${d.running ? 'Ищу…' : groups ? 'Искать заново' : 'Найти дубликаты'}</button>
    ${groups && !groups.length ? `<div class="empty">${icon('check', 44)}<h3>Дубликатов не найдено</h3></div>` : ''}
    ${(groups ?? []).map((g, gi) => {
      const items = g.ids.map(shotById).filter((x): x is Shot => !!x).sort((a, b) => a.created - b.created);
      return `<div class="card"><div class="between"><b>${g.kind === 'exact' ? 'Одинаковые' : 'Похожие'} · ${items.length}</b><button class="link" data-act="dups-copies" data-g="${gi}">Выбрать копии</button></div>
        <div class="hscroll">${items.map((s, i) => `<div class="dup"><button class="hthumb ${d.sel.has(s.id) ? 'sel' : ''}" data-act="dups-toggle" data-id="${esc(s.id)}">${thumbImg(s.id)}${d.sel.has(s.id) ? `<span class="chk">${icon('check', 14)}</span>` : ''}</button>
          <span class="dim small">${i === 0 ? 'самый ранний' : fmtDate(s.created)}</span></div>`).join('')}</div></div>`;
    }).join('')}
    ${d.sel.size ? `<button class="btn danger" data-act="dups-del">${icon('trash', 18)} Убрать выбранные (${d.sel.size})</button>` : groups?.length ? '<p class="dim small center">Нажмите на снимок, чтобы выбрать.</p>' : ''}`;
}

function viewSettings(): string {
  const c = counts();
  const standalone = (navigator as any).standalone === true || matchMedia('(display-mode: standalone)').matches;
  return `<header class="head"><h1>Настройки</h1></header>
    ${standalone ? '' : `<div class="card"><b>Установите на экран «Домой»</b><p class="dim">В Safari нажмите «Поделиться» → «На экран „Домой“». Так приложение открывается как обычное, работает без интернета, а iPhone реже стирает его данные.</p></div>`}
    <div class="card list"><b>Библиотека</b>
      <div class="between"><span class="dim">Скриншотов</span><span class="num">${c.total}</span></div>
      <button class="btn" data-act="pick">${icon('plus', 18)} Добавить скриншоты</button></div>
    <div class="card list"><b>Распознавание текста</b>
      <div class="between"><span class="dim">Распознано</span><span class="num">${c.analyzed} из ${c.total}</span></div>
      <div class="between"><span class="dim">В очереди</span><span class="num">${c.waiting}</span></div>
      <div class="between"><span class="dim">С ошибкой</span><span class="num">${c.failed}</span></div>
      <div class="between"><span class="dim">Языки</span><span>русский, английский</span></div>
      ${c.waiting && !S.ocr.running ? '<button class="btn" data-act="ocr-retry">Продолжить распознавание</button>' : ''}
      ${c.failed ? '<button class="btn secondary" data-act="ocr-failed">Повторить неудачные</button>' : ''}
      ${c.total ? '<button class="btn secondary" data-act="ocr-all">Распознать всё заново</button>' : ''}</div>
    <div class="card list"><button class="cat-row" data-act="goto" data-r="dups"><div class="between"><span class="lbl">${icon('dup', 20)} Поиск дубликатов</span>${icon('back', 14)}</div></button></div>
    <div class="card list"><b>Хранилище</b><div class="between"><span class="dim">Занято</span><span class="num" id="usage">…</span></div>
      <button class="btn secondary" data-act="persist">Защитить данные от очистки</button>
      <button class="btn danger" data-act="wipe">${icon('trash', 18)} Стереть все данные</button></div>
    <div class="card"><b>Конфиденциальность</b><p class="dim">Всё хранится только на этом iPhone, в памяти браузера. Нет аккаунтов, серверов и отправки данных. Веб-приложение не может читать галерею само и удалять из неё фото: вы выбираете снимки вручную, а «Убрать» стирает их только из ScreenBox.</p></div>`;
}

const ROUTES: Route[] = ['home', 'shots', 'cols', 'search', 'settings'];

function render() {
  const main = $('view');
  const y = window.scrollY;
  document.querySelectorAll<HTMLElement>('.tabbar [data-r]').forEach((b) => {
    const r = b.dataset.r;
    b.classList.toggle('on', r === S.route || (r === 'cols' && S.route === 'col') || (r === 'settings' && S.route === 'dups'));
  });
  if (S.route === 'search' && document.getElementById('q')) {
    $('results').innerHTML = searchResults();
  } else {
    main.innerHTML = { home: viewHome, shots: viewShots, cols: viewCols, col: viewCol, search: viewSearch, settings: viewSettings, dups: viewDups }[S.route]();
    if (S.route === 'search') $('results').innerHTML = searchResults();
    if (S.route === 'settings') navigator.storage?.estimate?.().then((e) => {
      const u = document.getElementById('usage');
      if (u && e.usage != null) u.textContent = `${(e.usage / 1048576).toFixed(0)} МБ`;
    }).catch(() => undefined);
  }
  observeThumbs();
  observeMore();
  if (y) window.scrollTo(0, y);
}

let moreObserver: IntersectionObserver | null = null;
function observeMore() {
  const el = document.getElementById('more');
  if (!el) return;
  moreObserver ??= new IntersectionObserver((e) => {
    if (e.some((x) => x.isIntersecting)) { S.limit += 60; moreObserver!.disconnect(); render(); }
  }, { rootMargin: '800px 0px' });
  moreObserver.disconnect();
  moreObserver.observe(el);
}

function go(route: Route, arg = '') {
  S.sel.clear(); S.limit = 60;
  S.route = route; S.routeArg = arg;
  if (route !== 'shots' && route !== 'search') S.cat = route === 'home' ? null : S.cat;
  location.hash = arg ? `#/${route}/${arg}` : `#/${route}`;
  window.scrollTo(0, 0);
  render();
}
function readHash() {
  const [r, arg = ''] = location.hash.replace(/^#\//, '').split('/');
  const route = (['home', 'shots', 'cols', 'search', 'settings', 'col', 'dups'] as Route[]).includes(r as Route) ? (r as Route) : 'home';
  S.route = route; S.routeArg = arg;
}

/* ================= events ================= */
let pressTimer: number | undefined;
let longPressed = false;

document.addEventListener('pointerdown', (e) => {
  const t = (e.target as HTMLElement).closest<HTMLElement>('[data-act="tile"]');
  longPressed = false;
  if (!t) return;
  pressTimer = window.setTimeout(() => {
    longPressed = true;
    navigator.vibrate?.(15);
    toggleSel(t.dataset.id!);
  }, 450);
});
['pointerup', 'pointercancel', 'pointermove', 'scroll'].forEach((ev) => document.addEventListener(ev, () => clearTimeout(pressTimer), { passive: true }));

function toggleSel(id: string) {
  S.sel.has(id) ? S.sel.delete(id) : S.sel.add(id);
  render();
}

document.addEventListener('click', async (e) => {
  const el = (e.target as HTMLElement).closest<HTMLElement>('[data-act], .tabbar [data-r]');
  if (!el) return;
  if (el.closest('.tabbar')) { go(el.dataset.r as Route); return; }
  const a = el.dataset.act!;
  const id = el.dataset.id ?? '';
  switch (a) {
    case 'tile':
      if (longPressed) { longPressed = false; return; }
      if (S.sel.size) toggleSel(id); else void openViewer(id);
      break;
    case 'open': void openViewer(id); break;
    case 'pick': $<HTMLInputElement>('file').click(); break;
    case 'goto': go(el.dataset.r as Route); break;
    case 'goto-cat': S.cat = (el.dataset.c as CategoryId); go('shots'); break;
    case 'cat': S.cat = (el.dataset.c || null) as CategoryId | null; S.limit = 60; S.sel.clear(); render(); break;
    case 'new-col': { const n = await promptBox('Новая коллекция'); if (n) await createCollection(n); break; }
    case 'open-col': go('col', id); break;
    case 'col-menu': {
      const col = S.cols.find((c) => String(c.id) === S.routeArg); if (!col) break;
      const v = await sheet(col.name, [{ value: 'rename', label: 'Переименовать', icon: 'tag' }, { value: 'delete', label: 'Удалить коллекцию', icon: 'trash', danger: true }]);
      if (v === 'rename') {
        const n = await promptBox('Название', col.name);
        if (n) { col.name = n; await put('cols', col); refresh(); }
      } else if (v === 'delete' && await confirmBox('Удалить коллекцию?', 'Сами скриншоты останутся в ScreenBox.', 'Удалить', true)) {
        await del('cols', col.id);
        S.cols = S.cols.filter((c) => c.id !== col.id);
        for (const s of S.shots) if (s.cols.includes(col.id)) { s.cols = s.cols.filter((c) => c !== col.id); await save(s); }
        go('cols');
      }
      break;
    }
    case 'sel-col': await pickCollection([...S.sel]); S.sel.clear(); refresh(); break;
    case 'sel-fav': for (const i of [...S.sel]) { const s = shotById(i); if (s) { s.fav = true; await save(s); } } S.sel.clear(); refresh(); break;
    case 'sel-unlink': await removeFromCollection([...S.sel], Number(S.routeArg)); S.sel.clear(); refresh(); break;
    case 'sel-del': await confirmRemove([...S.sel]); break;
    case 'sel-clear': S.sel.clear(); render(); break;
    case 'ocr-retry': S.ocr.error = ''; for (const s of S.shots) if (s.status === 2 && S.ocr.error === '') { /* keep failed until user asks */ } void startOcr(); render(); break;
    case 'ocr-failed': for (const s of S.shots) if (s.status === 2) { s.status = 0; s.err = undefined; await save(s); } S.ocr.error = ''; refresh(); void startOcr(); break;
    case 'ocr-all':
      if (await confirmBox('Распознать заново?', 'Результаты распознавания будут посчитаны снова. Ручные категории, избранное и коллекции сохранятся.', 'Начать')) {
        for (const s of S.shots) { s.status = 0; s.text = ''; s.err = undefined; if (!s.catManual) s.cat = null; await save(s); }
        S.ocr.error = ''; refresh(); void startOcr();
      }
      break;
    case 'persist': {
      const ok = await navigator.storage?.persist?.().catch(() => false);
      toast(ok ? 'Данные защищены от автоочистки' : 'Safari не подтвердил защиту. Установите приложение на экран «Домой».');
      break;
    }
    case 'wipe':
      if (await confirmBox('Стереть все данные?', 'Все скриншоты, распознанный текст и коллекции в ScreenBox будут удалены. Фото в галерее не затрагиваются.', 'Стереть', true)) {
        await disposeOcr(); await clearAll();
        thumbUrl.forEach((u) => URL.revokeObjectURL(u)); thumbUrl.clear();
        S.shots = []; S.cols = []; S.sel.clear(); S.dups = { groups: null, running: false, sel: new Set() };
        refresh(); toast('Данные стёрты');
      }
      break;
    case 'dups-run': {
      S.dups.running = true; S.dups.sel.clear(); render();
      const items = S.shots.filter((s) => s.hash).map((s) => ({ id: s.id, hash: s.hash, width: s.w, height: s.h, text: s.text }));
      S.dups.groups = await findDuplicateGroups(items);
      S.dups.running = false; render();
      break;
    }
    case 'dups-toggle': S.dups.sel.has(id) ? S.dups.sel.delete(id) : S.dups.sel.add(id); render(); break;
    case 'dups-copies': {
      const g = S.dups.groups?.[Number(el.dataset.g)]; if (!g) break;
      const sorted = g.ids.map(shotById).filter((x): x is Shot => !!x).sort((a, b) => a.created - b.created);
      sorted.slice(1).forEach((s) => S.dups.sel.add(s.id)); render();
      break;
    }
    case 'dups-del': await confirmRemove([...S.dups.sel]); break;
    case 'v-close': closeViewer(); break;
    case 'v-fav': if (S.viewer) await toggleFav(S.viewer); break;
    case 'v-col': if (S.viewer) await pickCollection([S.viewer]); break;
    case 'v-cat': if (S.viewer) await pickCategory(S.viewer); break;
    case 'v-text': S.showText = !S.showText; renderViewer(); break;
    case 'v-del': if (S.viewer) await confirmRemove([S.viewer]); break;
    case 'v-copy': {
      const s = S.viewer ? shotById(S.viewer) : null; if (!s) break;
      try { await navigator.clipboard.writeText(s.text); toast('Текст скопирован'); }
      catch {
        const r = document.createRange(); r.selectNodeContents($('vtext'));
        const sel = getSelection(); sel?.removeAllRanges(); sel?.addRange(r);
        toast('Нажмите «Скопировать» в меню iOS');
      }
      break;
    }
  }
});

document.addEventListener('input', (e) => {
  const t = e.target as HTMLInputElement;
  if (t.id === 'q') { S.q = t.value; $('results').innerHTML = searchResults(); observeThumbs(); }
});
$<HTMLInputElement>('file').addEventListener('change', (e) => {
  const input = e.target as HTMLInputElement;
  if (input.files?.length) void importFiles(input.files).finally(() => { input.value = ''; });
});
window.addEventListener('hashchange', () => { readHash(); render(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void startOcr(); });

/* ================= boot ================= */
async function boot() {
  try {
    S.shots = await getAll<Shot>('shots');
    S.cols = (await getAll<Col>('cols')).sort((a, b) => b.created - a.created);
  } catch (e) {
    $('view').innerHTML = `<div class="empty"><h3>Не удалось открыть хранилище</h3><p class="dim">${esc(String(e))}</p></div>`;
    return;
  }
  readHash();
  render();
  void startOcr();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => undefined);
}
void boot();

// exposed for automated checks
(window as any).__screenbox = { S, importFiles, startOcr };
