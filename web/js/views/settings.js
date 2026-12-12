import { THEMES } from '../core/themes.js';
import { el, box, btn, label, select, title } from '../core/ui.js';
import { validatePack, initial } from '../core/model.js';
function profileWorker(input) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('../core/profile-worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = (e) => {
      worker.terminate();
      if (e.data.error) reject(Error(e.data.error));
      else resolve(e.data.value);
    };
    worker.onerror = (e) => {
      worker.terminate();
      reject(Error(e.message));
    };
    worker.postMessage(input);
  });
}
export function view({ state, all, builtin, taxonomy, save, toast }) {
  const cfg = state.settings,
    root = box('stack', title('Settings', 'Preferences and data for this browser profile.'));
  const themes = box('themeOptions');
  const palette = select(['system', ...THEMES.map((t) => t.id)], window.__satTheme.get(), (v) => {
    window.__satTheme.set(v);
    for (const button of themes.children)
      button.setAttribute('aria-pressed', String(button.value === v));
  });
  palette.options[0].textContent = 'Use system setting';
  for (const [index, t] of THEMES.entries()) {
    palette.options[index + 1].textContent = t.label;
    const preview = box('swatch');
    for (const color of t.swatch) {
      const chip = el('span');
      chip.style.backgroundColor = color;
      preview.append(chip);
    }
    themes.append(
      el(
        'button',
        {
          value: t.id,
          title: t.desc,
          'aria-pressed': String(palette.value === t.id),
          onclick: () => {
            palette.value = t.id;
            palette.onchange();
          },
        },
        preview,
        t.label,
      ),
    );
  }
  const target = el('input', {
    type: 'date',
    required: true,
    value: cfg.target,
    onchange: (e) => {
      if (e.target.value) save((d) => (d.settings.target = e.target.value));
    },
  });
  const reduced = el('input', {
    type: 'checkbox',
    checked: document.documentElement.dataset.motion === 'reduced',
    onchange: (e) => {
      const v = e.target.checked ? 'reduced' : 'auto';
      document.documentElement.dataset.motion = v;
      try {
        localStorage.setItem('sat-motion', v);
      } catch {}
    },
  });
  const sound = el('input', {
    type: 'checkbox',
    checked: cfg.sound,
    onchange: (e) => save((d) => (d.settings.sound = e.target.checked)),
  });
  root.append(
    box(
      'card settingsGrid',
      el('h2', {}, 'Preferences'),
      label('Color palette', palette),
      label(
        'Explanation language',
        select(['en', 'ru'], cfg.language, (v) => save((d) => (d.settings.language = v))),
      ),
      label('Test target', target),
      label('Reduced motion', reduced),
      label('Feedback sounds', sound),
      themes,
    ),
  );
  const base = builtin;
  function importer(backup) {
    const status = el('p', { 'aria-live': 'polite' }),
      accept = btn('Confirm import', apply, true);
    let candidate = null;
    accept.hidden = true;
    const file = el('input', {
      type: 'file',
      accept: '.json,application/json',
      onchange: async () => {
        candidate = null;
        accept.hidden = true;
        try {
          const f = file.files[0];
          if (!f) return;
          if (f.size > (backup ? 256 : 2) * 1024 * 1024) throw Error('File exceeds the size limit.');
          const value = backup
            ? await profileWorker({ file: f, taxonomy, base })
            : JSON.parse(await f.text());
          if (!backup) validatePack(value, taxonomy, all);
          candidate = value;
          status.textContent = backup
            ? 'Replace this profile with ' +
              value.state.attempts.length +
              ' attempts and ' +
              value.state.imported.length +
              ' imported question versions?'
            : 'Add ' + value.questions.length + ' question versions?';
          accept.hidden = false;
        } catch (e) {
          status.textContent = e.message;
        }
      },
    });
    async function apply() {
      if (!candidate) return;
      try {
        await save((d) => {
          if (backup) {
            Object.assign(d, initial(), candidate.state);
          } else {
            validatePack(candidate, taxonomy, [...base, ...d.imported]);
            d.imported.push(...candidate.questions);
          }
        });
        toast('Import complete.');
      } catch (e) {
        status.textContent = e.message;
      }
    }
    return box(
      'stack',
      label(backup ? 'Restore profile backup' : 'Import question pack', file),
      status,
      accept,
    );
  }
  root.append(
    box(
      'card stack',
      el('h2', {}, 'Local progress'),
      el(
        'p',
        {},
        'Progress belongs to this browser profile, address and port. Use a private backup to transfer it.',
      ),
      btn('Export progress', async () => {
        const url = URL.createObjectURL(await profileWorker({ state }));
        el('a', { href: url, download: 'sat-backup.json' }).click();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
      }),
      el(
        'details',
        { class: 'importPanel' },
        el('summary', {}, 'Back up imported collections'),
        el(
          'p',
          {},
          'A private library backup includes your PDFs, drafts, images and question versions. Only transfer materials you have permission to copy. Close the server, then run the command from the project folder. Save the progress backup separately.',
        ),
        el(
          'pre',
          {},
          'python3 server/library_backup.py export ' +
            localStorage.getItem('sat-library-id') +
            ' ../sat-library-backup',
        ),
        el(
          'p',
          {},
          'To restore into this browser’s empty library, replace export with restore. On Windows use py -3.',
        ),
      ),
      el(
        'details',
        { class: 'importPanel' },
        el('summary', {}, 'Restore or erase progress'),
        importer(true),
        btn('Erase local progress', () => {
          if (
            confirm(
              'Erase all attempts, notes, imported questions and settings in this browser profile?',
            )
          )
            save((d) => Object.assign(d, initial()));
        }),
      ),
    ),
  );
  root.append(
    el(
      'details',
      { class: 'card importPanel' },
      el('summary', {}, 'Add more questions'),
      el(
        'p',
        {},
        'Your practice bank is ready to use. If someone shares a question set, choose its JSON file here to preview and add it.',
      ),
      importer(false),
    ),
  );
  return root;
}
