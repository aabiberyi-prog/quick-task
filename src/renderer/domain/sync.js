export function mergeCopyItems(localItems, remoteItems) {
  const byId = new Map();
  for (const item of localItems) byId.set(item.id, item);
  for (const item of remoteItems) {
    const current = byId.get(item.id);
    if (!current || timestamp(item.updatedAt) >= timestamp(current.updatedAt)) {
      byId.set(item.id, item);
    }
  }
  return [...byId.values()]
    .filter((item) => !item.deletedAt)
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}

export function isSyncPaired(settings) {
  return Boolean(settings?.deviceToken?.trim());
}

export function copyItemSyncFailureMessage() {
  return '同步失败，本地更改已保存';
}

function timestamp(value) {
  const parsed = Date.parse(value ?? '');
  return Number.isNaN(parsed) ? Number.NEGATIVE_INFINITY : parsed;
}

export function clipboardFingerprint(value) {
  if (!value) return '';
  if (value.kind === 'text') return `text:${value.text ?? ''}`;
  if (value.sha256) return `image:sha256:${value.sha256}`;
  if (value.imageId) return `image:id:${value.imageId}`;
  if (value.imageDataUrl) return `image:dataUrl:${value.imageDataUrl}`;
  return '';
}

export function shouldUploadClipboard(value, lastFingerprint) {
  const fingerprint = clipboardFingerprint(value);
  return !fingerprint || fingerprint !== lastFingerprint;
}

export function shouldRunAutoClipboardSync(settings, inFlight) {
  return isSyncPaired(settings) && settings?.autoClipboardSync !== false && !inFlight;
}
