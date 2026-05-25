export const MAX_COPY_IMAGES = 20;
export const MAX_COPY_IMAGE_BYTES = 10 * 1024 * 1024;
export const SUPPORTED_COPY_IMAGE_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
]);

export function buildCopyPayload(item) {
  const text = String(item?.text ?? '').trim();
  const htmlParts = [];

  if (text) {
    htmlParts.push(`<div>${escapeHtml(text).replace(/\r?\n/g, '<br>')}</div>`);
  }

  for (const image of item?.images ?? []) {
    if (!image.dataUrl) continue;
    htmlParts.push(
      `<div><img src="${escapeAttribute(image.dataUrl)}" alt="${escapeAttribute(image.fileName || 'image')}" style="max-width:100%;height:auto;"></div>`,
    );
  }

  return {
    html: `<div>${htmlParts.join('')}</div>`,
    text,
    imageDataUrls: (item?.images ?? [])
      .map((image) => image.dataUrl)
      .filter(Boolean),
  };
}

export function reorderCopyItems(items, ids) {
  if (ids.length !== items.length) {
    throw new Error('reorder ids must contain the exact current copy item set');
  }

  const itemsById = new Map(items.map((item) => [item.id, item]));
  const seen = new Set();

  return ids.map((id, order) => {
    if (seen.has(id)) {
      throw new Error(`duplicate copy item id: ${id}`);
    }
    seen.add(id);

    const item = itemsById.get(id);
    if (!item) {
      throw new Error(`unknown copy item id: ${id}`);
    }

    return { ...item, order };
  });
}

export function sortCopyItems(items) {
  return [...items].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}

export function validateImageFile(file) {
  if (!SUPPORTED_COPY_IMAGE_TYPES.has(file.type)) {
    throw new Error('仅支持 png、jpg、jpeg、webp、gif 图片');
  }

  if (file.size > MAX_COPY_IMAGE_BYTES) {
    throw new Error('单张图片不能超过 10MB');
  }
}

export function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeAttribute(value) {
  return escapeHtml(value).replace(/`/g, '&#96;');
}
