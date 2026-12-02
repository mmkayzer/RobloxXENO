// Виджет 2x4 (средний) для Scriptable. Слева расписание (уроки 40 мин, перемены 5 мин), справа оценки.
// Оценки подтягиваются из eMaktab (вход один раз через меню скрипта) и можно добавлять вручную.
const DAYS = {1:["Час будущего","Физика","Биология","Геометрия","Литература","Алгебра"],
2:["Англ. яз","Физ-ра","Биология","Узб. яз","Химия","Tarbiya"],
3:["Геометрия","Литература","Информатика","Рус. яз","Ист. Узб.","География"],
4:["Англ. яз","Химия","Узб. яз","Алгебра","Мир. история","Узб. яз"],
5:["Техн.","Информатика","Черчение","Физика","География","Алгебра"],
6:["Ист. Узб.","Физ-ра","Англ. яз","Гос. права","Рус. яз"]};
const START = 480, LESSON = 40, BREAK = 5, TASHKENT = 5 * 60;

// Просим iOS обновить виджет сразу после смены урока, но не реже чем раз в maxMin минут.
// (iOS сама решает, когда обновлять, поэтому запас нужен: гарантий по времени нет.)
function refreshAt(st, maxMin) {
  return new Date(Math.min(st.next.getTime() + 1000, Date.now() + maxMin * 60000));
}

// ---------- расписание ----------
function wall(d) { return new Date(d.getTime() + TASHKENT * 60000); }
function fromWall(day, min) {
  return new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate()) + (min - TASHKENT) * 60000);
}
function state(now) {
  const w = wall(now), dow = w.getUTCDay(), L = DAYS[dow] || [];
  const m = w.getUTCHours() * 60 + w.getUTCMinutes() + w.getUTCSeconds() / 60;
  const at = min => fromWall(w, min), s = i => START + i * (LESSON + BREAK);
  if (!L.length) return { title: "Выходной", main: "", next: at(24 * 60) };
  if (m < START) return { title: "До школы", main: L[0], end: at(START), next: at(START) };
  for (let i = 0; i < L.length; i++) {
    const a = s(i), b = a + LESSON;
    if (m >= a && m < b) return { title: "Урок " + (i + 1), main: L[i], sub: L[i + 1] ? "Потом: " + L[i + 1] : "Последний урок!", end: at(b), next: at(b) };
    if (L[i + 1] && m >= b && m < s(i + 1)) return { title: "Перемена", main: "Дальше: " + L[i + 1], end: at(s(i + 1)), next: at(s(i + 1)), brk: true };
  }
  return { title: "Уроки закончились", main: "", next: at(24 * 60) };
}

// ---------- оценки: eMaktab + ручные ----------
const fm = FileManager.local();
const FILE = fm.joinPath(fm.documentsDirectory(), "raspisanie-grades.json");
const URL_FEED = "https://emaktab.uz/userfeed";
const MARK = "__USER__START__PAGE__INITIAL__STATE__";
function loadDb() {
  try { if (fm.fileExists(FILE)) { const d = JSON.parse(fm.readString(FILE)); return Object.assign({ manual: [], site: [], t: 0 }, d); } } catch (e) {}
  return { manual: [], site: [], t: 0 };
}
function saveDb(db) { fm.writeString(FILE, JSON.stringify(db)); }
function allGrades(db) { return db.site.concat(db.manual).sort((a, b) => new Date(a.d) - new Date(b.d)); }
const avg = g => g.length ? (g.reduce((a, x) => a + x.v, 0) / g.length) : 0;
const gradeColor = v => v >= 5 ? Color.green() : v >= 4 ? Color.blue() : v >= 3 ? Color.orange() : Color.red();

// вырезает JSON-значение, начинающееся с позиции i (учитывает строки и вложенность)
function jsonAt(str, i) {
  while (/\s/.test(str[i])) i++;
  const open = str[i], close = open === "{" ? "}" : "]";
  if (open !== "{" && open !== "[") return null;
  let depth = 0, inStr = false;
  for (let j = i; j < str.length; j++) {
    const c = str[j];
    if (inStr) { if (c === "\\") j++; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true;
    else if (c === open) depth++;
    else if (c === close && --depth === 0) return JSON.parse(str.slice(i, j + 1));
  }
  return null;
}
// та же логика, что в Android-приложении: userMarks → ребёнок (по groupId) → marks
function parseGrades(html) {
  const a = html.indexOf(MARK); if (a < 0) return null;
  const k = '"userMarks":', b = html.indexOf(k, a); if (b < 0) return null;
  const root = jsonAt(html, b + k.length); if (!root) return null;
  const kids = root.children || []; if (!kids.length) return [];
  const gid = root.currentChild && root.currentChild.groupId;
  const kid = kids.find(c => c.groupId === gid) || kids[0];
  const out = [];
  for (const it of (kid.marks || [])) {
    const subj = it.subject && it.subject.name, date = it.date;
    if (!subj || date == null) continue;
    for (const m of (it.marks || [])) {
      if (m.value == null) continue;
      const val = String(m.value);
      if (!/^\d{1,3}$/.test(val)) continue;
      const max = m.maxValue != null && /^\d{1,3}$/.test(String(m.maxValue)) ? parseInt(m.maxValue) : 0;
      if (max !== 0) continue; // баллы за работы со шкалой не считаем оценками 2-5
      out.push({ s: subj, v: parseInt(val), d: new Date(parseInt(date) * 1000).toISOString() });
    }
  }
  return out;
}
function diagnose(html, href) {
  const L = ["Страница: " + (href || "?"), "Длина HTML: " + html.length, "Есть блок состояния: " + (html.indexOf(MARK) >= 0)];
  const a = html.indexOf(MARK);
  if (a >= 0) {
    const keys = [...new Set((html.slice(a, a + 3000000).match(/"user[A-Za-z]+":/g) || []))].slice(0, 20);
    L.push("Ключи user*: " + (keys.join(" ") || "нет"));
    const k = '"userMarks":', b = html.indexOf(k, a);
    L.push("Есть userMarks: " + (b >= 0));
    if (b >= 0) {
      let root = null; try { root = jsonAt(html, b + k.length); } catch (e) { L.push("Ошибка JSON: " + e.message); }
      if (root) {
        L.push("Ключи userMarks: " + Object.keys(root).join(" "));
        const kids = root.children || [];
        L.push("children: " + kids.length);
        kids.forEach((c, i) => L.push("ребёнок " + i + ": ключи " + Object.keys(c).join(" ") + "; marks: " + ((c.marks || []).length)));
      }
    }
  } else {
    const t = html.match(/<title>([^<]*)/i); L.push("Заголовок: " + (t ? t[1] : "?"));
  }
  return L.join("\n");
}
async function viaWebView(interactive) {
  const wv = new WebView();
  await wv.loadURL(URL_FEED);
  let html = await wv.getHTML();
  if (html.indexOf(MARK) < 0 && interactive) {
    await wv.present(true);               // войдите в eMaktab, затем закройте окно
    html = await wv.getHTML();
    if (html.indexOf(MARK) < 0) { await wv.loadURL(URL_FEED); html = await wv.getHTML(); }
  }
  let href = "";
  try { href = await wv.evaluateJavaScript("location.href", false); } catch (e) {}
  let cookie = "", ua = "";
  try { cookie = await wv.evaluateJavaScript("document.cookie", false); ua = await wv.evaluateJavaScript("navigator.userAgent", false); } catch (e) {}
  return { html, cookie, ua, href };
}
async function viaRequest(db) { // фоновое обновление из виджета по сохранённым cookie
  if (!db.cookie) return null;
  const r = new Request(URL_FEED);
  r.headers = { Cookie: db.cookie, "User-Agent": db.ua || "Mozilla/5.0" };
  r.onRedirect = () => null;
  const html = await r.loadString();
  return r.response && r.response.statusCode === 200 ? html : null;
}
function applySync(db, html, extra) {
  const g = parseGrades(html);
  if (g === null) return false;
  db.site = g; db.t = Date.now();
  if (extra) { if (extra.cookie) db.cookie = extra.cookie; if (extra.ua) db.ua = extra.ua; }
  saveDb(db); return true;
}
async function syncInApp() {
  const db = loadDb();
  const r = await viaWebView(true);
  const ok = applySync(db, r.html, r);
  const a = new Alert();
  if (ok && db.site.length) { a.title = "Готово"; a.message = "Оценок из eMaktab: " + db.site.length; a.addAction("OK"); await a.presentAlert(); return; }
  a.title = ok ? "Страница прочитана, оценок нет" : "Не удалось найти оценки";
  const rep = diagnose(r.html, r.href);
  a.message = rep;
  a.addAction("Скопировать отчёт"); a.addCancelAction("Закрыть");
  if ((await a.presentAlert()) === 0) { Pasteboard.copy(rep); }
}

async function menu() {
  while (true) {
    const db = loadDb(), g = allGrades(db);
    const a = new Alert();
    a.title = "Оценки";
    a.message = (g.length ? "Всего: " + g.length + ", средний балл: " + avg(g).toFixed(2) : "Оценок пока нет") +
      (db.t ? "\neMaktab обновлён: " + new Date(db.t).toLocaleString("ru-RU") : "\neMaktab ещё не подключён");
    a.addAction("Войти и обновить из eMaktab");
    a.addAction("+ Добавить вручную");
    a.addAction("Удалить последнюю ручную");
    a.addAction("Отключить eMaktab");
    a.addCancelAction("Готово");
    const i = await a.presentSheet();
    if (i === 0) await syncInApp();
    else if (i === 1) {
      const subs = [...new Set(Object.values(DAYS).flat())];
      const p = new Alert(); p.title = "Предмет";
      subs.forEach(s => p.addAction(s)); p.addCancelAction("Отмена");
      const si = await p.presentSheet(); if (si < 0) continue;
      const v = new Alert(); v.title = subs[si];
      [5, 4, 3, 2].forEach(n => v.addAction(String(n))); v.addCancelAction("Отмена");
      const vi = await v.presentSheet(); if (vi < 0) continue;
      db.manual.push({ s: subs[si], v: [5, 4, 3, 2][vi], d: new Date().toISOString() });
      saveDb(db);
    } else if (i === 2) { db.manual.pop(); saveDb(db); }
    else if (i === 3) { db.site = []; db.t = 0; delete db.cookie; saveDb(db); }
    else return;
  }
}

// ---------- виджет ----------
function build(db) {
  const st = state(new Date()), grades = allGrades(db);
  const w = new ListWidget();
  w.backgroundColor = Color.dynamic(new Color("#f2f2f7"), new Color("#000000"));
  w.setPadding(12, 14, 12, 14);
  w.refreshAfterDate = refreshAt(st, 5);
  const row = w.addStack(); row.layoutHorizontally();

  const left = row.addStack(); left.layoutVertically(); left.size = new Size(145, 0);
  const t = left.addText(st.title.toUpperCase()); t.font = Font.semiboldSystemFont(11); t.textOpacity = 0.6;
  if (st.main) { const m = left.addText(st.main); m.font = Font.boldSystemFont(17); m.minimumScaleFactor = 0.6; m.lineLimit = 2; }
  if (st.end) {
    const d = left.addDate(st.end); d.applyTimerStyle(); d.font = Font.boldMonospacedSystemFont(26);
    d.textColor = st.brk ? Color.orange() : Color.blue();
  }
  if (st.sub) { const s = left.addText(st.sub); s.font = Font.systemFont(11); s.textOpacity = 0.6; s.lineLimit = 1; }
  left.addSpacer();

  row.addSpacer(8);
  const div = row.addStack(); div.size = new Size(1, 100); div.backgroundColor = new Color("#8e8e93", 0.4);
  row.addSpacer(8);

  const right = row.addStack(); right.layoutVertically();
  const head = right.addStack(); head.layoutHorizontally();
  const h = head.addText("ОЦЕНКИ"); h.font = Font.semiboldSystemFont(11); h.textOpacity = 0.6;
  head.addSpacer();
  if (grades.length) { const a = head.addText("ср. " + avg(grades).toFixed(1)); a.font = Font.semiboldSystemFont(11); a.textColor = Color.blue(); }
  right.addSpacer(3);
  if (!grades.length) {
    const e = right.addText(db.t ? "В eMaktab оценок пока нет." : "Нет оценок. Откройте скрипт в Scriptable и выберите «Войти и обновить из eMaktab».");
    e.font = Font.systemFont(11); e.textOpacity = 0.6;
  } else {
    grades.slice(-4).reverse().forEach(x => {
      const r = right.addStack(); r.layoutHorizontally(); r.centerAlignContent();
      const n = r.addText(x.s); n.font = Font.systemFont(13); n.lineLimit = 1; n.minimumScaleFactor = 0.7;
      r.addSpacer();
      const v = r.addText(String(x.v)); v.font = Font.boldSystemFont(15); v.textColor = gradeColor(x.v);
      right.addSpacer(2);
    });
  }
  right.addSpacer();
  if (db.t) { const u = right.addText("обн. " + new Date(db.t).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" }));
    u.font = Font.systemFont(9); u.textOpacity = 0.45; }
  return w;
}

// ---------- экран блокировки ----------
const minLeft = st => st.end ? Math.max(1, Math.ceil((st.end - new Date()) / 60000)) : 0;
function lockLine(st) { // «Урок 3 · Химия · 12 мин»
  if (!st.main) return st.title;
  return st.title + " · " + st.main + (st.end ? " · " + minLeft(st) + " мин" : "");
}
function buildLock(family) {
  const st = state(new Date());
  const w = new ListWidget();
  w.refreshAfterDate = refreshAt(st, 1);
  if (family === "accessoryInline") {
    w.addText(lockLine(st));
  } else if (family === "accessoryCircular") {
    const n = (st.title.match(/\d+/) || [""])[0];
    const a = w.addText(n || (st.brk ? "☕" : "–")); a.font = Font.boldSystemFont(20); a.centerAlignText();
    if (st.end) { const d = w.addDate(st.end); d.applyTimerStyle(); d.font = Font.systemFont(11); d.centerAlignText(); }
  } else { // accessoryRectangular
    const a = w.addText(st.title); a.font = Font.semiboldSystemFont(11);
    if (st.main) { const m = w.addText(st.main); m.font = Font.boldSystemFont(14); m.lineLimit = 1; m.minimumScaleFactor = 0.7; }
    if (st.end) { const d = w.addDate(st.end); d.applyTimerStyle(); d.font = Font.boldMonospacedSystemFont(16); }
    if (st.sub) { const x = w.addText(st.sub); x.font = Font.systemFont(10); x.lineLimit = 1; }
  }
  return w;
}

if (config.runsInWidget) {
  const db = loadDb();
  if ((config.widgetFamily || "").indexOf("accessory") !== 0 && db.cookie && Date.now() - db.t > 30 * 60 * 1000) {
    try { const html = await viaRequest(db); if (html) applySync(db, html); } catch (e) {}
  }
  const fam = config.widgetFamily || "";
  if (fam.indexOf("accessory") === 0) Script.setWidget(buildLock(fam));
  else Script.setWidget(build(loadDb()));
} else { await menu(); await build(loadDb()).presentMedium(); }
Script.complete();
