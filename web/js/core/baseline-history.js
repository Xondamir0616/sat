const empty = () => ({ total: 0, correct: 0, skipped: 0, times: [] });
function add(row, a) {
  row.total++;
  if (!a.response) row.skipped++;
  else {
    if (a.isCorrect) row.correct++;
    if (a.durationMs > 0 && Number.isFinite(a.durationMs)) row.times.push(a.durationMs);
  }
}
function summarize({ times, ...row }) {
  times.sort((a, b) => a - b);
  const middle = Math.floor(times.length / 2);
  return { ...row, timed: times.length, medianMs: !times.length ? null :
    (times[middle] + times[Math.floor((times.length - 1) / 2)]) / 2 };
}
export function baselineHistory(attempts) {
  const grouped = new Map();
  for (const a of attempts) {
    const meta = a.mathBaseline;
    if (a.mode !== 'exam' || !meta || typeof meta.id !== 'string' || !Number.isFinite(meta.startedAt) ||
        ![0, 1].includes(meta.module) || a.sessionId !== meta.id + '-' + meta.module ||
        ![true, false, null].includes(meta.previouslyAttempted)) continue;
    if (!grouped.has(meta.id)) grouped.set(meta.id, { startedAt: meta.startedAt, modules: [[], []] });
    grouped.get(meta.id).modules[meta.module].push(a);
  }
  return [...grouped].flatMap(([id, { startedAt, modules }]) => {
    const rows = modules.flat();
    if (modules.some((m) => m.length !== 22) || new Set(rows.map((a) => a.questionId)).size !== 44 ||
        rows.some((a) => a.mathBaseline.startedAt !== startedAt)) return [];
    const all = empty(), fresh = empty(), repeated = empty(), unknown = empty();
    for (const a of rows) {
      add(all, a);
      const prior = a.mathBaseline.previouslyAttempted;
      add(prior === null ? unknown : prior ? repeated : fresh, a);
    }
    const elapsedMs = modules.reduce((sum, m) => sum + m[0].mathBaseline.moduleDurationMs, 0);
    return [{ id, startedAt, elapsedMs: Number.isFinite(elapsedMs) ? elapsedMs : null, all: summarize(all), fresh: summarize(fresh), repeated: summarize(repeated), unknown: summarize(unknown) }];
  }).sort((a, b) => b.startedAt - a.startedAt || b.id.localeCompare(a.id));
}
