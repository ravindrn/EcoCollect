export const MAX_PHOTOS = 3;
const MAX_SOURCE_BYTES = 15 * 1024 * 1024;
const MAX_PREPARED_BYTES = 4 * 1024 * 1024;
const MAX_EDGE = 1024;

// The browser decodes the original (JPEG/PNG/WebP), flattens it onto a white
// canvas, removes original metadata, and exports a small PNG for server re-validation.
export async function prepareBinPhoto(file: File): Promise<File> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('Choose a JPG, PNG or WebP photo.');
  }
  if (file.size < 1 || file.size > MAX_SOURCE_BYTES) {
    throw new Error('Choose a photo smaller than 15 MB.');
  }
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('This photo could not be opened.'));
      image.src = url;
    });
    const width = image.naturalWidth, height = image.naturalHeight;
    if (!width || !height || width * height > 50_000_000) throw new Error('Choose a smaller image.');
    const scale = Math.min(1, MAX_EDGE / Math.max(width, height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new Error('Photo preparation is unavailable in this browser.');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(
      value => value ? resolve(value) : reject(new Error('Could not prepare photo.')), 'image/png',
    ));
    if (blob.type !== 'image/png' || blob.size < 1 || blob.size > MAX_PREPARED_BYTES) {
      throw new Error('Prepared photo is too large. Choose a smaller image.');
    }
    // Never transmit the citizen's original filename.
    return new File([blob], 'bin-evidence.png', { type: 'image/png' });
  } finally { URL.revokeObjectURL(url); }
}
