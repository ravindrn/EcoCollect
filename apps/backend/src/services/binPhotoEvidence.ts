import { createRequire } from 'node:module';
import { inflateSync } from 'node:zlib';
import { HttpError } from '../middleware/error.js';

// pngjs 5.0.0 is already pinned in the QR dependency tree. We declare it directly.
// Only this small, typed surface of its CommonJS interface is used.
type DecodedPng = { width: number; height: number; data: Buffer };
const require = createRequire(import.meta.url);
const { PNG } = require('pngjs') as {
  PNG: { sync: {
    read(input: Buffer, options: { checkCRC: boolean }): DecodedPng;
    write(input: DecodedPng, options: { colorType: number; inputColorType: number; deflateLevel: number }): Buffer;
  } };
};

export const MAX_BIN_PHOTOS = 3;
export const MAX_PHOTO_BYTES = 4 * 1024 * 1024;
export const MAX_STORED_PHOTO_BYTES = 5 * 1024 * 1024;
export const MAX_PHOTO_EDGE = 1024;

const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function invalidPhoto() {
  return new HttpError(400, 'Invalid photo. Choose a JPG, PNG or WebP image using the reporting form.', 'INVALID_BIN_PHOTO');
}

// The web form decodes source pictures and exports a non-interlaced RGB/RGBA PNG.
// Explicitly allow only the expected bounded structure, discard ancillary metadata,
// bound inflated bytes, decode RGB(A) pixels and re-encode a new PNG.
export function normalizeBinPhoto(input: Buffer) {
  if (input.length < 45 || input.length > MAX_PHOTO_BYTES || !input.subarray(0, 8).equals(signature)) {
    throw invalidPhoto();
  }
  let width = 0, height = 0, channels = 0, offset = 8;
  let ended = false, sawData = false, dataFinished = false;
  const cleanChunks: Buffer[] = [signature];
  const compressed: Buffer[] = [];
  let count = 0;
  try {
    while (offset + 12 <= input.length) {
      if (++count > 512) throw invalidPhoto();
      const len = input.readUInt32BE(offset);
      const type = input.toString('ascii', offset + 4, offset + 8);
      const end = offset + 12 + len;
      if (end > input.length || !/^[A-Za-z]{4}$/.test(type)) throw invalidPhoto();
      const data = input.subarray(offset + 8, offset + 8 + len);
      const chunk = input.subarray(offset, end);
      if (count === 1 && type !== 'IHDR') throw invalidPhoto();
      if (type === 'IHDR') {
        if (count !== 1 || len !== 13) throw invalidPhoto();
        width = data.readUInt32BE(0); height = data.readUInt32BE(4);
        const color = data[9];
        if (width < 1 || height < 1 || width > MAX_PHOTO_EDGE || height > MAX_PHOTO_EDGE ||
          data[8] !== 8 || (color !== 2 && color !== 6) || data[10] !== 0 || data[11] !== 0 || data[12] !== 0) throw invalidPhoto();
        channels = color === 2 ? 3 : 4;
        cleanChunks.push(chunk);
      } else if (type === 'IDAT') {
        if (dataFinished || !channels) throw invalidPhoto();
        sawData = true; compressed.push(data); cleanChunks.push(chunk);
      } else if (type === 'IEND') {
        if (len !== 0 || !sawData || end !== input.length) throw invalidPhoto();
        cleanChunks.push(chunk); ended = true; offset = end; break;
      } else {
        // Unknown critical chunks are rejected; ancillary chunks (EXIF, text,
        // ICC, GPS metadata, etc.) are never passed into the decoder or retained.
        if (!(input[offset + 4]! & 0x20)) throw invalidPhoto();
        if (sawData) dataFinished = true;
      }
      offset = end;
    }
    if (!ended || offset !== input.length || !sawData) throw invalidPhoto();
    const expectedSize = (width * channels + 1) * height;
    const inflated = inflateSync(Buffer.concat(compressed), { maxOutputLength: expectedSize });
    if (inflated.length !== expectedSize) throw invalidPhoto();
    const decoded = PNG.sync.read(Buffer.concat(cleanChunks), { checkCRC: true });
    if (decoded.width !== width || decoded.height !== height || decoded.data.length !== width * height * 4) throw invalidPhoto();
    const normalized = PNG.sync.write({ width, height, data: decoded.data }, {
      colorType: 6, inputColorType: 6, deflateLevel: 3,
    });
    if (!normalized.length || normalized.length > MAX_STORED_PHOTO_BYTES) throw invalidPhoto();
    return { width, height, byteSize: normalized.length, content: new Uint8Array(normalized) };
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw invalidPhoto();
  }
}
