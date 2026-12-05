import test from 'node:test';
import assert from 'node:assert/strict';
import { stripJpeg, stripPng, stripWebp, stripMetadata } from '../src/utils/stripMetadata.js';

const seg = (marker, payload) => { const h = Buffer.from([0xff, marker, 0, 0]); h.writeUInt16BE(payload.length + 2, 2); return Buffer.concat([h, payload]); };
const exifWithGps = (orientation) => {
  const tiff = Buffer.concat([
    Buffer.from([0x49, 0x49, 0x2a, 0x00, 0x08, 0, 0, 0, 0x01, 0x00]),            // little-endian, 1 entry
    Buffer.from([0x12, 0x01, 0x03, 0x00, 0x01, 0, 0, 0, orientation, 0x00, 0, 0]), // orientation
    Buffer.from([0, 0, 0, 0]),
    Buffer.from('GPSLatitudeRef=N 13.3392 GPSLongitude 77.1140'),
  ]);
  return seg(0xe1, Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff]));
};
const jfif = seg(0xe0, Buffer.from('JFIF\0\x01\x01\0\0\x01\0\x01\0\0'));
const dqt = seg(0xdb, Buffer.alloc(65, 1));
const sos = Buffer.concat([seg(0xda, Buffer.from([1, 1, 0, 0, 63, 0])), Buffer.from([1, 2, 3, 4, 5, 0xff, 0xd9])]);
const jpeg = (orientation) => Buffer.concat([Buffer.from([0xff, 0xd8]), jfif, exifWithGps(orientation), seg(0xe1, Buffer.from('http://ns.adobe.com/xap/1.0/\0<x:xmpmeta>GPS</x:xmpmeta>')), seg(0xfe, Buffer.from('comment')), dqt, sos]);

test('JPEG: GPS/EXIF/XMP/comments removed, image data and tables kept', () => {
  const out = stripJpeg(jpeg(1));
  assert.ok(!out.includes('GPSLatitude') && !out.includes('xmpmeta') && !out.includes('comment'));
  assert.ok(out.includes(dqt) && out.includes(jfif) && out.includes(sos));
  assert.ok(out.length < jpeg(1).length);
});

test('JPEG: orientation survives so portrait photos stay upright, nothing else does', () => {
  const out = stripJpeg(jpeg(6));
  const i = out.indexOf(Buffer.from('Exif\0\0', 'latin1'));
  assert.ok(i > 0, 'minimal EXIF block present');
  assert.ok(!out.includes('GPSLatitude'));
  const tiff = out.subarray(i + 6);
  assert.equal(tiff.readUInt16BE(8 + 2 + 8), 6);
});

test('PNG: text and EXIF chunks removed, image chunks kept', () => {
  const chunk = (t, d) => { const b = Buffer.alloc(12 + d.length); b.writeUInt32BE(d.length, 0); b.write(t, 4, 'latin1'); d.copy(b, 8); return b; };
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', Buffer.alloc(13)), chunk('eXIf', Buffer.from('GPS secret')), chunk('tEXt', Buffer.from('Author\0me')), chunk('IDAT', Buffer.from([1, 2, 3])), chunk('IEND', Buffer.alloc(0))]);
  const out = stripPng(png);
  assert.ok(!out.includes('GPS secret') && !out.includes('Author'));
  assert.ok(out.includes('IHDR') && out.includes('IDAT') && out.includes('IEND'));
});

test('WebP: EXIF/XMP chunks removed and the RIFF size stays consistent', () => {
  const chunk = (t, d) => { const pad = d.length % 2; const b = Buffer.alloc(8 + d.length + pad); b.write(t, 0, 'latin1'); b.writeUInt32LE(d.length, 4); d.copy(b, 8); return b; };
  const vp8x = Buffer.alloc(10); vp8x[0] = 0x08 | 0x04;
  const body = Buffer.concat([Buffer.from('WEBP'), chunk('VP8X', vp8x), chunk('VP8 ', Buffer.from([1, 2, 3])), chunk('EXIF', Buffer.from('GPS secret!')), chunk('XMP ', Buffer.from('xmp'))]);
  const head = Buffer.alloc(8); head.write('RIFF', 0, 'latin1'); head.writeUInt32LE(body.length, 4);
  const out = stripWebp(Buffer.concat([head, body]));
  assert.ok(!out.includes('GPS secret') && !out.includes('xmp'));
  assert.equal(out.readUInt32LE(4), out.length - 8);
  assert.equal(out[12 + 8] & 0x0c, 0, 'VP8X flags cleared');
});

test('unknown or truncated input is returned unchanged rather than corrupted', () => {
  const junk = Buffer.from('not an image at all');
  assert.equal(stripMetadata(junk), junk);
  assert.doesNotThrow(() => stripMetadata(Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0xff])));
});
