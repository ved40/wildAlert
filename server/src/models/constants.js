export const SPECIES = ['bird', 'mammal', 'reptile', 'amphibian', 'marine', 'other'];
export const RESPONDER_ROLES = ['rescuer', 'vet'];
export const PUBLIC_ROLES = ['reporter', ...RESPONDER_ROLES];
export const ROLES = [...PUBLIC_ROLES, 'admin'];

export const SEVERITIES = ['critical', 'high', 'moderate', 'low'];

export const OPEN_STATUSES = ['reported', 'dispatched', 'accepted', 'in_treatment'];
export const STATUSES = [...OPEN_STATUSES, 'closed', 'cancelled'];

export const OUTCOMES = [
  'rescued_released',
  'treated_recovering',
  'transferred',
  'deceased',
  'not_found',
];
// Outcomes that count toward a responder's "animals rescued" record.
export const RESCUED_OUTCOMES = ['rescued_released', 'treated_recovering', 'transferred'];
