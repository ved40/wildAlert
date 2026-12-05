import { Validator } from './validate.js';

/**
 * Reads ?page= and ?limit= from a query string. Bad values are a 400, not
 * silently ignored, so a broken client is noticed early.
 */
export function parsePagination(query = {}, { defaultLimit = 20, maxLimit = 100, pageKey = 'page', limitKey = 'limit' } = {}) {
  const v = new Validator();
  const page = v.num(query[pageKey], pageKey, { int: true, min: 1, max: 100_000, label: 'Page' }) ?? 1;
  const limit =
    v.num(query[limitKey], limitKey, { int: true, min: 1, max: maxLimit, label: 'Page size' }) ?? defaultLimit;
  v.done();
  return { page, limit, skip: (page - 1) * limit };
}

export function pageMeta({ page, limit, total }) {
  const pages = Math.max(1, Math.ceil(total / limit));
  return { page, limit, total, pages, hasPrev: page > 1, hasNext: page < pages };
}

/**
 * Runs the page query and the count together.
 * Sorting always ends with _id so pages never repeat or skip rows when
 * several documents share the same timestamp.
 */
export async function paginate(Model, filter, { page, limit, skip }, { sort = { createdAt: -1 }, populate, select } = {}) {
  let q = Model.find(filter)
    .sort({ ...sort, _id: -1 })
    .skip(skip)
    .limit(limit);
  if (select) q = q.select(select);
  if (populate) q = q.populate(populate);
  const [items, total] = await Promise.all([q, Model.countDocuments(filter)]);
  return { items, meta: pageMeta({ page, limit, total }) };
}
