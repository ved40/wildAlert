import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { config } from '../src/config.js';
import { analyzePhoto, ruleBasedTriage, triage } from '../src/services/triage.js';

const TINY_PNG = Buffer.from(
  '89504e470d0a1a0a0000000d4948445200000001000000010802000000907753de0000000c4944415408d763f8ffff3f0005fe02fea7d655950000000049454e44ae426082',
  'hex'
);

test('flags unconscious / hit-by-vehicle reports as critical', () => {
  const r = ruleBasedTriage({ species: 'mammal', description: 'A dog was hit by a car and is not moving' });
  assert.equal(r.severity, 'critical');
  assert.equal(r.source, 'rules');
});

test('flags visible injuries as high', () => {
  const r = ruleBasedTriage({ species: 'bird', description: 'Pigeon with a broken wing, cannot fly' });
  assert.equal(r.severity, 'high');
  assert.ok(r.advice.some((a) => /box/i.test(a)));
});

test('defaults to moderate with no description', () => {
  assert.equal(ruleBasedTriage({ species: 'bird', description: '' }).severity, 'moderate');
});

test('warns not to touch dangerous animals', () => {
  const r = ruleBasedTriage({ species: 'reptile', description: 'cobra stuck in a net' });
  assert.match(r.advice[0], /Do NOT touch/);
  assert.equal(r.isDangerous, true);
});

test('triage() falls back to rules when no API key is configured', async () => {
  const origG = config.triage.geminiApiKey;
  const origA = config.triage.apiKey;
  config.triage.geminiApiKey = '';
  config.triage.apiKey = '';
  try {
    const r = await triage({ species: 'bird', description: 'seems fine, just resting' });
    assert.equal(r.source, 'rules');
    assert.equal(r.severity, 'low');
  } finally {
    config.triage.geminiApiKey = origG;
    config.triage.apiKey = origA;
  }
});

test('analyzePhoto() reports unavailable when no AI key is configured', async () => {
  const origG = config.triage.geminiApiKey;
  const origA = config.triage.apiKey;
  config.triage.geminiApiKey = '';
  config.triage.apiKey = '';
  const tmp = path.join(os.tmpdir(), `wa-test-${Date.now()}.png`);
  await fs.writeFile(tmp, TINY_PNG);
  try {
    const res = await analyzePhoto({ photoPath: tmp });
    assert.equal(res.available, false);
    assert.match(res.reason, /GEMINI_API_KEY/);
  } finally {
    config.triage.geminiApiKey = origG;
    config.triage.apiKey = origA;
    await fs.unlink(tmp).catch(() => {});
  }
});

test('analyzePhoto() and triage() integrate with Gemini API and enforce rule safety net', async () => {
  const origKey = config.triage.geminiApiKey;
  const origFetch = globalThis.fetch;
  const tmp = path.join(os.tmpdir(), `wa-gemini-${Date.now()}.png`);
  await fs.writeFile(tmp, TINY_PNG);

  let calledUrl = '';
  let calledKey = '';
  globalThis.fetch = async (url, opts) => {
    calledUrl = url;
    calledKey = opts.headers['x-goog-api-key'];
    return {
      ok: true,
      async json() {
        return {
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      animalDetected: true,
                      detectedCategory: 'reptile',
                      suspectedSpecies: 'Indian Cobra',
                      severity: 'low',
                      isDangerous: true,
                      dangerNote: 'Venomous snake — keep at least 3m away.',
                      visibleCondition: 'Snake coiled near roadside drain.',
                      suggestedDescription: 'A cobra coiled near the roadside drain.',
                      advice: ['Keep everyone at least 3 metres away.'],
                      responderNeeds: ['Snake hook', 'Secure transport tube'],
                      summary: 'Possible venomous cobra visible near drain.',
                      confidence: 0.91,
                    }),
                  },
                ],
              },
            },
          ],
        };
      },
    };
  };

  config.triage.geminiApiKey = 'test-gemini-key';
  try {
    const detected = await analyzePhoto({ photoPath: tmp, description: 'not moving' });
    assert.match(calledUrl, /generativelanguage\.googleapis\.com/);
    assert.equal(calledKey, 'test-gemini-key');
    assert.equal(detected.available, true);
    assert.equal(detected.detectedCategory, 'reptile');
    assert.equal(detected.suspectedSpecies, 'Indian Cobra');
    assert.equal(detected.severity, 'critical'); // upgraded by rule safety net ("not moving")
    assert.equal(detected.isDangerous, true);
    assert.equal(detected.source, 'gemini');

    const triaged = await triage({ species: 'reptile', description: 'not moving', photoPath: tmp });
    assert.equal(triaged.severity, 'critical');
    assert.equal(triaged.source, 'gemini+rules');
    assert.equal(triaged.suspectedSpecies, 'Indian Cobra');
    assert.deepEqual(triaged.responderNeeds, ['Snake hook', 'Secure transport tube']);
  } finally {
    config.triage.geminiApiKey = origKey;
    globalThis.fetch = origFetch;
    await fs.unlink(tmp).catch(() => {});
  }
});
