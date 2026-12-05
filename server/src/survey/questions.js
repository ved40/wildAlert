// The field-survey instrument. Edit wording here to match the questionnaire
// your team actually uses — the form, validation, charts and CSV all follow it.
//
// types: single (pick one) | multi (pick many) | number | text
// groups: which respondent groups are asked the question.

export const GROUPS = [
  { id: 'public', label: 'Resident / member of the public' },
  { id: 'vet', label: 'Veterinarian' },
  { id: 'rescuer', label: 'Rescuer / NGO / forest-department staff' },
];

const yn = [
  { id: 'yes', label: 'Yes' },
  { id: 'no', label: 'No' },
];
const yms = [
  { id: 'yes', label: 'Yes' },
  { id: 'maybe', label: 'Maybe' },
  { id: 'no', label: 'No' },
];

export const QUESTIONS = [
  // ---------------------------------------------------------------- public
  {
    id: 'p_encountered', groups: ['public'], type: 'single', required: true,
    text: 'In the last 12 months, have you seen an injured or distressed wild animal or bird?',
    options: yn,
  },
  {
    id: 'p_action', groups: ['public'], type: 'multi',
    text: 'What did you do? (select all that apply)',
    options: [
      { id: 'nothing', label: 'Nothing / walked away' },
      { id: 'self', label: 'Tried to help it myself' },
      { id: 'forest', label: 'Called the forest department' },
      { id: 'vet', label: 'Took or called a veterinarian' },
      { id: 'ngo', label: 'Called an NGO / rescuer' },
      { id: 'neighbours', label: 'Asked neighbours / friends' },
      { id: 'social', label: 'Posted on social media / WhatsApp' },
    ],
  },
  {
    id: 'p_knew_contact', groups: ['public'], type: 'single', required: true,
    text: 'Did you know whom to call for help?',
    options: [
      { id: 'yes', label: 'Yes, I knew' },
      { id: 'somewhat', label: 'I had to search' },
      { id: 'no', label: 'No idea' },
    ],
  },
  {
    id: 'p_wait', groups: ['public'], type: 'single',
    text: 'How long did it take to get help for the animal?',
    options: [
      { id: 'lt30', label: 'Under 30 minutes' },
      { id: '30to60', label: '30–60 minutes' },
      { id: '1to3h', label: '1–3 hours' },
      { id: 'gt3h', label: 'More than 3 hours' },
      { id: 'never', label: 'Help never came' },
    ],
  },
  {
    id: 'p_outcome', groups: ['public'], type: 'single',
    text: 'What happened to the animal?',
    options: [
      { id: 'rescued', label: 'It was rescued / treated' },
      { id: 'died', label: 'It died' },
      { id: 'left', label: 'It was left where it was' },
      { id: 'unknown', label: 'I do not know' },
    ],
  },
  {
    id: 'p_would_use', groups: ['public'], type: 'single', required: true,
    text: 'Would you use a free app / website that alerts the nearest licensed rescuer or vet?',
    options: yms,
  },
  {
    id: 'p_barriers', groups: ['public'], type: 'multi',
    text: 'What would stop you from using such an app? (select all that apply)',
    options: [
      { id: 'no_smartphone', label: 'No smartphone' },
      { id: 'no_internet', label: 'Poor / no internet' },
      { id: 'language', label: 'App not in my language' },
      { id: 'trust', label: 'Not sure anyone would come' },
      { id: 'time', label: 'No time in an emergency' },
      { id: 'none', label: 'Nothing' },
    ],
  },
  {
    id: 'p_language', groups: ['public'], type: 'single',
    text: 'Preferred language for the app',
    options: [
      { id: 'kannada', label: 'Kannada' },
      { id: 'english', label: 'English' },
      { id: 'hindi', label: 'Hindi' },
      { id: 'other', label: 'Other' },
    ],
  },

  // ------------------------------------------------------------------- vet
  {
    id: 'v_cases_year', groups: ['vet'], type: 'number', required: true, min: 0, max: 5000,
    text: 'Approximately how many wild animal / bird cases did you treat in the last 12 months?',
  },
  {
    id: 'v_species', groups: ['vet'], type: 'multi', required: true,
    text: 'Which kinds of animals can you treat?',
    options: [
      { id: 'bird', label: 'Birds' },
      { id: 'mammal', label: 'Wild mammals' },
      { id: 'reptile', label: 'Reptiles / snakes' },
      { id: 'amphibian', label: 'Amphibians' },
      { id: 'marine', label: 'Marine animals' },
    ],
  },
  {
    id: 'v_after_hours', groups: ['vet'], type: 'single',
    text: 'Can you take emergency wildlife calls outside clinic hours?',
    options: yms,
  },
  {
    id: 'v_travel_km', groups: ['vet'], type: 'number', min: 0, max: 500,
    text: 'Maximum distance (km) you would travel for a wildlife emergency',
  },
  {
    id: 'v_would_join', groups: ['vet'], type: 'single', required: true,
    text: 'Would you register on a platform that sends you nearby wildlife emergencies?',
    options: yms,
  },
  {
    id: 'v_barriers', groups: ['vet'], type: 'multi',
    text: 'What makes wildlife treatment difficult? (select all that apply)',
    options: [
      { id: 'no_equipment', label: 'Lack of equipment / facilities' },
      { id: 'no_payment', label: 'Nobody pays for treatment' },
      { id: 'legal', label: 'Unclear legal permissions' },
      { id: 'late', label: 'Animals arrive too late' },
      { id: 'no_notice', label: 'No advance notice before arrival' },
    ],
  },

  // --------------------------------------------------------------- rescuer
  {
    id: 'r_rescues_year', groups: ['rescuer'], type: 'number', required: true, min: 0, max: 5000,
    text: 'Approximately how many animals did you rescue in the last 12 months?',
  },
  {
    id: 'r_delay', groups: ['rescuer'], type: 'multi',
    text: 'What delays your response? (select all that apply)',
    options: [
      { id: 'location', label: 'Unclear / wrong location from caller' },
      { id: 'late_call', label: 'Called too late' },
      { id: 'transport', label: 'No vehicle / transport' },
      { id: 'no_vet', label: 'No vet to hand over to' },
      { id: 'reach', label: 'Callers cannot reach me' },
    ],
  },
  {
    id: 'r_channel', groups: ['rescuer'], type: 'single',
    text: 'How would you prefer to be alerted?',
    options: [
      { id: 'call', label: 'Phone call' },
      { id: 'sms', label: 'SMS' },
      { id: 'whatsapp', label: 'WhatsApp' },
      { id: 'app', label: 'App notification' },
    ],
  },
  {
    id: 'r_would_join', groups: ['rescuer'], type: 'single', required: true,
    text: 'Would you register on a platform that sends you nearby wildlife emergencies?',
    options: yms,
  },

  // ---------------------------------------------------------------- shared
  {
    id: 'comments', groups: ['public', 'vet', 'rescuer'], type: 'text', maxLength: 500,
    text: 'Any suggestion or comment? (optional)',
  },
];

export const MODES = ['in_person', 'phone', 'online'];

export const questionsFor = (group) => QUESTIONS.filter((q) => q.groups.includes(group));
