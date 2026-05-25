export function mergeCopyItems(localItems, remoteItems) {
  const byId = new Map();
  for (const item of localItems) byId.set(item.id, item);
  for (const item of remoteItems) {
    const current = byId.get(item.id);
    if (!current || String(item.updatedAt) >= String(current.updatedAt)) {
      byId.set(item.id, item);
    }
  }
  return [...byId.values()]
    .filter((item) => !item.deletedAt)
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}

export function clipboardFingerprint(value) {
  if (!value) return '';
  if (value.kind === 'text') return `text:${value.text ?? ''}`;
  return `image:${value.sha256 ?? value.imageId ?? ''}`;
}

export function shouldUploadClipboard(value, lastFingerprint) {
  return clipboardFingerprint(value) !== lastFingerprint;
}
