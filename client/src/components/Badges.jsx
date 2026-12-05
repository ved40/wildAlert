import { SEVERITY_STYLES, STATUS_LABELS } from '../constants.js';
import { AlertTriangleIcon } from './Icons.jsx';

export function SeverityBadge({ severity }) {
  if (!severity) return null;
  const dotColor =
    severity === 'critical'
      ? 'bg-red-600'
      : severity === 'high'
        ? 'bg-orange-500'
        : severity === 'moderate'
          ? 'bg-amber-500'
          : 'bg-emerald-500';

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ring-1 ring-inset ${SEVERITY_STYLES[severity]}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${dotColor}`} aria-hidden="true" />
      {severity}
    </span>
  );
}

const STATUS_STYLES = {
  reported: 'bg-stone-100 text-stone-700 ring-stone-200',
  dispatched: 'bg-blue-50 text-blue-800 ring-blue-200',
  accepted: 'bg-indigo-50 text-indigo-800 ring-indigo-200',
  in_treatment: 'bg-teal-50 text-teal-800 ring-teal-200',
  closed: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  cancelled: 'bg-stone-100 text-stone-600 ring-stone-200',
};

export function StatusBadge({ status }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${STATUS_STYLES[status] || STATUS_STYLES.reported}`}
    >
      {STATUS_LABELS[status] || status}
    </span>
  );
}

export function ErrorNote({ children }) {
  if (!children) return null;
  return (
    <div
      role="alert"
      className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-900"
    >
      <AlertTriangleIcon className="mt-0.5 h-4 w-4 text-red-600" />
      <span>{children}</span>
    </div>
  );
}
