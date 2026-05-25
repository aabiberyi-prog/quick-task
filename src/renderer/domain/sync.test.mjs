import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clipboardFingerprint,
  copyItemSyncFailureMessage,
  isSyncPaired,
  mergeCopyItems,
  shouldRunAutoClipboardSync,
  shouldUploadClipboard,
} from './sync.js';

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

test('mergeCopyItems keeps local item when remote is older', () => {
  const local = [{ id: 'copy-1', title: 'local-new', updatedAt: '2026-05-22T02:00:00.000Z' }];
  const remote = [{ id: 'copy-1', title: 'remote-old', updatedAt: '2026-05-22T01:00:00.000Z' }];

  assert.deepEqual(mergeCopyItems(local, remote), local);
});

test('mergeCopyItems removes local item when remote is deleted', () => {
  const local = [{ id: 'copy-1', title: 'local', updatedAt: '2026-05-22T01:00:00.000Z' }];
  const remote = [{ id: 'copy-1', deletedAt: '2026-05-22T02:00:00.000Z', updatedAt: '2026-05-22T02:00:00.000Z' }];

  assert.deepEqual(mergeCopyItems(local, remote), []);
});

test('mergeCopyItems removes remotely deleted items', () => {
  const local = [{ id: 'copy-1', title: '保留', updatedAt: '2026-05-22T01:00:00.000Z' }];
  const remote = [{ id: 'copy-1', title: '保留', updatedAt: '2026-05-22T02:00:00.000Z', deletedAt: '2026-05-22T02:00:00.000Z' }];

  assert.deepEqual(mergeCopyItems(local, remote), []);
});

test('mergeCopyItems treats missing local updatedAt as oldest', () => {
  const local = [{ id: 'copy-1', title: 'local' }];
  const remote = [{ id: 'copy-1', title: 'remote', updatedAt: '2026-05-22T01:00:00.000Z' }];

  assert.deepEqual(mergeCopyItems(local, remote), remote);
});

test('shouldUploadClipboard uploads image payloads without stable ids', () => {
  assert.equal(
    shouldUploadClipboard({ kind: 'image' }, 'image:'),
    true,
  );
});

test('isSyncPaired requires a non-empty device token', () => {
  assert.equal(isSyncPaired({ deviceToken: ' qt_token ' }), true);
  assert.equal(isSyncPaired({ deviceToken: ' ' }), false);
  assert.equal(isSyncPaired({}), false);
});

test('shouldRunAutoClipboardSync requires pairing, enabled setting, and no active request', () => {
  assert.equal(shouldRunAutoClipboardSync({ deviceToken: 'qt_token', autoClipboardSync: true }, false), true);
  assert.equal(shouldRunAutoClipboardSync({ deviceToken: 'qt_token' }, false), true);
  assert.equal(shouldRunAutoClipboardSync({ deviceToken: 'qt_token', autoClipboardSync: false }, false), false);
  assert.equal(shouldRunAutoClipboardSync({ deviceToken: 'qt_token', autoClipboardSync: true }, true), false);
  assert.equal(shouldRunAutoClipboardSync({ deviceToken: '', autoClipboardSync: true }, false), false);
});

test('copyItemSyncFailureMessage makes local save outcome clear', () => {
  assert.match(copyItemSyncFailureMessage(), /本地更改已保存/);
});

test('clipboardFingerprint scopes image identity by source', () => {
  assert.equal(
    clipboardFingerprint({ kind: 'image', sha256: 'abc' }),
    'image:sha256:abc',
  );
  assert.equal(
    clipboardFingerprint({ kind: 'image', imageId: 'copy-1' }),
    'image:id:copy-1',
  );
  assert.equal(
    clipboardFingerprint({ kind: 'image', imageDataUrl: 'data:image/png;base64,abc' }),
    'image:dataUrl:data:image/png;base64,abc',
  );
});
