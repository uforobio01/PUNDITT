import zlib from 'zlib';
import fs from 'fs';
import path from 'path';

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let j = 0; j < 8; j++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const typeBuf = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function renderIconPng(size: number, maskable: boolean): Buffer {
  const width = size;
  const height = size;
  const raw = Buffer.alloc(height * (1 + width * 4));

  const bg: [number, number, number] = [7, 11, 20]; // #070B14
  const card: [number, number, number] = [14, 21, 37]; // #0E1525
  const green: [number, number, number] = [16, 240, 122]; // #10F07A
  const border: [number, number, number] = [30, 42, 68]; // #1E2A44

  const cx = width / 2;
  const cy = height / 2;
  const outerR = size * (maskable ? 0.30 : 0.36);
  const strokeW = Math.max(2, size * (maskable ? 0.036 : 0.044));

  function hexDist(x: number, y: number): number {
    const dx = Math.abs(x - cx);
    const dy = Math.abs(y - cy);
    return Math.max(dx, dx * 0.5 + dy * 0.8660254);
  }

  for (let y = 0; y < height; y++) {
    const rowStart = y * (1 + width * 4);
    raw[rowStart] = 0; // filter none
    for (let x = 0; x < width; x++) {
      let r = bg[0];
      let g = bg[1];
      let b = bg[2];

      const hd = hexDist(x, y);
      if (hd <= outerR - strokeW / 2) {
        r = card[0];
        g = card[1];
        b = card[2];
      }
      if (Math.abs(hd - outerR) <= strokeW / 2) {
        r = green[0];
        g = green[1];
        b = green[2];
      }

      // Subtle inner pitch pulse line
      const nx = (x - cx) / outerR;
      const ny = (y - cy) / outerR;
      if (Math.abs(nx) < 0.65) {
        let targetY = 0;
        if (nx < -0.22) targetY = 0.08;
        else if (nx < -0.06) targetY = 0.08 - ((nx + 0.22) / 0.16) * 0.42;
        else if (nx < 0.12) targetY = -0.34 + ((nx + 0.06) / 0.18) * 0.72;
        else if (nx < 0.28) targetY = 0.38 - ((nx - 0.12) / 0.16) * 0.38;
        else targetY = 0.0;

        const dLine = Math.abs(ny - targetY) * outerR;
        if (dLine <= strokeW * 0.48) {
          r = green[0];
          g = green[1];
          b = green[2];
        }
      }

      // Outer subtle border on non-maskable icons
      if (!maskable) {
        const margin = Math.max(2, Math.floor(size * 0.04));
        if (
          x === margin ||
          x === width - 1 - margin ||
          y === margin ||
          y === height - 1 - margin
        ) {
          r = border[0];
          g = border[1];
          b = border[2];
        }
      }

      const idx = rowStart + 1 + x * 4;
      raw[idx] = r;
      raw[idx + 1] = g;
      raw[idx + 2] = b;
      raw[idx + 3] = 255;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const compressed = zlib.deflateSync(raw, { level: 6 });
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

const outDir = path.resolve(process.cwd(), 'public');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'pwa-192x192.png'), renderIconPng(192, false));
fs.writeFileSync(path.join(outDir, 'pwa-512x512.png'), renderIconPng(512, false));
fs.writeFileSync(path.join(outDir, 'pwa-maskable-512x512.png'), renderIconPng(512, true));
fs.writeFileSync(path.join(outDir, 'apple-touch-icon.png'), renderIconPng(180, false));
console.log('Generated PWA PNG icons successfully.');
