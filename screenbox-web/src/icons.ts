const P: Record<string, string> = {
  home: '<path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 10v10h4.5v-6h4v6h4.5V10"/>',
  photos: '<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="1.7"/><path d="m21 16-5.2-5.2L7 20"/>',
  folder: '<path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H10l2 2.2h6.5A2.5 2.5 0 0 1 21 9.7v7.8a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m20.5 20.5-4.9-4.9"/>',
  settings: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  heart: '<path d="M12 20.5s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.5 2.7c0 5.600-7.500 10.200-7.500 10.200z"/>',
  trash: '<path d="M4 7h16M9.500 7V4.500h5V7M6.500 7l.9 13h9.200l.9-13"/>',
  tag: '<path d="M3.500 12.300V4.500h7.800l9.200 9.200-7.800 7.800z"/><circle cx="8" cy="9" r="1.200"/>',
  text: '<path d="M4 8V5.500A1.500 1.500 0 0 1 5.500 4H8M16 4h2.500A1.500 1.500 0 0 1 20 5.500V8M20 16v2.500a1.500 1.500 0 0 1-1.500 1.500H16M8 20H5.500A1.500 1.500 0 0 1 4 18.500V16M8 9.500h8M8 12.500h8M8 15.500h5"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="m5 12.500 4.500 4.500L19 7.500"/>',
  back: '<path d="m15 5-7 7 7 7"/>',
  dup: '<rect x="8" y="8" width="12" height="12" rx="2.500"/><path d="M16 8V6.500A2.500 2.500 0 0 0 13.500 4h-7A2.500 2.500 0 0 0 4 6.500v7A2.500 2.500 0 0 0 6.500 16H8"/>',
  more: '<circle cx="5" cy="12" r="1.200"/><circle cx="12" cy="12" r="1.200"/><circle cx="19" cy="12" r="1.200"/>',
  bag: '<path d="M5 8h14l-1 12H6z"/><path d="M9 8V6.500a3 3 0 0 1 6 0V8"/>',
  doc: '<path d="M6.500 3.500h7.500l4.500 4.500v12.500h-12z"/><path d="M13.500 3.500V8.500h5M9 13h6M9 16.500h6"/>',
  chat: '<path d="M4 5.500h16v10H10l-4.500 4v-4H4z"/>',
  card: '<rect x="3" y="5.500" width="18" height="13" rx="2.500"/><path d="M3 10h18M7 15h3"/>',
  cap: '<path d="m2.500 9.500 9.500-4.500 9.500 4.500-9.500 4.500z"/><path d="M6.500 11.700V16c0 1.200 2.500 2.500 5.500 2.500s5.500-1.300 5.500-2.500v-4.300"/>',
  plane: '<path d="m3 13 18-8-6 15-3-6.500z"/>',
  bulb: '<path d="M9 17.500h6M10 20.500h4M12 3.500a6 6 0 0 0-3.500 10.900c.6.500 1 1.200 1 2h5c0-.8.400-1.500 1-2A6 6 0 0 0 12 3.500z"/>',
  grid: '<rect x="4" y="4" width="6.500" height="6.500" rx="1.500"/><rect x="13.500" y="4" width="6.500" height="6.500" rx="1.500"/><rect x="4" y="13.500" width="6.500" height="6.500" rx="1.500"/><rect x="13.500" y="13.500" width="6.500" height="6.500" rx="1.500"/>',
  copy: '<rect x="8.500" y="8.500" width="11" height="11" rx="2.500"/><path d="M15.500 8.500V6.500A2 2 0 0 0 13.500 4.500h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2"/>',
};

const CAT_ICON: Record<string, string> = {
  shopping: 'bag', documents: 'doc', conversations: 'chat', finance: 'card',
  education: 'cap', travel: 'plane', ideas: 'bulb', other: 'grid',
};

export function icon(name: string, size = 22, fill = false): string {
  const body = P[name] ?? '';
  return `<svg class="ic" width="${size}" height="${size}" viewBox="0 0 24 24" fill="${fill ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}
export const catIcon = (cat: string | null, size = 18) => icon(CAT_ICON[cat ?? 'other'] ?? 'grid', size);
