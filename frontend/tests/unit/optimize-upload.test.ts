/** Upload optimization: which files are shrunk, to what size, and the safe no-browser fallback. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fitWithin, jpegName, optimizeUpload, shouldOptimize, SKIP_BELOW_BYTES } from '../../src/utils/optimizeUpload.ts';

test('only large JPEG/PNG/WebP images are optimized; PDFs never', () => {
  assert.equal(shouldOptimize({ type: 'image/jpeg', size: 4_000_000 }), true);
  assert.equal(shouldOptimize({ type: 'image/png', size: SKIP_BELOW_BYTES }), true);
  assert.equal(shouldOptimize({ type: 'image/webp', size: SKIP_BELOW_BYTES - 1 }), false);
  assert.equal(shouldOptimize({ type: 'application/pdf', size: 9_000_000 }), false);
});

test('resize keeps the aspect ratio, caps the longest side, never enlarges', () => {
  assert.deepEqual(fitWithin(4032, 3024), { width: 2000, height: 1500 });
  assert.deepEqual(fitWithin(3024, 4032), { width: 1500, height: 2000 });
  assert.deepEqual(fitWithin(1200, 800), { width: 1200, height: 800 });
});

test('optimized copies are named .jpg', () => {
  assert.equal(jpegName('ticket.PNG'), 'ticket.jpg');
  assert.equal(jpegName('IMG_0042.jpeg'), 'IMG_0042.jpg');
  assert.equal(jpegName('scan'), 'scan.jpg');
});

test('without a browser the original file is returned untouched', async () => {
  const file = new File([new Uint8Array(SKIP_BELOW_BYTES)], 'photo.jpg', { type: 'image/jpeg' });
  assert.equal(await optimizeUpload(file), file);
});
