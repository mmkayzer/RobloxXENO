import type { SFSymbol } from 'expo-symbols';

export type CategoryId =
  | 'shopping' | 'documents' | 'conversations' | 'finance'
  | 'education' | 'travel' | 'ideas' | 'other';

export type CategoryInfo = { id: CategoryId; title: string; symbol: SFSymbol };

export const CATEGORIES: CategoryInfo[] = [
  { id: 'shopping', title: 'Покупки', symbol: 'bag' },
  { id: 'documents', title: 'Документы', symbol: 'doc.text' },
  { id: 'conversations', title: 'Переписки', symbol: 'bubble.left.and.bubble.right' },
  { id: 'finance', title: 'Финансы', symbol: 'creditcard' },
  { id: 'education', title: 'Учёба', symbol: 'graduationcap' },
  { id: 'travel', title: 'Поездки', symbol: 'airplane' },
  { id: 'ideas', title: 'Идеи', symbol: 'lightbulb' },
  { id: 'other', title: 'Другое', symbol: 'square.grid.2x2' },
];

export const CATEGORY_IDS = CATEGORIES.map((c) => c.id);

export function categoryInfo(id: string | null | undefined): CategoryInfo {
  return CATEGORIES.find((c) => c.id === id) ?? CATEGORIES[CATEGORIES.length - 1];
}
