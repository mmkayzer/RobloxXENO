import type { CategoryId } from './categories';

/** Weighted keyword rules (substrings of lower-cased text; ё folded to е). Russian, English, Uzbek (latin). */
const RULES: Record<Exclude<CategoryId, 'other'>, [string, number][]> = {
  shopping: [
    ['корзин', 3], ['в корзину', 3], ['купить', 2], ['заказ', 2], ['скидк', 2], ['доставк', 2],
    ['товар', 2], ['цена', 2], ['отзыв', 1], ['магазин', 2], ['акция', 2], ['распродаж', 2], ['артикул', 2],
    ['add to cart', 4], ['buy now', 3], ['free shipping', 3], ['order', 1], ['sale', 1], ['discount', 2],
    ['checkout', 3], ['wishlist', 2], ['savat', 3], ['sotib ol', 3], ['chegirma', 2], ['yetkazib', 2],
    ['uzum', 2], ['wildberries', 3], ['ozon', 2], ['amazon', 2], ['aliexpress', 3], ['olx', 2],
  ],
  documents: [
    ['паспорт', 4], ['договор', 3], ['справка', 3], ['свидетельств', 3], ['сертификат', 2], ['удостоверени', 3],
    ['документ', 2], ['заявлени', 2], ['доверенност', 3], ['инн', 2], ['пинфл', 4], ['pinfl', 4],
    ['полис', 3], ['лицензи', 2], ['протокол', 1], ['акт ', 1], ['приказ', 2],
    ['passport', 4], ['agreement', 3], ['contract', 3], ['certificate', 3], ['invoice', 2], ['identity', 2],
    ['driver license', 4], ['id card', 3], ['pasport', 4], ['shartnoma', 3], ['guvohnoma', 3], ['ariza', 2], ['ma\'lumotnoma', 3],
  ],
  conversations: [
    ['telegram', 3], ['whatsapp', 3], ['instagram', 1], ['messenger', 2], ['imessage', 3],
    ['печатает', 3], ['был(а) в сети', 4], ['был в сети', 4], ['была в сети', 4], ['в сети', 2], ['онлайн', 1],
    ['прочитано', 3], ['доставлено', 2], ['сообщени', 2], ['ответить', 2], ['пересланное', 3], ['вчера', 1],
    ['typing', 3], ['last seen', 4], ['online', 1], ['delivered', 2], ['read', 0.5], ['reply', 1], ['message', 1],
    ['yozmoqda', 3], ['xabar', 2], ['kecha', 1],
  ],
  finance: [
    ['баланс', 3], ['перевод', 3], ['платеж', 3], ['платёж', 3], ['оплата', 2], ['оплачено', 3], ['пополнени', 3],
    ['списани', 3], ['выписка', 3], ['транзакци', 3], ['комисси', 3], ['кэшбэк', 3], ['кешбэк', 3], ['кредит', 3],
    ['карта', 1], ['банк', 2], ['счёт', 2], ['счет', 2], ['курс', 1], ['депозит', 3], ['вклад', 2], ['налог', 2],
    ['click', 2], ['payme', 3], ['uzcard', 4], ['humo', 4], ['paynet', 3], ['visa', 1], ['mastercard', 2],
    ['balance', 3], ['transfer', 2], ['payment', 3], ['transaction', 3], ['deposit', 2], ['bank', 2], ['cashback', 3],
    ['to\'lov', 3], ['o\'tkazma', 3], ['hisob', 2], ['balans', 3], ['komissiya', 3],
  ],
  education: [
    ['урок', 2], ['задани', 2], ['домашн', 3], ['лекци', 3], ['экзамен', 3], ['контрольн', 3], ['самостоятельн', 2],
    ['формул', 3], ['теорем', 3], ['уравнени', 3], ['упражнени', 3], ['параграф', 3], ['учебник', 3], ['реферат', 2],
    ['тест', 1], ['вопрос', 1], ['ответ', 1], ['курс', 1], ['университет', 2], ['школ', 2], ['класс', 1], ['оценк', 2],
    ['homework', 3], ['lecture', 3], ['exam', 3], ['theorem', 3], ['equation', 3], ['lesson', 2], ['quiz', 3],
    ['university', 2], ['chapter', 2], ['syllabus', 3], ['emaktab', 4], ['dars', 2], ['uy vazifa', 4], ['imtihon', 3],
  ],
  travel: [
    ['рейс', 3], ['билет', 2], ['посадочный', 4], ['аэропорт', 3], ['вылет', 3], ['прилёт', 3], ['прилет', 3],
    ['отель', 3], ['гостиниц', 3], ['бронирован', 3], ['маршрут', 2], ['виза', 2], ['поезд', 2], ['вокзал', 2],
    ['пересадк', 3], ['терминал', 2], ['багаж', 3], ['тур', 1], ['путешестви', 2],
    ['flight', 3], ['boarding', 4], ['airport', 3], ['departure', 3], ['arrival', 3], ['hotel', 3], ['booking', 3],
    ['reservation', 2], ['itinerary', 4], ['gate', 1], ['baggage', 3], ['airbnb', 4], ['reys', 3], ['chipta', 3], ['mehmonxona', 3],
  ],
  ideas: [
    ['идея', 3], ['идеи', 3], ['заметк', 3], ['список дел', 4], ['to-do', 4], ['todo', 4], ['план', 1], ['цель', 1],
    ['цитата', 3], ['мысл', 2], ['вдохновени', 3], ['проект', 1], ['напомин', 2], ['не забыть', 3], ['надо сделать', 3],
    ['idea', 3], ['note', 1], ['notes', 2], ['reminder', 2], ['quote', 3], ['brainstorm', 4], ['checklist', 3],
    ['g\'oya', 3], ['eslatma', 3], ['rejalar', 2],
  ],
};

export type Classification = {
  category: CategoryId;
  /** 0..1 — how clear the winning category is; 0 for 'other'. */
  confidence: number;
  scores: Partial<Record<CategoryId, number>>;
};

export function normalizeText(text: string): string {
  return text.toLowerCase().replace(/ё/g, 'е').replace(/[’`ʻʼ]/g, "'");
}

const MIN_SCORE = 3;

export function classify(rawText: string): Classification {
  const text = normalizeText(rawText ?? '');
  if (text.trim().length < 3) return { category: 'other', confidence: 0, scores: {} };

  const scores: Partial<Record<CategoryId, number>> = {};
  for (const [cat, rules] of Object.entries(RULES) as [Exclude<CategoryId, 'other'>, [string, number][]][]) {
    let s = 0;
    for (const [needle, weight] of rules) {
      if (text.includes(needle)) s += weight;
    }
    if (s > 0) scores[cat] = s;
  }

  // Structural signals.
  const times = (text.match(/\b\d{1,2}:\d{2}\b/g) ?? []).length;
  if (times >= 4) scores.conversations = (scores.conversations ?? 0) + Math.min(4, times / 2);
  if (/\b(?:\d{4}[ -]?){3}\d{4}\b/.test(text) || /\*{2,4}\s?\d{4}/.test(text)) scores.finance = (scores.finance ?? 0) + 3;
  if (/\d[\d\s]*(сум|so'm|som|uzs|usd|\$|€|₽)/.test(text)) {
    scores.finance = (scores.finance ?? 0) + 1;
    scores.shopping = (scores.shopping ?? 0) + 1;
  }
  if (/\b[A-Z]{2}\d{7}\b/i.test(rawText) || /\b[a-z]{2}\s?\d{7}\b/.test(text)) scores.documents = (scores.documents ?? 0) + 2;
  if ((text.match(/^\s*[-•*☐☑✓]\s+/gm) ?? []).length >= 3) scores.ideas = (scores.ideas ?? 0) + 3;

  let best: CategoryId = 'other';
  let bestScore = 0;
  let second = 0;
  for (const [cat, s] of Object.entries(scores) as [CategoryId, number][]) {
    if (s > bestScore) { second = bestScore; bestScore = s; best = cat; }
    else if (s > second) second = s;
  }
  if (bestScore < MIN_SCORE) return { category: 'other', confidence: 0, scores };
  return { category: best, confidence: Math.round(((bestScore - second) / bestScore) * 100) / 100, scores };
}
