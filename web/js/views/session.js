import { hintsFor } from '../core/coaching.js';
import { workedSolution, reviewStep } from './practice-feedback.js';
import { images } from '../core/library.js';
import { el, box, btn, label, select, title } from '../core/ui.js';
import { tutor } from '../core/tutor.js';
import { mathTools } from '../core/math-tools.js';
import { key, record } from '../core/model.js';
import { configureSound, sound } from '../core/sound.js';
export function view({ state, lessons, save, go, start, render, signal }) {
  const s = state.session;
  if (!s)
    return box(
      'card',
      title('Practice session', 'Choose questions to begin your first set.'),
      btn('Open question bank', () => go('bank'), true),
    );
  const root = box('stack'),
    i = s.index,
    q = s.questions[i],
    lang = state.settings.language;
  const edit = (fn, refresh = true) =>
    save((d) => {
      const live = d.session;
      if (live?.id !== s.id || live.index !== i || live.done || live.submitted[i])
        throw Error('This question has changed. Reload the session.');
      if (live.deadline && Date.now() >= live.deadline) {
        live.questions.forEach((_, n) => record(d, live, n, live.deadline));
        live.done = true;
        return;
      }
      fn(live, d);
    }, refresh);
  const relevant = state.attempts.filter((a) => a.sessionId === s.id);
  if (s.done) {
    root.append(
      title(
        'Session results',
        relevant.filter((a) => a.isCorrect).length +
          ' correct across ' +
          s.questions.length +
          ' questions. This set measures only the skills you practiced.',
      ),
      box(
        'bar',
        btn('Open Error Lab', () => go('errors'), true),
        btn('Choose another set', () => {
          const params = new URLSearchParams();
          if (s.practiceSource) params.set('source', s.practiceSource);
          if (s.mode === 'smart' || s.mode === 'timed') params.set('mode', s.mode);
          go(params.size ? 'bank?' + params : 'bank');
        }),
      ),
    );
    if (s.mode === 'diagnostic') {
      const domains = new Map();
      for (const a of relevant) {
        const { domain } = a.question;
        const counts = domains.get(domain) || { correct: 0, total: 0 };
        counts.total++;
        if (a.isCorrect) counts.correct++;
        domains.set(domain, counts);
      }
      const breakdown = box('card stack', el('h2', {}, 'Results by domain'));
      for (const [domain, counts] of domains) {
        const params = new URLSearchParams({ mode: 'smart', domain });
        if (s.practiceSource) params.set('source', s.practiceSource);
        breakdown.append(
          box(
            'spread',
            el('span', {}, domain + ' · ' + counts.correct + ' / ' + counts.total),
            el('a', { href: '#/bank?' + params }, 'Practice ' + domain),
          ),
        );
      }
      root.append(breakdown);
    }
    const retry = relevant.find((a) => !a.isCorrect) || relevant.find((a) => a.hintsUsed);
    if (retry) {
      const { skill, difficulty } = retry.question;
      const params = new URLSearchParams({ mode: 'smart', skill, difficulty });
      if (s.practiceSource) params.set('source', s.practiceSource);
      root.append(el('a', { href: '#/bank?' + params }, 'Practice ' + skill + ' · ' + difficulty));
    }
    for (const a of relevant)
      root.append(
        box(
          'card',
          el('small', {}, a.question.domain),
          el('h3', {}, a.question.stem),
          ...images(a.question),
          el(
            'p',
            {},
            (a.response ? (a.isCorrect ? 'Correct' : 'Incorrect') : 'Skipped') +
              ' · Your answer: ' +
              (a.response || '—'),
          ),
          el(
            'p',
            {},
            'Answer: ' + (a.question.correctOptionId || a.question.acceptedResponses.join(', ')),
          ),
          reviewStep(a.question, a, state, save, lessons),
          workedSolution(a.question, lang),
          tutor(a.question, lang, signal),
        ),
      );
    return root;
  }
  const feedback = !!s.submitted[i],
    immediate = ['practice', 'review', 'smart'].includes(s.mode);
  let activeSince = document.visibilityState === 'visible' ? performance.now() : null;
  function elapsed() {
    if (activeSince === null) return 0;
    const now = performance.now(),
      ms = Math.min(5500, Math.round(now - activeSince));
    activeSince = now;
    return ms;
  }
  function flush() {
    const ms = elapsed();
    if (ms && !feedback)
      save((d) => {
        if (d.session?.id === s.id && !d.session.done && !d.session.submitted[i])
          d.session.elapsed[i] = (d.session.elapsed[i] || 0) + ms;
      }, false);
  }
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden) {
        flush();
        activeSince = null;
      } else activeSince = performance.now();
    },
    { signal },
  );
  signal.addEventListener('abort', flush, { once: true });
  const ticker = setInterval(flush, 5000);
  signal.addEventListener('abort', () => clearInterval(ticker), { once: true });
  const timer = el('strong');
  if (s.deadline) {
    const tick = () => {
      const sec = Math.max(0, Math.ceil((s.deadline - Date.now()) / 1000));
      timer.textContent = Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');
      if (!sec) render();
    };
    tick();
    const t = setInterval(tick, 500);
    signal.addEventListener('abort', () => clearInterval(t));
  }
  const focus = btn(document.body.hasAttribute('data-focus') ? 'Exit focus mode' : 'Focus mode', () => {
    focus.textContent = document.body.toggleAttribute('data-focus') ? 'Exit focus mode' : 'Focus mode';
  });
  root.append(
    box(
      'spread practiceHead',
      title('Practice session', s.mode + ' · Question ' + (i + 1) + ' of ' + s.questions.length),
      box('bar', timer, focus),
    ),
  );
  root.append(
    el('progress', {
      class: 'setProgress',
      max: s.questions.length,
      value: i + 1,
      'aria-label': 'Question number',
    }),
  );
  const originalReading =
    q.section === 'Reading and Writing' && q.collection && q.sourcePages?.length && q.assets?.length;
  const details = box(
    'card questionContext',
    el('span', { class: 'eyebrow' }, q.section),
    el('h2', {}, q.skill),
    el('p', {}, q.domain + ' · ' + q.difficulty + ' · ' + q.provenance.reviewStatus),
    originalReading ? images(q) : null,
    originalReading && q.passage
      ? el(
          'details',
          {},
          el('summary', {}, 'Read passage as text'),
          el('p', { class: 'reading' }, q.passage),
        )
      : q.passage
        ? el('p', { class: 'reading' }, q.passage)
        : null,
  );
  const panel = box(
    'card stack answerPanel',
    el(
      'h3',
      {},
      originalReading && q.stem === 'Use the original question shown below.'
        ? 'Choose the best answer.'
        : q.stem,
    ),
    ...(originalReading ? [] : images(q)),
  );
  if (originalReading) {
    const dialog = el('dialog', { class: 'readingOriginal', 'aria-label': 'Original reading question' });
    const close = btn('Close', () => dialog.close());
    const enlarge = btn('Enlarge original question', () => {
      dialog.replaceChildren(close, ...images(q));
      dialog.showModal();
    });
    details.append(enlarge, dialog);
  }
  let response = s.answers[i] || '';
  const setResponse = async (v) => {
    const draft = JSON.stringify({ sessionId: s.id, index: i, value: v, at: Date.now() });
    try {
      sessionStorage.setItem('sat-pending-answer', draft);
    } catch {}
    response = v;
    await edit((l) => {
      l.answers[i] = v;
    }, false);
    try {
      if (sessionStorage.getItem('sat-pending-answer') === draft)
        sessionStorage.removeItem('sat-pending-answer');
    } catch {}
  };
  if (q.type === 'mcq')
    for (const o of q.options) {
      const input = el('input', {
        type: 'radio',
        name: 'answer',
        value: o.id,
        checked: response === o.id,
        disabled: feedback,
        onchange: () => setResponse(o.id),
      });
      const ruled = s.eliminated?.[i]?.includes(o.id);
      const choice = el(
        'label',
        { class: 'choice' + (ruled ? ' ruled' : '') },
        input,
        el('b', {}, o.id),
        o.text,
      );
      if (feedback) {
        if (o.id === q.correctOptionId) choice.classList.add('rightChoice');
        else if (o.id === response) choice.classList.add('wrongChoice');
      }
      const exclude = btn(ruled ? 'Restore' : 'Eliminate', () =>
        edit((l) => {
          l.eliminated ??= {};
          const existing = l.eliminated[i] || [];
          l.eliminated[i] = existing.includes(o.id)
            ? existing.filter((id) => id !== o.id)
            : [...existing, o.id];
        }),
      );
      exclude.setAttribute('aria-label', (ruled ? 'Restore' : 'Eliminate') + ' choice ' + o.id);
      panel.append(box('choiceRow', choice, feedback ? null : exclude));
    }
  else {
    const input = el('input', {
      type: 'text',
      maxlength: 24,
      value: response,
      disabled: feedback,
      autocomplete: 'off',
      oninput: (e) => setResponse(e.target.value),
    });
    panel.append(label('Numeric response (integer, decimal or fraction)', input));
  }
  if (!feedback) {
    const hints = hintsFor(q, lessons);
    if (immediate && hints.length) {
      let used = s.hints[i] || 0;
      const hint = el('p', { 'aria-live': 'polite', hidden: !used }, hints.slice(0, used).join(' '));
      const more = btn('Show hint', async () => {
        more.disabled = true;
        try {
          await edit((l) => {
            used = Math.min(hints.length, (l.hints[i] || 0) + 1);
            l.hints[i] = used;
          }, false);
          hint.textContent = hints.slice(0, used).join(' ');
          hint.hidden = false;
          more.hidden = used >= hints.length;
        } finally {
          more.disabled = false;
        }
      });
      more.hidden = used >= hints.length;
      panel.append(hint, more);
    }
    const confidence = select(['Unset', '1', '2', '3'], String(s.confidence[i] || 'Unset'), (v) =>
      edit((l) => {
        l.confidence[i] = Number(v) || null;
      }, false),
    );
    if (immediate) panel.append(label('Confidence (optional)', confidence));
    async function submit(skip = false) {
      if (immediate && !skip && !response.trim()) {
        panel.querySelector('input')?.focus();
        return;
      }
      await edit((l, d) => {
        l.answers[i] = skip ? '' : response;
        l.elapsed[i] = (l.elapsed[i] || 0) + elapsed();
        if (immediate) record(d, l, i, Date.now());
        else if (i + 1 < l.questions.length) l.index++;
        else {
          l.questions.forEach((_, n) => record(d, l, n, Date.now()));
          l.done = true;
        }
      });
      if (state.settings.sound) {
        configureSound({ enabled: true });
        sound.select();
      }
    }
    panel.append(
      box(
        'bar',
        btn(
          immediate ? 'Check answer' : i + 1 === s.questions.length ? 'Finish set' : 'Next question',
          () => submit(),
          true,
        ),
        immediate ? btn('Skip', () => submit(true)) : null,
      ),
    );
    if (!immediate)
      panel.append(
        label(
          'Jump to question',
          select(
            s.questions.map((_, j) => String(j + 1)),
            String(i + 1),
            (v) =>
              edit((l) => {
                l.index = Number(v) - 1;
              }),
          ),
        ),
      );
    document.addEventListener(
      'keydown',
      (e) => {
        if (
          q.type === 'mcq' &&
          !document.querySelector('dialog[open]') &&
          !['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName) &&
          !e.ctrlKey &&
          !e.altKey &&
          !e.metaKey
        ) {
          const id = e.key.toUpperCase();
          if (/^[ABCD]$/.test(id)) panel.querySelector('input[value="' + id + '"]').click();
        }
      },
      { signal },
    );
  } else {
    const a = relevant.find((a) => a.id === s.id + '/' + i);
    panel.append(
      box(
        'card result',
        el('h3', {}, !a.response ? 'Skipped' : a.isCorrect ? 'Correct' : 'Review this answer'),
        el('strong', {}, 'Answer: ' + (q.correctOptionId || q.acceptedResponses.join(', '))),
        reviewStep(q, a, state, save, lessons),
        workedSolution(q, lang),
        tutor(q, lang, signal),
        q.distractorExplanations && Object.keys(q.distractorExplanations).length
          ? el(
              'details',
              {},
              el('summary', {}, 'Why the other choices miss'),
              Object.entries(q.distractorExplanations).map(([k, v]) => el('p', {}, k + ' · ' + v)),
            )
          : null,
      ),
    );
    panel.append(
      btn(
        i + 1 < s.questions.length ? 'Next question' : 'Finish set',
        () =>
          save((d) => {
            if (d.session?.id !== s.id || d.session.index !== i || d.session.done) return;
            if (i + 1 < s.questions.length) d.session.index++;
            else d.session.done = true;
          }),
        true,
      ),
    );
  }
  if (q.section === 'Math') panel.append(mathTools());
  const marked = state.marks.includes(key(q));
  panel.append(
    btn(marked ? 'Remove bookmark' : 'Bookmark question', () =>
      save((d) => {
        const k = key(q);
        d.marks = d.marks.includes(k) ? d.marks.filter((x) => x !== k) : [...d.marks, k];
      }),
    ),
  );
  if (!originalReading && !q.passage) {
    root.classList.add('singleQuestion');
    panel.prepend(details);
    root.append(panel);
  } else root.append(box(originalReading ? 'split readingSession' : 'split', details, panel));
  return root;
}
