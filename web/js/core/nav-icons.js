// Navigation glyphs adapted from the supplied IELTS reference.
const shapes = {
  bookmark: [['path', { d: 'M6 4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17l-6-4-6 4Z' }]],
  panel: [
    ['rect', { x: 3, y: 4, width: 18, height: 16, rx: 3 }],
    ['path', { d: 'M9 4v16' }],
  ],
  search: [
    ['circle', { cx: 10.5, cy: 10.5, r: 7 }],
    ['path', { d: 'M16 16l5 5' }],
  ],
  moon: [['path', { d: 'M21 13.5A9 9 0 0 1 10.5 3 9 9 0 1 0 21 13.5Z' }]],
  sun: [
    ['circle', { cx: 12, cy: 12, r: 4 }],
    ['path', { d: 'M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2' }],
  ],
  imports: [['path', { d: 'M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4M12 16V3m-5 5 5-5 5 5' }]],
  flag: [['path', { d: 'M5 21V4c5-5 9 4 15 0v10c-6 4-10-5-15 0' }]],
  arrow: [['path', { d: 'M4 12h16m-6-6 6 6-6 6' }]],
  chevron: [['path', { d: 'm9 6 6 6-6 6' }]],
  book: [['path', { d: 'M12 6C9 4 5 4 2 5v14c3-1 7-1 10 1 3-2 7-2 10-1V5c-3-1-7-1-10 1v14' }]],
  math: [['path', { d: 'M3 17 17 3v14H3ZM6 21h15V6M12 13h1v-1' }]],
  solved: [['path', { d: 'M21 11v1a9 9 0 1 1-5-8M8 11l4 4L22 4' }]],
  spark: [
    [
      'path',
      {
        d: 'M10 3c1.1 6.8 2.2 7.9 9 9-6.8 1.1-7.9 2.2-9 9-1.1-6.8-2.2-7.9-9-9 6.8-1.1 7.9-2.2 9-9ZM19 2v5m-2.5-2.5h5',
      },
    ],
  ],

  dashboard: [
    [
      'rect',
      {
        x: '3',
        y: '3',
        width: '7.5',
        height: '9',
        rx: '2',
      },
    ],
    [
      'rect',
      {
        x: '13.5',
        y: '3',
        width: '7.5',
        height: '5',
        rx: '2',
      },
    ],
    [
      'rect',
      {
        x: '13.5',
        y: '11',
        width: '7.5',
        height: '10',
        rx: '2',
      },
    ],
    [
      'rect',
      {
        x: '3',
        y: '15',
        width: '7.5',
        height: '6',
        rx: '2',
      },
    ],
  ],
  trainer: [
    [
      'path',
      {
        d: 'M4 5.5A2.5 2.5 0 016.5 3H20v15H6.5A2.5 2.5 0 004 20.5z',
      },
    ],
    [
      'path',
      {
        d: 'M4 20.5A2.5 2.5 0 006.5 23H20v-5',
      },
    ],
  ],
  bank: [
    [
      'rect',
      {
        x: '4',
        y: '3.5',
        width: '16',
        height: '4.5',
        rx: '1.5',
      },
    ],
    [
      'rect',
      {
        x: '4',
        y: '10',
        width: '16',
        height: '4.5',
        rx: '1.5',
      },
    ],
    [
      'rect',
      {
        x: '4',
        y: '16.5',
        width: '10',
        height: '4',
        rx: '1.5',
      },
    ],
  ],
  diagnostic: [
    [
      'circle',
      {
        cx: '12',
        cy: '12',
        r: '8.5',
      },
    ],
    [
      'circle',
      {
        cx: '12',
        cy: '12',
        r: '4.5',
      },
    ],
    [
      'circle',
      {
        cx: '12',
        cy: '12',
        r: '.8',
      },
    ],
  ],
  session: [
    [
      'path',
      {
        d: 'M15.5 4.5l4 4L9 19l-5 1 1-5z',
      },
    ],
    [
      'path',
      {
        d: 'M13.5 6.5l4 4',
      },
    ],
  ],
  errors: [
    [
      'path',
      {
        d: 'M3.5 12a8.5 8.5 0 102.5-6',
      },
    ],
    [
      'path',
      {
        d: 'M3 4v4.5h4.5',
      },
    ],
    [
      'path',
      {
        d: 'M12 8v4.5l3 1.8',
      },
    ],
  ],
  analytics: [
    [
      'path',
      {
        d: 'M4 20V4',
      },
    ],
    [
      'path',
      {
        d: 'M4 20h16',
      },
    ],
    [
      'path',
      {
        d: 'M7.5 15l3.5-4 3 2.5 5-6',
      },
    ],
  ],
  planner: [
    [
      'rect',
      {
        x: '3.5',
        y: '5',
        width: '17',
        height: '15.5',
        rx: '2.5',
      },
    ],
    [
      'path',
      {
        d: 'M3.5 10h17M8 3v4M16 3v4',
      },
    ],
  ],
  exam: [
    [
      'circle',
      {
        cx: '12',
        cy: '12',
        r: '8.5',
      },
    ],
    [
      'path',
      {
        d: 'M12 7.5V12l3 2',
      },
    ],
  ],
  settings: [
    [
      'circle',
      {
        cx: '12',
        cy: '12',
        r: '3',
      },
    ],
    [
      'path',
      {
        d: 'M19.4 15a1.6 1.6 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.6 1.6 0 00-1.8-.3 1.6 1.6 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.6 1.6 0 00-1-1.5 1.6 1.6 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.6 1.6 0 00.3-1.8 1.6 1.6 0 00-1.5-1H3a2 2 0 110-4h.1a1.6 1.6 0 001.5-1 1.6 1.6 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.6 1.6 0 001.8.3H9a1.6 1.6 0 001-1.5V3a2 2 0 114 0v.1a1.6 1.6 0 001 1.5 1.6 1.6 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.6 1.6 0 00-.3 1.8V9a1.6 1.6 0 001.5 1H21a2 2 0 110 4h-.1a1.6 1.6 0 00-1.5 1z',
      },
    ],
  ],
};

export function navIcon(id) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  for (const [tag, attrs] of shapes[id]) {
    const shape = document.createElementNS(ns, tag);
    for (const [name, value] of Object.entries(attrs)) shape.setAttribute(name, value);
    svg.append(shape);
  }
  return svg;
}
