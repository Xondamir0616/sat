// Runs before CSS paints: picks the theme and keeps one origin for saved data.
(function () {
  try {
    if (location.hostname === 'localhost') {
      location.replace(location.href.replace('//localhost', '//127.0.0.1'));
      return;
    }
  } catch (e) {
    /* ignore */
  }
  // theme id -> base theme; keep in sync with js/core/themes.js (the self-tests compare them)
  var THEMES = {
    dark: 'dark',
    light: 'light',
    midnight: 'dark',
    forest: 'dark',
    amethyst: 'dark',
    ember: 'dark',
    contrast: 'dark',
    sepia: 'light',
    arctic: 'light',
    rose: 'light',
  };
  var pref = 'dark';
  try {
    pref = localStorage.getItem('sat-theme') || 'light';
  } catch (e) {
    /* storage blocked */
  }
  var mq = window.matchMedia('(prefers-color-scheme: light)');
  var root = document.documentElement;
  function resolve() {
    var t = pref === 'system' ? (mq.matches ? 'light' : 'dark') : pref;
    return THEMES.hasOwnProperty(t) ? t : 'dark';
  }
  function apply() {
    var t = resolve();
    var base = THEMES[t];
    root.setAttribute('data-theme', base);
    if (t === base) root.removeAttribute('data-palette');
    else root.setAttribute('data-palette', t);
  }
  apply();
  if (mq.addEventListener)
    mq.addEventListener('change', function () {
      if (pref === 'system') apply();
    });
  window.__satTheme = {
    set: function (p) {
      pref = p;
      try {
        localStorage.setItem('sat-theme', p);
      } catch (e) {
        /* ignore */
      }
      apply();
    },
    get: function () {
      return pref;
    },
    resolved: resolve,
    list: function () {
      return Object.keys(THEMES);
    },
    base: function (id) {
      return THEMES.hasOwnProperty(id) ? THEMES[id] : null;
    },
  };
  try {
    if (localStorage.getItem('sat-motion') === 'reduced') root.setAttribute('data-motion', 'reduced');
  } catch (e) {
    /* ignore */
  }
})();
