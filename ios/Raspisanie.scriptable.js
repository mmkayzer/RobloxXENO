// Виджет 2x4 (средний) для Scriptable. Слева расписание (уроки 40 мин, перемены 5 мин), справа оценки.
// Оценки добавляются вручную: откройте скрипт в Scriptable (не из виджета).
const DAYS = {1:["Час будущего","Физика","Биология","Геометрия","Литература","Алгебра"],
2:["Англ. яз","Физ-ра","Биология","Узб. яз","Химия","Tarbiya"],
3:["Геометрия","Литература","Информатика","Рус. яз","Ист. Узб.","География"],
4:["Англ. яз","Химия","Узб. яз","Алгебра","Мир. история","Узб. яз"],
5:["Техн.","Информатика","Черчение","Физика","География","Алгебра"],
6:["Ист. Узб.","Физ-ра","Англ. яз","Гос. права","Рус. яз"]};
const START = 480, LESSON = 40, BREAK = 5, TASHKENT = 5 * 60;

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

// ---------- оценки (хранятся в файле на телефоне) ----------
const fm = FileManager.local();
const FILE = fm.joinPath(fm.documentsDirectory(), "raspisanie-grades.json");
function loadGrades() { try { return fm.fileExists(FILE) ? JSON.parse(fm.readString(FILE)) : []; } catch (e) { return []; } }
function saveGrades(g) { fm.writeString(FILE, JSON.stringify(g)); }
const avg = g => g.length ? (g.reduce((a, x) => a + x.v, 0) / g.length) : 0;
const gradeColor = v => v >= 5 ? Color.green() : v >= 4 ? Color.blue() : v >= 3 ? Color.orange() : Color.red();

async function menu() {
  while (true) {
    const g = loadGrades();
    const a = new Alert();
    a.title = "Оценки";
    a.message = g.length ? "Всего: " + g.length + ", средний балл: " + avg(g).toFixed(2) : "Оценок пока нет";
    a.addAction("+ Добавить оценку");
    a.addAction("Удалить последнюю");
    a.addCancelAction("Готово");
    const i = await a.presentSheet();
    if (i === 0) {
      const subs = [...new Set(Object.values(DAYS).flat())];
      const p = new Alert(); p.title = "Предмет";
      subs.forEach(s => p.addAction(s)); p.addCancelAction("Отмена");
      const si = await p.presentSheet(); if (si < 0) continue;
      const v = new Alert(); v.title = subs[si];
      [5, 4, 3, 2].forEach(n => v.addAction(String(n))); v.addCancelAction("Отмена");
      const vi = await v.presentSheet(); if (vi < 0) continue;
      g.push({ s: subs[si], v: [5, 4, 3, 2][vi], d: new Date().toISOString() });
      saveGrades(g);
    } else if (i === 1) { g.pop(); saveGrades(g); }
    else return;
  }
}

// ---------- виджет ----------
function build() {
  const st = state(new Date()), grades = loadGrades();
  const w = new ListWidget();
  w.backgroundColor = Color.dynamic(new Color("#f2f2f7"), new Color("#000000"));
  w.setPadding(12, 14, 12, 14);
  w.refreshAfterDate = st.next;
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
    const e = right.addText("Пока нет оценок. Откройте скрипт в Scriptable, чтобы добавить.");
    e.font = Font.systemFont(11); e.textOpacity = 0.6;
  } else {
    grades.slice(-5).reverse().forEach(x => {
      const r = right.addStack(); r.layoutHorizontally(); r.centerAlignContent();
      const n = r.addText(x.s); n.font = Font.systemFont(13); n.lineLimit = 1; n.minimumScaleFactor = 0.7;
      r.addSpacer();
      const v = r.addText(String(x.v)); v.font = Font.boldSystemFont(15); v.textColor = gradeColor(x.v);
      right.addSpacer(2);
    });
  }
  right.addSpacer();
  return w;
}

if (config.runsInWidget) { Script.setWidget(build()); }
else { await menu(); await build().presentMedium(); }
Script.complete();
