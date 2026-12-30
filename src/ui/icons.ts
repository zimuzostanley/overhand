const PATHS = {
  send: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  bin: '<path d="M5 7h14M9.500 7V4.500h5V7M7 7l.8 12.500h8.400L17 7M10.500 10.500v5.500M13.500 10.500v5.500"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="1.5" fill="currentColor" stroke="none"/>',
  bookmark: '<path d="M6 20V4h12v16l-6-4z"/>',
  marked: '<path d="M6 20V4h12v16l-6-4z" fill="currentColor"/>',
  today: '<path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.700 16.300l-2.100 2.100"/><circle cx="12" cy="12" r="3.500"/>',
  hands: '<rect x="4" y="6" width="10" height="14" rx="1.500"/><path d="M9 6l.500-2.500 10 2-2.500 13.500-2.500-.500"/>',
  learn: '<path d="M12 6.500C10 5 7 4.500 4 5v13c3-.500 6 0 8 1.500 2-1.500 5-2 8-1.500V5c-3-.500-6 0-8 1.500zM12 6.500v13"/>',
  settings: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  check: '<path d="M5 12.500l4.500 4.500L19 7.500"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  forward: '<path d="M9 5l7 7-7 7"/>',
  hint: '<path d="M9.500 18h5M10.500 21h3M12 3a6 6 0 0 0-3.500 10.900c.600.500 1 1.200 1 2.100h5c0-.900.400-1.600 1-2.100A6 6 0 0 0 12 3z"/>',
  info: '<circle cx="12" cy="12" r="9"/><path class="mark" fill="none" d="M12 11v5.500M12 7.500v.100"/>',
  ask: '<circle cx="12" cy="12" r="9"/><path class="mark" fill="none" d="M9.500 9.700a2.600 2.600 0 1 1 3.700 2.300c-.800.400-1.200.900-1.200 1.800M12 16.700v.100"/>',
  past: '<path d="M4 12a8 8 0 1 0 2.500-5.800M4 4v4.500h4.500M12 7.500V12l3 2"/>',
  show: '<path d="M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12z"/><circle cx="12" cy="12" r="3"/>',
  order: '<path d="M4 6h16M4 12h11M4 18h6"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  retry: '<path d="M4.500 12a7.500 7.500 0 1 0 2.600-5.700M4.500 4.500v4.300h4.300"/>',
} as const;
export type IconName = keyof typeof PATHS;

export function icon(name: IconName): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = PATHS[name];
  return svg;
}
