// Color theme registry. The palettes live in css/themes.css; js/theme-boot.js applies them before paint.
// `base` is the data-theme value ("dark" | "light") the rest of the CSS and JS rely on.
// `swatch` drives the previews in Settings: [background, surface, accent, text]. The self-tests check it
// against the computed CSS, so update both places together.

export const THEMES = [
  {
    id: 'dark',
    label: 'Nightfall',
    base: 'dark',
    desc: 'Deep blue workspace with a cool accent',
    swatch: ['#101827', '#192539', '#85b8ff', '#f1f5fd'],
  },
  {
    id: 'light',
    label: 'Paper',
    base: 'light',
    desc: 'Daylight exam room',
    swatch: ['#f6f8fc', '#ffffff', '#285ce1', '#142341'],
  },
  {
    id: 'midnight',
    label: 'Midnight',
    base: 'dark',
    desc: 'Deep navy with a sky-blue accent',
    swatch: ['#0a1020', '#121a30', '#5ec8ff', '#e6ecf8'],
  },
  {
    id: 'forest',
    label: 'Forest',
    base: 'dark',
    desc: 'Calm green for long sessions',
    swatch: ['#0b120e', '#131d17', '#a3d977', '#e7efe9'],
  },
  {
    id: 'amethyst',
    label: 'Amethyst',
    base: 'dark',
    desc: 'Soft violet night mode',
    swatch: ['#110d18', '#1b1526', '#c49dff', '#eee9f6'],
  },
  {
    id: 'ember',
    label: 'Ember',
    base: 'dark',
    desc: 'Warm low-blue light for evenings',
    swatch: ['#120e0b', '#1e1712', '#ffa15e', '#f3ebe3'],
  },
  {
    id: 'contrast',
    label: 'High contrast',
    base: 'dark',
    desc: 'Pure black, maximum legibility',
    swatch: ['#000000', '#0d0d0d', '#ffd60a', '#ffffff'],
  },
  {
    id: 'sepia',
    label: 'Sepia',
    base: 'light',
    desc: 'Warm paper, easy on the eyes',
    swatch: ['#f3ead8', '#fbf6ea', '#9a4f1c', '#2f2416'],
  },
  {
    id: 'arctic',
    label: 'Arctic',
    base: 'light',
    desc: 'Cool, crisp and bright',
    swatch: ['#edf2f7', '#ffffff', '#0b7d8f', '#14212e'],
  },
  {
    id: 'rose',
    label: 'Rose',
    base: 'light',
    desc: 'Light with a raspberry accent',
    swatch: ['#f8edf0', '#fffafb', '#c2185b', '#2a1a1f'],
  },
];

export const THEME_IDS = THEMES.map((t) => t.id);

export function themeById(id) {
  return THEMES.find((t) => t.id === id) || null;
}

/** Theme id actually shown for a saved preference ("system" follows the OS; unknown ids fall back to dark). */
export function resolveTheme(pref, prefersLight = false) {
  const id = pref === 'system' ? (prefersLight ? 'light' : 'dark') : pref;
  return themeById(id) ? id : 'dark';
}

/** Set data-theme / data-palette on an element without saving anything (used by previews and self-tests). */
export function applyThemeAttributes(id, root = document.documentElement) {
  const t = themeById(id) || themeById('dark');
  root.setAttribute('data-theme', t.base);
  if (t.id === t.base) root.removeAttribute('data-palette');
  else root.setAttribute('data-palette', t.id);
  return t;
}

/** Theme the top-bar button switches to: the other default base theme. */
export function toggledTheme(currentBase) {
  return currentBase === 'dark' ? 'light' : 'dark';
}
