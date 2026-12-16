export const readingDomains = [
  'Information and Ideas', 'Craft and Structure', 'Expression of Ideas', 'Standard English Conventions',
];

export function readingDiagnostic(questions, seen) {
  const buckets = new Map(readingDomains.map((d) => [d, []]));
  const ids = new Set();
  for (const q of questions) {
    if (q.section !== 'Reading and Writing' || !buckets.has(q.domain) || ids.has(q.id)) continue;
    ids.add(q.id);
    buckets.get(q.domain).push(q);
  }
  const groups = [...buckets.values()].map((qs) => {
    const unseen = qs.filter((q) => !seen.has(q.id)), reviewed = qs.filter((q) => seen.has(q.id));
    const first = unseen[0] ?? reviewed[0];
    const rest = first ? [...unseen, ...reviewed].filter((q) => q.id !== first.id) : [];
    const second = rest.find((q) => q.skill !== first.skill && !seen.has(q.id)) ?? rest[0];
    return [first, second];
  });
  const selected = [0, 1].flatMap((i) => groups.map((group) => group[i]).filter(Boolean));
  return { selected, reused: selected.filter((q) => seen.has(q.id)).length };
}
