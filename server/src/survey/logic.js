import { GROUPS, QUESTIONS, questionsFor } from './questions.js';

/**
 * Validate and normalise raw answers for a respondent group.
 * Unknown keys are dropped; invalid values are reported, not silently kept.
 * @returns {{ clean: Record<string, any>, errors: string[] }}
 */
export function validateAnswers(group, raw = {}) {
  const errors = [];
  const clean = {};

  if (!GROUPS.some((g) => g.id === group)) return { clean, errors: ['Unknown respondent group'] };

  for (const q of questionsFor(group)) {
    const v = raw[q.id];
    const empty =
      v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);

    if (empty) {
      if (q.required) errors.push(`Please answer: ${q.text}`);
      continue;
    }

    const ids = q.options?.map((o) => o.id) || [];
    switch (q.type) {
      case 'single':
        if (!ids.includes(v)) errors.push(`Invalid answer for: ${q.text}`);
        else clean[q.id] = v;
        break;
      case 'multi': {
        const arr = Array.isArray(v) ? [...new Set(v)] : [];
        if (!arr.length || arr.some((x) => !ids.includes(x))) errors.push(`Invalid answer for: ${q.text}`);
        else clean[q.id] = arr;
        break;
      }
      case 'number': {
        const n = Number(v);
        if (!Number.isFinite(n) || n < (q.min ?? -Infinity) || n > (q.max ?? Infinity)) {
          errors.push(`Enter a valid number for: ${q.text}`);
        } else clean[q.id] = n;
        break;
      }
      case 'text':
        clean[q.id] = String(v).trim().slice(0, q.maxLength ?? 500);
        break;
      default:
        break;
    }
  }
  return { clean, errors };
}

const pct = (n, total) => (total ? Math.round((n / total) * 1000) / 10 : 0);

/**
 * Aggregate stored responses into per-question results for charts/tables.
 * @param {{ group: string, answers: Record<string, any> }[]} responses
 */
export function summarize(responses) {
  const byGroup = Object.fromEntries(GROUPS.map((g) => [g.id, 0]));
  for (const r of responses) if (r.group in byGroup) byGroup[r.group] += 1;

  const questions = QUESTIONS.filter((q) => q.type !== 'text').map((q) => {
    const asked = responses.filter((r) => q.groups.includes(r.group));
    const answered = asked.filter((r) => r.answers?.[q.id] !== undefined);
    const base = { id: q.id, text: q.text, type: q.type, groups: q.groups, n: answered.length };

    if (q.type === 'number') {
      const vals = answered.map((r) => r.answers[q.id]).sort((a, b) => a - b);
      const sum = vals.reduce((a, b) => a + b, 0);
      const mid = Math.floor(vals.length / 2);
      return {
        ...base,
        mean: vals.length ? Math.round((sum / vals.length) * 10) / 10 : null,
        median: vals.length ? (vals.length % 2 ? vals[mid] : (vals[mid - 1] + vals[mid]) / 2) : null,
        min: vals[0] ?? null,
        max: vals[vals.length - 1] ?? null,
        total: sum,
      };
    }

    const counts = Object.fromEntries(q.options.map((o) => [o.id, 0]));
    for (const r of answered) {
      const a = r.answers[q.id];
      for (const id of Array.isArray(a) ? a : [a]) if (id in counts) counts[id] += 1;
    }
    return {
      ...base,
      options: q.options.map((o) => ({
        id: o.id,
        label: o.label,
        count: counts[o.id],
        percent: pct(counts[o.id], answered.length), // % of people who answered
      })),
    };
  });

  const quotes = responses
    .filter((r) => r.answers?.comments)
    .slice(0, 30)
    .map((r) => ({ group: r.group, area: r.area, text: r.answers.comments }));

  return { total: responses.length, byGroup, questions, quotes };
}

const csvCell = (v) => {
  const s = v === undefined || v === null ? '' : Array.isArray(v) ? v.join('; ') : String(v);
  // Guard against spreadsheet formula injection from free-text answers.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
};

/** Flat CSV of all responses: one row per respondent, one column per question. */
export function toCsv(responses) {
  const header = ['id', 'date', 'group', 'area', 'mode', 'collected_by', ...QUESTIONS.map((q) => q.id)];
  const rows = responses.map((r) => [
    r._id,
    r.createdAt instanceof Date ? r.createdAt.toISOString() : r.createdAt,
    r.group,
    r.area,
    r.mode,
    r.collectedBy,
    ...QUESTIONS.map((q) => r.answers?.[q.id]),
  ]);
  return [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');
}
