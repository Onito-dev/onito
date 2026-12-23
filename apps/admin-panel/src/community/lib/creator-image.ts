export async function prepareCreatorImage(file: File, maxLength = 200000) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 10 * 1024 * 1024) {
    throw Error('فرمت یا حجم فایل تصویر معتبر نیست.');
  }
  const bitmap = await createImageBitmap(file).catch(() => { throw Error('فایل تصویر قابل خواندن نیست.'); });
  try {
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw Error('آماده‌سازی تصویر ممکن نشد.');
    for (const quality of [.82, .65, .5, .4]) {
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const result = canvas.toDataURL('image/webp', quality);
      if (!result.startsWith('data:image/webp;')) break;
      if (result.length <= maxLength) return result;
      canvas.width = Math.max(1, Math.round(canvas.width * .8));
      canvas.height = Math.max(1, Math.round(canvas.height * .8));
    }
    throw Error('آماده‌سازی تصویر ممکن نشد. تصویر کوچک‌تری انتخاب کن.');
  } finally {
    bitmap.close();
  }
}
