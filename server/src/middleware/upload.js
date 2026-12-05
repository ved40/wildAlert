import multer from 'multer';
import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import { config } from '../config.js';
import { AppError } from '../utils/errors.js';

fs.mkdirSync(config.uploadDir, { recursive: true });

const EXT = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };

const upload = multer({
  storage: multer.diskStorage({
    destination: config.uploadDir,
    filename: (_req, file, cb) => cb(null, `${crypto.randomBytes(12).toString('hex')}${EXT[file.mimetype]}`),
  }),
  limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 30, fieldSize: 20 * 1024 },
  fileFilter: (_req, file, cb) =>
    EXT[file.mimetype]
      ? cb(null, true)
      : cb(new AppError(400, 'INVALID_FILE_TYPE', 'Only JPG, PNG or WebP images are allowed')),
});

/** Parses one optional image under `field`. Errors flow to the central handler. */
export const singlePhoto = (field = 'photo') => (req, res, next) => upload.single(field)(req, res, next);

/** True if the first bytes of the file really are a JPEG, PNG or WebP image. */
export function hasImageSignature(buf) {
  if (buf.length < 12) return false;
  const jpeg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const png = buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const webp = buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP';
  return jpeg || png || webp;
}

/** The mimetype comes from the client and can lie, so check the real bytes too. */
export async function assertRealImage(file) {
  if (!file) return;
  const fh = await fsp.open(file.path, 'r');
  try {
    const buf = Buffer.alloc(12);
    await fh.read(buf, 0, 12, 0);
    if (!hasImageSignature(buf)) {
      throw new AppError(400, 'INVALID_FILE_TYPE', 'That file is not a valid JPG, PNG or WebP image');
    }
  } finally {
    await fh.close();
  }
}

/** Best-effort delete of an uploaded file we decided not to keep. */
export function discardUpload(file) {
  if (file?.path) fs.unlink(file.path, () => {});
}

/** Deletes a previously stored upload by its public URL (/uploads/<name>). */
export function discardUploadByUrl(url) {
  if (!url || !url.startsWith('/uploads/')) return;
  const name = url.slice('/uploads/'.length).replace(/[^\w.-]/g, '');
  if (name) fs.unlink(`${config.uploadDir}/${name}`, () => {});
}
