// Phone photos carry EXIF metadata, often the exact GPS position of the shot
// (and the phone model, time, even a thumbnail). The tracking page shows the
// photo publicly, so we remove all metadata before storing it. For JPEG we
// keep only the orientation flag so portrait photos still display upright.
import fsp from 'node:fs/promises';

function jpegOrientation(exif) {
  // exif = bytes of the APP1 payload after "Exif\0\0"
  if (exif.length < 12) return null;
  const le = exif.toString('latin1', 0, 2) === 'II';
  if (!le && exif.toString('latin1', 0, 2) !== 'MM') return null;
  const u16 = (o) => (le ? exif.readUInt16LE(o) : exif.readUInt16BE(o));
  const u32 = (o) => (le ? exif.readUInt32LE(o) : exif.readUInt32BE(o));
  try {
    const ifd = u32(4);
    const n = u16(ifd);
    for (let i = 0; i < n; i++) {
      const e = ifd + 2 + i * 12;
      if (u16(e) === 0x0112) {
        const v = u16(e + 8);
        return v >= 1 && v <= 8 ? v : null;
      }
    }
  } catch { /* malformed EXIF: drop it */ }
  return null;
}

function orientationSegment(orientation) {
  const tiff = Buffer.from([
    0x4d, 0x4d, 0x00, 0x2a, 0x00, 0x00, 0x00, 0x08, // big-endian TIFF header, IFD0 at 8
    0x00, 0x01,                                     // one entry
    0x01, 0x12, 0x00, 0x03, 0x00, 0x00, 0x00, 0x01, 0x00, orientation, 0x00, 0x00, // Orientation, SHORT
    0x00, 0x00, 0x00, 0x00,                         // no next IFD
  ]);
  const payload = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff]);
  const head = Buffer.from([0xff, 0xe1, 0, 0]);
  head.writeUInt16BE(payload.length + 2, 2);
  return Buffer.concat([head, payload]);
}

export function stripJpeg(buf) {
  if (!(buf[0] === 0xff && buf[1] === 0xd8)) return buf;
  const out = [buf.subarray(0, 2)];
  let pos = 2;
  let orientation = null;
  while (pos + 4 <= buf.length) {
    if (buf[pos] !== 0xff) break;
    const marker = buf[pos + 1];
    if (marker === 0xff) { pos += 1; continue; }
    if (marker === 0xda || marker === 0xd9) break; // start of scan / end: copy the rest verbatim
    if ((marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) { out.push(buf.subarray(pos, pos + 2)); pos += 2; continue; }
    const len = buf.readUInt16BE(pos + 2);
    const seg = buf.subarray(pos, pos + 2 + len);
    if (marker === 0xe1) {
      const body = seg.subarray(4);
      if (body.toString('latin1', 0, 6) === 'Exif\0\0') orientation = jpegOrientation(body.subarray(6));
      // drop every APP1 (EXIF / XMP)
    } else if (marker === 0xed || marker === 0xfe || (marker >= 0xe3 && marker <= 0xef)) {
      // drop Photoshop/IPTC, comments and other application segments
    } else {
      out.push(seg); // keep JFIF, ICC profile (APP2), quantisation/Huffman tables, frame header
    }
    pos += 2 + len;
  }
  out.push(buf.subarray(pos));
  if (orientation && orientation !== 1) out.splice(1, 0, orientationSegment(orientation));
  return Buffer.concat(out);
}

const PNG_DROP = new Set(['eXIf', 'tEXt', 'zTXt', 'iTXt', 'tIME']);
export function stripPng(buf) {
  const sig = buf.subarray(0, 8);
  const out = [sig];
  let pos = 8;
  while (pos + 12 <= buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('latin1', pos + 4, pos + 8);
    const end = pos + 12 + len;
    if (end > buf.length) return buf; // malformed: leave untouched rather than corrupt
    if (!PNG_DROP.has(type)) out.push(buf.subarray(pos, end));
    pos = end;
    if (type === 'IEND') break;
  }
  return Buffer.concat(out);
}

export function stripWebp(buf) {
  const out = [];
  let pos = 12;
  while (pos + 8 <= buf.length) {
    const type = buf.toString('latin1', pos, pos + 4);
    const len = buf.readUInt32LE(pos + 4);
    const end = pos + 8 + len + (len % 2);
    if (end > buf.length + 1) return buf;
    let chunk = buf.subarray(pos, Math.min(end, buf.length));
    if (type === 'EXIF' || type === 'XMP ') { pos = end; continue; }
    if (type === 'VP8X') {
      chunk = Buffer.from(chunk);
      chunk[8] &= ~(0x08 | 0x04); // clear EXIF + XMP flags
    }
    out.push(chunk);
    pos = end;
  }
  const body = Buffer.concat(out);
  const head = Buffer.from(buf.subarray(0, 12));
  head.writeUInt32LE(body.length + 4, 4);
  return Buffer.concat([head, body]);
}

export function stripMetadata(buf) {
  if (buf[0] === 0xff && buf[1] === 0xd8) return stripJpeg(buf);
  if (buf.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))) return stripPng(buf);
  if (buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return stripWebp(buf);
  return buf;
}

/** Rewrites an uploaded image on disk without its metadata. */
export async function stripFileMetadata(file) {
  if (!file) return;
  const buf = await fsp.readFile(file.path);
  await fsp.writeFile(file.path, stripMetadata(buf));
}
