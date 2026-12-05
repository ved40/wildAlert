export const SPECIES = [
  { id: 'bird', label: 'Bird', emoji: '🐦' },
  { id: 'mammal', label: 'Mammal', emoji: '🦊' },
  { id: 'reptile', label: 'Reptile / snake', emoji: '🐍' },
  { id: 'amphibian', label: 'Amphibian', emoji: '🐸' },
  { id: 'marine', label: 'Marine', emoji: '🐢' },
  { id: 'other', label: 'Other / unsure', emoji: '❓' },
];

export const speciesLabel = (id) => SPECIES.find((s) => s.id === id)?.label || id;
export const speciesEmoji = (id) => SPECIES.find((s) => s.id === id)?.emoji || '🐾';

export const STATUS_LABELS = {
  reported: 'Reported — finding a responder',
  dispatched: 'Responders alerted',
  accepted: 'Responder on the way',
  in_treatment: 'Animal receiving care',
  closed: 'Case closed',
  cancelled: 'Cancelled',
};

export const OUTCOMES = [
  { id: 'rescued_released', label: 'Rescued and released' },
  { id: 'treated_recovering', label: 'Treated — recovering in care' },
  { id: 'transferred', label: 'Transferred to another facility' },
  { id: 'deceased', label: 'Animal did not survive' },
  { id: 'not_found', label: 'Animal not found at location' },
];
export const outcomeLabel = (id) => OUTCOMES.find((o) => o.id === id)?.label || id;

export const SEVERITY_STYLES = {
  critical: 'bg-red-100 text-red-800 ring-red-200',
  high: 'bg-orange-100 text-orange-800 ring-orange-200',
  moderate: 'bg-amber-100 text-amber-800 ring-amber-200',
  low: 'bg-emerald-100 text-emerald-800 ring-emerald-200',
};

export const SEVERITY_COLORS = {
  critical: '#dc2626',
  high: '#ea580c',
  moderate: '#d97706',
  low: '#059669',
};

// Rough centre of Karnataka — used only until the person shares their location.
export const DEFAULT_CENTER = [13.0, 77.3];
