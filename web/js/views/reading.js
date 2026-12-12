import { images } from '../core/library.js';
import { btn, el } from '../core/ui.js';

// The original crop preserves the PDF's charts, emphasis and line breaks.
export function readingContent(q) {
  const original =
    q.section === 'Reading and Writing' && q.collection && q.sourcePages?.length && q.assets?.length;
  const text = q.passage ? el('p', { class: 'reading' }, q.passage) : null;
  if (!original) return { passage: text ? [text] : [], stem: q.stem, artwork: images(q) };
  const dialog = el('dialog', { class: 'readingOriginal', 'aria-label': 'Original reading question' });
  const close = btn('Close', () => dialog.close());
  const enlarge = btn('Enlarge original question', () => {
    dialog.replaceChildren(close, ...images(q));
    dialog.showModal();
  });
  return {
    passage: [
      ...images(q),
      text ? el('details', {}, el('summary', {}, 'Read passage as text'), text) : null,
      enlarge,
      dialog,
    ],
    stem: q.stem === 'Use the original question shown below.' ? 'Choose the best answer.' : q.stem,
    artwork: [],
  };
}
