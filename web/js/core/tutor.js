import { el, btn, box } from './ui.js';
export function tutor(q, language, signal) {
  const output = el('p', { 'aria-live': 'polite', class: 'reading' });
  const ask = btn('Ask local AI', async () => {
    ask.disabled = true;
    output.textContent = 'Preparing an explanation…';
    try {
      const response = await fetch('/api/ai/tutor', {
        method: 'POST',
        signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: [q.passage, q.stem].filter(Boolean).join('\n'),
          options: (q.options || []).map((o) => o.id + '. ' + o.text).join('\n'),
          key: q.correctOptionId || q.acceptedResponses.join(', '),
          rationale: q.explanation[language] || q.explanation.en || '',
          language,
        }),
      });
      if (response.status === 429) throw Error('Please wait a minute before trying again.');
      const value = await response.json();
      if (!response.ok) throw Error(value.error || 'Local AI is unavailable.');
      output.textContent = value.explanation;
    } catch (e) {
      if (!signal.aborted) output.textContent = e.message;
    } finally {
      ask.disabled = false;
    }
  });
  return el(
    'details',
    {},
    el('summary', {}, 'AI explanation'),
    box(
      'stack',
      el('small', {}, 'Uses Ollama on this computer. Check the reasoning against the answer key.'),
      ask,
      output,
    ),
  );
}
