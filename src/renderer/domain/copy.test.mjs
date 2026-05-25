import test from 'node:test';
import assert from 'node:assert/strict';

import * as copyDomain from './copy.js';

const item = {
  id: 'copy-1',
  title: 'Quote <A>',
  text: 'Line 1\nLine 2 & note',
  images: [
    {
      id: 'image-1',
      fileName: 'a.png',
      mimeType: 'image/png',
      dataUrl: 'data:image/png;base64,AAAA',
    },
    {
      id: 'image-2',
      fileName: 'b.jpg',
      mimeType: 'image/jpeg',
      dataUrl: 'data:image/jpeg;base64,BBBB',
    },
  ],
};

test('buildCopyPayload escapes body html and keeps image order', () => {
  assert.equal(typeof copyDomain.buildCopyPayload, 'function');

  const payload = copyDomain.buildCopyPayload(item);

  assert.doesNotMatch(payload.html, /Quote/);
  assert.match(payload.html, /Line 2 &amp; note/);
  assert.ok(payload.html.indexOf('data:image/png;base64,AAAA') < payload.html.indexOf('data:image/jpeg;base64,BBBB'));
  assert.equal(payload.text, 'Line 1\nLine 2 & note');
});

test('buildCopyPayload exposes image data urls for native clipboard writes', () => {
  const payload = copyDomain.buildCopyPayload(item);

  assert.deepEqual(payload.imageDataUrls, [
    'data:image/png;base64,AAAA',
    'data:image/jpeg;base64,BBBB',
  ]);
});

test('buildCopyPayload text fallback only contains body text', () => {
  const payload = copyDomain.buildCopyPayload({
    title: '<b>Internal title</b>',
    text: '<div>Body text</div>',
    images: [],
  });

  assert.equal(payload.text, '<div>Body text</div>');
  assert.doesNotMatch(payload.text, /&lt;|&gt;|<img/i);
});

test('buildCopyPayload excludes title from copied content', () => {
  const payload = copyDomain.buildCopyPayload({
    title: 'Internal title',
    text: 'Body text',
    images: [
      {
        fileName: 'example.png',
        dataUrl: 'data:image/png;base64,AAAA',
      },
    ],
  });

  assert.doesNotMatch(payload.html, /Internal title/);
  assert.match(payload.html, /Body text/);
  assert.match(payload.html, /data:image\/png;base64,AAAA/);
  assert.equal(payload.text, 'Body text');
});

test('reorderCopyItems requires exact current id set', () => {
  assert.equal(typeof copyDomain.reorderCopyItems, 'function');

  const items = [
    { id: 'a', order: 0 },
    { id: 'b', order: 1 },
    { id: 'c', order: 2 },
  ];

  assert.throws(() => copyDomain.reorderCopyItems(items, ['a', 'b', 'b']), /duplicate/i);
  assert.throws(() => copyDomain.reorderCopyItems(items, ['a', 'b']), /exact/i);
  assert.throws(() => copyDomain.reorderCopyItems(items, ['a', 'b', 'x']), /unknown/i);

  assert.deepEqual(
    copyDomain.reorderCopyItems(items, ['c', 'a', 'b']).map((entry) => [entry.id, entry.order]),
    [['c', 0], ['a', 1], ['b', 2]],
  );
});
