import zlib from 'node:zlib';

export interface DecodedPng {
  width: number;
  height: number;
  channels: number; // 3 (RGB) or 4 (RGBA)
  colorType: number;
  data: Buffer; // raw unfiltered row-major pixels (width * height * channels)
}

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function paethPredictor(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

export function decodePng(buffer: Buffer): DecodedPng {
  if (buffer.length < 33 || !buffer.subarray(0, 8).equals(PNG_SIGNATURE)) {
    throw new Error('Invalid PNG signature.');
  }

  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idatChunks: Buffer[] = [];

  while (offset + 12 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.subarray(offset + 4, offset + 8).toString('ascii');
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > buffer.length) break;

    const chunkData = buffer.subarray(dataStart, dataEnd);
    if (type === 'IHDR') {
      width = chunkData.readUInt32BE(0);
      height = chunkData.readUInt32BE(4);
      bitDepth = chunkData[8];
      colorType = chunkData[9];
      const interlace = chunkData[12];
      if (bitDepth !== 8 || (colorType !== 2 && colorType !== 6) || interlace !== 0) {
        throw new Error(
          `Unsupported PNG format (bitDepth=${bitDepth}, colorType=${colorType}, interlace=${interlace}).`
        );
      }
    } else if (type === 'IDAT') {
      idatChunks.push(chunkData);
    } else if (type === 'IEND') {
      break;
    }
    offset = dataEnd + 4;
  }

  if (!width || !height || idatChunks.length === 0) {
    throw new Error('Incomplete PNG image data.');
  }

  const channels = colorType === 6 ? 4 : 3;
  const inflated = zlib.inflateSync(Buffer.concat(idatChunks));
  const rowBytes = width * channels;
  const expectedMinLen = height * (1 + rowBytes);
  if (inflated.length < expectedMinLen) {
    throw new Error('Corrupt or truncated PNG IDAT payload.');
  }

  const out = Buffer.allocUnsafe(height * rowBytes);

  for (let y = 0; y < height; y++) {
    const srcRowStart = y * (1 + rowBytes);
    const filterType = inflated[srcRowStart];
    const dstRowStart = y * rowBytes;
    const prevRowStart = (y - 1) * rowBytes;

    for (let x = 0; x < rowBytes; x++) {
      const raw = inflated[srcRowStart + 1 + x];
      const left = x >= channels ? out[dstRowStart + x - channels] : 0;
      const up = y > 0 ? out[prevRowStart + x] : 0;
      const upLeft = y > 0 && x >= channels ? out[prevRowStart + x - channels] : 0;

      let recon = raw;
      if (filterType === 1) {
        recon = (raw + left) & 0xff;
      } else if (filterType === 2) {
        recon = (raw + up) & 0xff;
      } else if (filterType === 3) {
        recon = (raw + ((left + up) >> 1)) & 0xff;
      } else if (filterType === 4) {
        recon = (raw + paethPredictor(left, up, upLeft)) & 0xff;
      }
      out[dstRowStart + x] = recon;
    }
  }

  return { width, height, channels, colorType, data: out };
}

function makeChunk(type: string, data: Buffer): Buffer {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.allocUnsafe(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.allocUnsafe(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, crcInput, crcBuf]);
}

export function encodePng(
  width: number,
  height: number,
  channels: number,
  colorType: number,
  pixels: Buffer
): Buffer {
  const ihdr = Buffer.allocUnsafe(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = colorType;
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const rowBytes = width * channels;
  const filtered = Buffer.allocUnsafe(height * (1 + rowBytes));
  for (let y = 0; y < height; y++) {
    const dst = y * (1 + rowBytes);
    filtered[dst] = 0; // Filter type 0 (None)
    pixels.copy(filtered, dst + 1, y * rowBytes, (y + 1) * rowBytes);
  }

  const compressed = zlib.deflateSync(filtered, { level: 6 });
  return Buffer.concat([
    PNG_SIGNATURE,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

export interface NormalizedBox {
  ymin: number; // 0..1000
  xmin: number; // 0..1000
  ymax: number; // 0..1000
  xmax: number; // 0..1000
}

/**
 * Crops a normalized [0..1000] bounding box from a decoded PNG with safe padding
 * and returns a PNG buffer alongside actual pixel dimensions & non-blank pixel check.
 */
export function cropDecodedPngNormalized(
  decoded: DecodedPng,
  box: NormalizedBox,
  paddingNorm = 16
): { buffer: Buffer; width: number; height: number; hasVisibleInk: boolean } | null {
  const yminN = Math.max(0, Math.min(1000, Number(box.ymin) - paddingNorm));
  const xminN = Math.max(0, Math.min(1000, Number(box.xmin) - paddingNorm));
  const ymaxN = Math.max(0, Math.min(1000, Number(box.ymax) + paddingNorm));
  const xmaxN = Math.max(0, Math.min(1000, Number(box.xmax) + paddingNorm));

  if (!Number.isFinite(yminN) || !Number.isFinite(xminN) || !Number.isFinite(ymaxN) || !Number.isFinite(xmaxN)) {
    return null;
  }

  const x0 = Math.max(0, Math.min(decoded.width - 1, Math.floor((xminN / 1000) * decoded.width)));
  const y0 = Math.max(0, Math.min(decoded.height - 1, Math.floor((yminN / 1000) * decoded.height)));
  const x1 = Math.max(x0 + 1, Math.min(decoded.width, Math.ceil((xmaxN / 1000) * decoded.width)));
  const y1 = Math.max(y0 + 1, Math.min(decoded.height, Math.ceil((ymaxN / 1000) * decoded.height)));

  const cropW = x1 - x0;
  const cropH = y1 - y0;
  if (cropW < 18 || cropH < 18) {
    return null;
  }

  const ch = decoded.channels;
  const srcStride = decoded.width * ch;
  const dstStride = cropW * ch;
  const cropped = Buffer.allocUnsafe(cropH * dstStride);

  let nonWhiteCount = 0;
  const sampleStep = Math.max(1, Math.floor(cropW / 80));

  for (let row = 0; row < cropH; row++) {
    const srcStart = (y0 + row) * srcStride + x0 * ch;
    const dstStart = row * dstStride;
    decoded.data.copy(cropped, dstStart, srcStart, srcStart + dstStride);

    if (row % sampleStep === 0) {
      for (let col = 0; col < cropW; col += sampleStep) {
        const px = dstStart + col * ch;
        const r = cropped[px];
        const g = cropped[px + 1];
        const b = cropped[px + 2];
        if (r < 240 || g < 240 || b < 240) {
          nonWhiteCount++;
        }
      }
    }
  }

  const outPng = encodePng(cropW, cropH, ch, decoded.colorType, cropped);
  return {
    buffer: outPng,
    width: cropW,
    height: cropH,
    hasVisibleInk: nonWhiteCount >= 4,
  };
}
