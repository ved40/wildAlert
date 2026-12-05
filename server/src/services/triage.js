import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from '../config.js';
import { SEVERITIES, SPECIES } from '../models/constants.js';

const severityRank = (s) => SEVERITIES.length - SEVERITIES.indexOf(s); // critical highest

const CRITICAL = [
  'unconscious', 'not moving', 'unresponsive', 'heavy bleeding', 'bleeding heavily', 'gushing',
  'hit by', 'run over', 'electrocut', 'seizure', 'convuls', 'gasping', 'barely breathing',
  'dog attack', 'dogs attacked', 'cat attack', 'mauled', 'gunshot', 'shot', 'poison',
];
const HIGH = [
  'bleeding', 'blood', 'broken', 'fracture', 'dangling', 'cannot fly', "can't fly", 'unable to fly',
  'cannot walk', "can't walk", 'limping', 'dragging', 'entangled', 'tangled', 'trapped', 'stuck',
  'net', 'kite string', 'manja', 'glue trap', 'burn', 'wound', 'maggot', 'swollen', 'dehydrat',
];
const LOW = ['baby', 'fledgling', 'looks fine', 'seems fine', 'healthy', 'just sitting', 'resting'];
const DANGEROUS = ['snake', 'cobra', 'viper', 'krait', 'python', 'monkey', 'macaque', 'leopard',
  'elephant', 'bear', 'boar', 'crocodile', 'bat', 'fox', 'jackal', 'wolf', 'hyena'];

const BASE_ADVICE = [
  'Keep people and pets away and stay calm and quiet — stress can kill injured animals.',
  'Do not give food or water unless a rescuer or vet tells you to.',
];

const DANGER_WARNING =
  'This animal may be dangerous (bites, venom or disease). Do NOT touch it — keep your distance until a responder arrives.';

const SPECIES_ADVICE = {
  bird: [
    'If it is safe to do so, cover it with a light cloth and place it in a ventilated box lined with a soft towel.',
    'Keep the box in a dark, quiet, warm room away from children and pets.',
  ],
  mammal: [
    'Do not handle it with bare hands — use thick gloves or a towel and avoid bites and scratches.',
    'If it must be moved, use a ventilated box or crate and keep it dark and quiet.',
  ],
  reptile: [
    'Do not try to catch or move it. Keep at least 3 metres away and keep watch from a distance.',
  ],
  amphibian: ['Keep it moist (not submerged) and out of direct sun; avoid handling with dry hands.'],
  marine: ['Keep the animal wet and shaded; do not push it back into deep water.'],
  other: [],
};

function matches(text, words) {
  return words.some((w) => text.includes(w));
}

/** Deterministic fallback: keyword-based urgency + first-aid guidance. */
export function ruleBasedTriage({ species, description = '' }) {
  const text = String(description).toLowerCase();
  let severity = 'moderate';
  const reasons = [];

  if (matches(text, CRITICAL)) {
    severity = 'critical';
    reasons.push('description suggests a life-threatening condition');
  } else if (matches(text, HIGH)) {
    severity = 'high';
    reasons.push('description mentions a visible injury or inability to move normally');
  } else if (matches(text, LOW) && !matches(text, HIGH)) {
    severity = 'low';
    reasons.push('no signs of serious injury in the description');
  } else if (!text.trim()) {
    reasons.push('no description provided, so urgency is assumed to be moderate');
  }

  const isDangerous = matches(text, DANGEROUS);
  const advice = [...BASE_ADVICE, ...(SPECIES_ADVICE[species] || [])];
  if (isDangerous) {
    advice.unshift(DANGER_WARNING);
  }

  return {
    severity,
    summary: reasons.length ? `Rule-based triage: ${reasons.join('; ')}.` : 'Rule-based triage.',
    suspectedSpecies: null,
    advice,
    isDangerous,
    dangerNote: isDangerous ? DANGER_WARNING : null,
    responderNeeds: [],
    confidence: 0.4,
    source: 'rules',
  };
}

const MEDIA_TYPES = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };

const TRIAGE_SYSTEM_PROMPT = `You are a wildlife-rescue triage assistant. A member of the public has reported an injured or distressed animal. Using the photo (if any) and the description, assess urgency so the nearest qualified responder can be alerted.

Reply with ONLY a JSON object, no prose, with these keys:
- "severity": one of "critical", "high", "moderate", "low"
- "suspectedSpecies": short common name, or null if you cannot tell
- "summary": one or two sentences on what you can see and why you chose that severity
- "advice": array of 2-5 short, safe first-aid / do-not-do instructions for a bystander (never advise handling venomous, large, or potentially rabid animals)
- "isDangerous": boolean — true if the animal could be venomous, rabid, aggressive, or physically hazardous to handle
- "dangerNote": short warning string if isDangerous is true, else null
- "responderNeeds": array of 1-4 concise gear or specialist notes for the responder (e.g. "Avian carrier", "Snake hook", "Wildlife vet")
- "confidence": number from 0 to 1

Be cautious: when unsure between two severities, choose the more urgent one. Do not diagnose with false certainty.`;

const DETECT_SYSTEM_PROMPT = `You are a wildlife-rescue vision assistant helping a member of the public fill an emergency wildlife rescue report from a photo.

Identify what animal is in the photo (if any) and assess essential rescue details. Reply with ONLY a JSON object, no prose, with these keys:
- "animalDetected": boolean — true if an animal is visible, false if no animal can be identified
- "detectedCategory": one of "bird", "mammal", "reptile", "amphibian", "marine", "other"
- "suspectedSpecies": short common name (e.g. "Rock Pigeon", "Indian Cobra", "Bonnet Macaque", "Indian Flap-shelled Turtle"), or null if unclear
- "severity": one of "critical", "high", "moderate", "low"
- "isDangerous": boolean — true if venomous, potentially rabid, large, or hazardous to bystanders
- "dangerNote": short safety warning if isDangerous is true, else null
- "visibleCondition": 1-2 sentences describing posture, visible injuries, entanglement, or surroundings
- "suggestedDescription": 1-2 concise bystander-style sentences suitable for a rescue report description
- "advice": array of 2-4 short, safe immediate bystander steps (never advise touching venomous, wild, or potentially rabid animals)
- "responderNeeds": array of 1-4 short equipment or specialist tags for responders
- "confidence": number from 0 to 1

Be cautious: if unsure between two severities, choose the more urgent one.`;

async function readImageBase64(photoPath) {
  if (!photoPath) return null;
  const mediaType = MEDIA_TYPES[path.extname(photoPath).toLowerCase()];
  if (!mediaType) return null;
  const data = (await fs.readFile(photoPath)).toString('base64');
  return { mediaType, data };
}

function parseJsonResponse(text) {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end === -1 || end < start) throw new Error('no JSON object in AI response');
  return JSON.parse(text.slice(start, end + 1));
}

async function requestGeminiModel(model, payload) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-goog-api-key': config.triage.geminiApiKey,
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(config.triage.timeoutMs),
  });
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    const msg = errBody?.error?.message || `Gemini API ${res.status}`;
    const err = new Error(msg);
    err.status = res.status;
    throw err;
  }

  const body = await res.json();
  const text = (body.candidates?.[0]?.content?.parts || [])
    .filter((p) => p.text && !p.thought)
    .map((p) => p.text)
    .join('');
  return parseJsonResponse(text);
}

async function callGemini({ systemPrompt, userText, photoPath }) {
  const parts = [];
  const img = await readImageBase64(photoPath);
  if (img) {
    parts.push({ inline_data: { mime_type: img.mediaType, data: img.data } });
  }
  parts.push({ text: userText });

  const payload = {
    system_instruction: { parts: [{ text: systemPrompt }] },
    contents: [{ role: 'user', parts }],
    generationConfig: {
      responseMimeType: 'application/json',
      temperature: 0.2,
      maxOutputTokens: 2048,
    },
  };

  const primary = config.triage.geminiModel || 'gemini-3.5-flash-lite';
  const candidates = [primary, 'gemini-3.5-flash-lite', 'gemini-3.5-flash'].filter(
    (m, idx, arr) => m && arr.indexOf(m) === idx
  );

  let lastErr;
  for (const model of candidates) {
    try {
      return await requestGeminiModel(model, payload);
    } catch (err) {
      lastErr = err;
      // Only try fallback models if the model isn't found or is temporarily overloaded.
      if (err.status !== 404 && err.status !== 503) throw err;
    }
  }
  throw lastErr;
}

async function callAnthropic({ systemPrompt, userText, photoPath }) {
  const content = [];
  const img = await readImageBase64(photoPath);
  if (img) {
    content.push({ type: 'image', source: { type: 'base64', media_type: img.mediaType, data: img.data } });
  }
  content.push({ type: 'text', text: userText });

  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': config.triage.apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: config.triage.model,
      max_tokens: 750,
      system: systemPrompt,
      messages: [{ role: 'user', content }],
    }),
    signal: AbortSignal.timeout(config.triage.timeoutMs),
  });
  if (!res.ok) throw new Error(`triage API ${res.status}`);

  const body = await res.json();
  const text = (body.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
  return parseJsonResponse(text);
}

function normalizeTriagePayload(parsed, source) {
  if (!SEVERITIES.includes(parsed.severity)) throw new Error('bad severity from model');
  return {
    severity: parsed.severity,
    summary: String(parsed.summary || '').slice(0, 600),
    suspectedSpecies: parsed.suspectedSpecies ? String(parsed.suspectedSpecies).slice(0, 80) : null,
    advice: Array.isArray(parsed.advice) ? parsed.advice.map((a) => String(a).slice(0, 240)).slice(0, 6) : [],
    isDangerous: Boolean(parsed.isDangerous),
    dangerNote: parsed.dangerNote ? String(parsed.dangerNote).slice(0, 260) : null,
    responderNeeds: Array.isArray(parsed.responderNeeds)
      ? parsed.responderNeeds.map((n) => String(n).slice(0, 80)).filter(Boolean).slice(0, 4)
      : [],
    confidence: Math.min(1, Math.max(0, Number(parsed.confidence) || 0.5)),
    source,
  };
}

/**
 * Analyze a photo before report submission to auto-detect animal category,
 * species, injury cues, danger warnings, and bystander first-aid tips.
 */
export async function analyzePhoto({ photoPath, description = '' }) {
  const useGemini = Boolean(config.triage.geminiApiKey);
  const useAnthropic = !useGemini && Boolean(config.triage.apiKey);

  if (!useGemini && !useAnthropic) {
    return {
      available: false,
      reason:
        'AI photo detection is not configured on the server yet (set GEMINI_API_KEY in server/.env). You can still select the animal type and describe what you see.',
    };
  }

  const userText = description?.trim()
    ? `Analyze this photo and bystander note: ${description.trim()}`
    : 'Analyze this wildlife photo and identify the animal and any visible distress or safety risks.';

  const parsed = useGemini
    ? await callGemini({ systemPrompt: DETECT_SYSTEM_PROMPT, userText, photoPath })
    : await callAnthropic({ systemPrompt: DETECT_SYSTEM_PROMPT, userText, photoPath });

  const detectedCategory = SPECIES.includes(parsed.detectedCategory) ? parsed.detectedCategory : 'other';
  const rules = ruleBasedTriage({ species: detectedCategory, description });
  const rawSeverity = SEVERITIES.includes(parsed.severity) ? parsed.severity : 'moderate';
  const severity = severityRank(rules.severity) > severityRank(rawSeverity) ? rules.severity : rawSeverity;
  const isDangerous = Boolean(parsed.isDangerous) || rules.isDangerous;
  const dangerNote = parsed.dangerNote
    ? String(parsed.dangerNote).slice(0, 260)
    : isDangerous
      ? DANGER_WARNING
      : null;

  const advice = Array.isArray(parsed.advice) && parsed.advice.length
    ? parsed.advice.map((a) => String(a).slice(0, 240)).slice(0, 5)
    : rules.advice;
  if (isDangerous && !advice.some((a) => /do not touch|distance|venom|dangerous/i.test(a))) {
    advice.unshift(DANGER_WARNING);
  }

  return {
    available: true,
    animalDetected: parsed.animalDetected !== false,
    detectedCategory,
    suspectedSpecies: parsed.suspectedSpecies ? String(parsed.suspectedSpecies).slice(0, 80) : null,
    severity,
    isDangerous,
    dangerNote,
    visibleCondition: String(parsed.visibleCondition || '').slice(0, 500),
    suggestedDescription: String(parsed.suggestedDescription || '').slice(0, 500),
    advice: advice.slice(0, 5),
    responderNeeds: Array.isArray(parsed.responderNeeds)
      ? parsed.responderNeeds.map((n) => String(n).slice(0, 80)).filter(Boolean).slice(0, 4)
      : [],
    confidence: Math.min(1, Math.max(0, Number(parsed.confidence) || 0.5)),
    source: useGemini ? 'gemini' : 'ai',
  };
}

/**
 * Triage a report. Uses Gemini (preferred) or Anthropic vision AI when configured,
 * always computes the rule-based result too, and keeps whichever is MORE urgent so a
 * model miss can never downgrade an obviously critical description.
 */
export async function triage(input) {
  const rules = ruleBasedTriage(input);
  const useGemini = Boolean(config.triage.geminiApiKey);
  const useAnthropic = !useGemini && Boolean(config.triage.apiKey);
  if (!useGemini && !useAnthropic) return rules;

  const userText = `Reported animal category: ${input.species}\nReporter's description: ${input.description || '(none)'}`;

  try {
    const raw = useGemini
      ? await callGemini({ systemPrompt: TRIAGE_SYSTEM_PROMPT, userText, photoPath: input.photoPath })
      : await callAnthropic({ systemPrompt: TRIAGE_SYSTEM_PROMPT, userText, photoPath: input.photoPath });

    const baseSource = useGemini ? 'gemini' : 'ai';
    const ai = normalizeTriagePayload(raw, baseSource);
    const severity = severityRank(rules.severity) > severityRank(ai.severity) ? rules.severity : ai.severity;
    const isDangerous = ai.isDangerous || rules.isDangerous;
    const advice = ai.advice.length ? [...ai.advice] : [...rules.advice];
    if (isDangerous && !advice.some((a) => /do not touch|distance|venom|dangerous/i.test(a))) {
      advice.unshift(DANGER_WARNING);
    }

    return {
      ...ai,
      severity,
      isDangerous,
      dangerNote: ai.dangerNote || (isDangerous ? DANGER_WARNING : null),
      advice: advice.slice(0, 6),
      source: severity === ai.severity ? baseSource : `${baseSource}+rules`,
    };
  } catch (err) {
    console.warn('[triage] AI triage failed, using rules:', err.message);
    return rules;
  }
}
