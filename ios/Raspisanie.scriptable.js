// Виджет расписания для приложения Scriptable (iPhone). Уроки 40 мин, перемены 5 мин, начало 08:00 (Ташкент).
const DAYS = {1:["Час будущего","Физика","Биология","Геометрия","Литература","Алгебра"],
2:["Англ. яз","Физ-ра","Биология","Узб. яз","Химия","Tarbiya"],
3:["Геометрия","Литература","Информатика","Рус. яз","Ист. Узб.","География"],
4:["Англ. яз","Химия","Узб. яз","Алгебра","Мир. история","Узб. яз"],
5:["Техн.","Информатика","Черчение","Физика","География","Алгебра"],
6:["Ист. Узб.","Физ-ра","Англ. яз","Гос. права","Рус. яз"]};
const START = 480, LESSON = 40, BREAK = 5, TASHKENT = 5 * 60; // UTC+5

// Ташкентские "стенные" часы через сдвиг от UTC
function wall(d) { return new Date(d.getTime() + TASHKENT * 60000); }
function fromWall(day, min) { // момент (Date) для дня и минут от полуночи по Ташкенту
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

const st = state(new Date());
const w = new ListWidget();
w.backgroundColor = Color.dynamic(new Color("#f2f2f7"), new Color("#000000"));
w.refreshAfterDate = st.next;
const t = w.addText(st.title.toUpperCase()); t.font = Font.semiboldSystemFont(12); t.textOpacity = 0.6;
if (st.main) { const m = w.addText(st.main); m.font = Font.boldSystemFont(20); m.minimumScaleFactor = 0.6; m.lineLimit = 2; }
if (st.end) {
  const d = w.addDate(st.end); d.applyTimerStyle(); d.font = Font.boldMonospacedSystemFont(30);
  d.textColor = st.brk ? Color.orange() : Color.blue();
}
if (st.sub) { const s = w.addText(st.sub); s.font = Font.systemFont(12); s.textOpacity = 0.6; }
if (config.runsInWidget) Script.setWidget(w); else await w.presentSmall();
Script.complete();
