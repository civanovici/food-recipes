const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { parseArgs, listChunkFiles, pickChunks } = require('../scripts/youtube-whisper-chunks');

test('parseArgs reads required and optional flags', () => {
  const args = parseArgs([
    '--url',
    'https://youtube.com/watch?v=abc',
    '--workdir',
    '/tmp/x',
    '--chunk-seconds',
    '45',
    '--max-chunks',
    '3',
    '--container',
    'fw'
  ]);

  assert.equal(args.url, 'https://youtube.com/watch?v=abc');
  assert.equal(args.workdir, '/tmp/x');
  assert.equal(args.chunkSeconds, 45);
  assert.equal(args.maxChunks, 3);
  assert.equal(args.container, 'fw');
});

test('listChunkFiles returns sorted chunk wav files only', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fo2-chunks-'));
  fs.writeFileSync(path.join(dir, 'chunk_010.wav'), 'x');
  fs.writeFileSync(path.join(dir, 'chunk_002.wav'), 'x');
  fs.writeFileSync(path.join(dir, 'input.webm'), 'x');

  const files = listChunkFiles(dir);
  assert.deepEqual(files.map((f) => path.basename(f)), ['chunk_002.wav', 'chunk_010.wav']);
});

test('pickChunks respects max chunk limit and minimum 1 fallback', () => {
  const files = ['a.wav', 'b.wav', 'c.wav'];
  assert.deepEqual(pickChunks(files, 2), ['a.wav', 'b.wav']);
  assert.deepEqual(pickChunks(files, 0), ['a.wav']);
});
