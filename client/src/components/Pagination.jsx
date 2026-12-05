import { ChevronLeftIcon, ChevronRightIcon } from './Icons.jsx';

export default function Pagination({ meta, onPage, label = 'items' }) {
  if (!meta || meta.total === 0) return null;
  const from = (meta.page - 1) * meta.limit + 1;
  const to = Math.min(meta.page * meta.limit, meta.total);
  return (
    <nav className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm text-stone-600" aria-label="Pagination">
      <span className="tabular-nums text-xs text-stone-500">
        {from}–{to} of {meta.total} {label}
      </span>
      <span className="flex items-center gap-2">
        <button className="btn-secondary !min-h-[34px] !px-2.5 !py-1 text-xs" disabled={!meta.hasPrev} onClick={() => onPage(meta.page - 1)}>
          <ChevronLeftIcon className="h-3.5 w-3.5" />
          Prev
        </button>
        <span aria-live="polite" className="tabular-nums text-xs text-stone-600">
          {meta.page} / {meta.pages}
        </span>
        <button className="btn-secondary !min-h-[34px] !px-2.5 !py-1 text-xs" disabled={!meta.hasNext} onClick={() => onPage(meta.page + 1)}>
          Next
          <ChevronRightIcon className="h-3.5 w-3.5" />
        </button>
      </span>
    </nav>
  );
}
