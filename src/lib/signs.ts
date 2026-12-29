/** Small drawings for what the editor builds by hand, in the same style as the icons of the rest (Lucide, ISC License). */
const PATHS = {
  arrow: 'm9 18 6-6-6-6',
  plus: 'M5 12h14M12 5v14',
  copy: 'M10 8h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H10a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2zM4 16a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2',
  check: 'M20 6 9 17l-5-5',
  trash: 'M10 11v6M14 11v6M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2',
  row: 'M3 5h18v6H3zM8 18h8',
  column: 'M5 3h6v18H5zM18 8v8',
  align: 'M21 6H3M17 12H7M19 18H5',
};
export type Sign = keyof typeof PATHS;

export function sign(name: Sign, size = 15): SVGSVGElement {
  const space = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(space, 'svg');
  for (const [key, value] of Object.entries({ viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) svg.setAttribute(key, String(value));
  const path = document.createElementNS(space, 'path');
  path.setAttribute('d', PATHS[name]);
  svg.append(path);
  return svg;
}

export function button(name: Sign, label: string, run: (event: MouseEvent) => void): HTMLButtonElement {
  const made = document.createElement('button');
  made.type = 'button';
  made.title = label;
  made.setAttribute('aria-label', label);
  made.append(sign(name));
  // The cursor stays where it is.
  made.onmousedown = (event) => event.preventDefault();
  made.onclick = run;
  return made;
}
