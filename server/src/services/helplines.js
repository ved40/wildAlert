import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { HelplineConfig } from '../models/HelplineConfig.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CONFIG_PATH = path.resolve(__dirname, '..', 'config', 'helplines.json');

export async function loadFileHelplines() {
  const raw = await fs.readFile(CONFIG_PATH, 'utf8');
  const list = JSON.parse(raw);
  return Array.isArray(list) ? list : [];
}

export async function getAllHelplines() {
  if (mongoose.connection.readyState === 1) {
    const doc = await HelplineConfig.findOne({ key: 'default' }).lean();
    if (doc?.entries) return doc.entries;
  }
  return loadFileHelplines();
}

export function matchesBounds(entry, lat, lng) {
  const b = entry?.bounds;
  if (!b || !Number.isFinite(lat) || !Number.isFinite(lng)) return !b;
  return lat >= b.minLat && lat <= b.maxLat && lng >= b.minLng && lng <= b.maxLng;
}

export async function getPublicHelplines({ lat, lng } = {}) {
  const all = await getAllHelplines();
  return all
    .filter((h) => h.verified === true && matchesBounds(h, lat, lng))
    .map(({ region, name, number, note }) => ({ region, name, number, note }));
}
