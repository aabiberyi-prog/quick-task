import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeCopyItems, shouldUploadClipboard } from './sync.js';

test('mergeCopyItems keeps last-write-wins item by updatedAt', () => {
  const local = [{ id: 'copy-1', title: '本地', updatedAt: '2026-05-22T01:00:00.000Z' }];
  const remote = [{ id: 'copy-1', title: '远端', updatedAt: '2026-05-22T02:00:00.000Z' }];

  assert.deepEqual(mergeCopyItems(local, remote), remote);
});

test('shouldUploadClipboard skips duplicate fingerprint', () => {
  assert.equal(
    shouldUploadClipboard({ kind: 'text', text: 'abc' }, 'text:abc'),
    false,
  );
  assert.equal(
    shouldUploadClipboard({ kind: 'text', text: 'def' }, 'text:abc'),
    true,
  );
});
