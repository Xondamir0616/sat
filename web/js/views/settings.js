import { el, box, btn, label, select, title, download } from '../core/ui.js';
import { validatePack, initial } from '../core/model.js';
import { validateBackup } from '../core/backup.js';
import { THEMES } from '../core/themes.js';
export function view({ state, all, taxonomy, save, toast }) {
  const cfg = state.settings,
    root = box('stack', title('Settings', 'Preferences and data for this browser profile.'));
  const theme = select(['system', ...THEMES.map((t) => t.id)], window.__satTheme.get(), (v) =>
    window.__satTheme.set(v),
  );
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
      label('Color palette', theme),
      label(
        'Explanation language',
        select(['en', 'ru'], cfg.language, (v) => save((d) => (d.settings.language = v))),
      ),
      label('Test target', target),
      label('Reduced motion', reduced),
      label('Feedback sounds', sound),
    ),
  );
  const base = all.slice(0, all.length - state.imported.length);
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
          if (f.size > (backup ? 20 : 2) * 1024 * 1024) throw Error('File exceeds the size limit.');
          const value = JSON.parse(await f.text());
          if (backup) validateBackup(value, taxonomy, base);
          else validatePack(value, taxonomy, all);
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
            validateBackup(candidate, taxonomy, base);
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
      btn('Export progress', () =>
        download('sat-backup.json', { app: 'sat-training-lab', version: 1, state }),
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
