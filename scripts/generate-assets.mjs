import { mkdir, writeFile, copyFile } from "node:fs/promises";
import { deflateSync } from "node:zlib";

const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

async function main() {
  await mkdir("src/icons", { recursive: true });
  await mkdir("dist/icons", { recursive: true });
  await mkdir("site", { recursive: true });
  await mkdir("chrome-store/assets/screenshots", { recursive: true });
  await mkdir("chrome-store/assets", { recursive: true });

  for (const size of [16, 32, 48, 128]) {
    const icon = makeIcon(size);
    await writeFile(`src/icons/icon${size}.png`, icon);
    await writeFile(`dist/icons/icon${size}.png`, icon);
  }
  await writeFile("src/icons/logo.png", makeIcon(512));
  await writeFile("dist/icons/logo.png", makeIcon(512));
  await copyFile("src/icons/icon128.png", "site/icon128.png");

  await writeFile("chrome-store/assets/promo-small-440x280.png", makePromo(440, 280, "Pause the purchase", "Keep the choice"));
  await writeFile("chrome-store/assets/promo-marquee-1400x560.png", makePromo(1400, 560, "ImpulseVault", "A private cooling-off Vault before checkout"));
  const screenshots = [
    ["01-onboarding-1280x800.png", "Create a pause before you purchase", "24 hours · Standard · Local-only"],
    ["02-popup-1280x800.png", "Popup controls", "Manual vaulting and current-site controls"],
    ["03-interception-modal-1280x800.png", "Purchase paused", "Checkout is stored in your Vault"],
    ["04-dashboard-1280x800.png", "Vault Dashboard", "Locked, unlocked, abandoned, and continued items"],
    ["05-settings-data-1280x800.png", "Settings and data controls", "Export, import, delete, and supported sites"]
  ];
  for (const [name, title, subtitle] of screenshots) {
    await writeFile(`chrome-store/assets/screenshots/${name}`, makeScreenshot(1280, 800, title, subtitle));
  }
}

function makeIcon(size) {
  return png(size, size, (x, y) => {
    const cx = size / 2;
    const cy = size / 2;
    const dx = x - cx;
    const dy = y - cy;
    const dist = Math.sqrt(dx * dx + dy * dy);
    const bg = mix([21, 88, 255], [82, 45, 219], y / size);
    let color = dist < size * 0.46 ? bg : [0, 0, 0, 0];
    const shackleOuter = Math.abs(dx) < size * 0.2 && y > size * 0.2 && y < size * 0.5;
    const shackleInner = Math.abs(dx) < size * 0.1 && y > size * 0.3 && y < size * 0.5;
    const body = Math.abs(dx) < size * 0.25 && y > size * 0.42 && y < size * 0.75;
    const keyhole = dist < size * 0.055 || (Math.abs(dx) < size * 0.025 && y > size * 0.57 && y < size * 0.68);
    if ((shackleOuter && !shackleInner) || body) color = [246, 249, 255, 255];
    if (keyhole) color = [21, 88, 255, 255];
    return color;
  });
}

function makePromo(width, height, title, subtitle) {
  return png(width, height, (x, y) => {
    const base = mix([247, 250, 255], [232, 240, 255], y / height);
    const glow = Math.max(0, 1 - Math.hypot(x - width * 0.78, y - height * 0.42) / (width * 0.35));
    const color = mix(base, [21, 88, 255], glow * 0.18);
    if (x > width * 0.64 && x < width * 0.9 && y > height * 0.22 && y < height * 0.78) return mix(color, [21, 88, 255], 0.22);
    return color;
  }, [{ text: title, x: 44, y: Math.round(height * 0.36), size: Math.max(28, Math.round(width / 18)), color: [6, 23, 64, 255] }, { text: subtitle, x: 46, y: Math.round(height * 0.54), size: Math.max(15, Math.round(width / 42)), color: [83, 96, 128, 255] }]);
}

function makeScreenshot(width, height, title, subtitle) {
  return png(width, height, (x, y) => {
    if (y < 72) return [238, 243, 250, 255];
    if (x < 285 && y > 72) return [249, 251, 255, 255];
    const grid = (Math.floor(x / 40) + Math.floor(y / 40)) % 2 ? 250 : 247;
    return [grid, grid + 2, 255, 255];
  }, [
    { text: "ImpulseVault", x: 54, y: 145, size: 29, color: [6, 23, 64, 255] },
    { text: title, x: 340, y: 155, size: 34, color: [6, 23, 64, 255] },
    { text: subtitle, x: 342, y: 202, size: 18, color: [83, 96, 128, 255] },
    { text: "$492", x: 380, y: 310, size: 42, color: [20, 154, 69, 255] },
    { text: "$213", x: 610, y: 310, size: 42, color: [21, 88, 255, 255] },
    { text: "3", x: 850, y: 310, size: 42, color: [90, 45, 219, 255] }
  ]);
}

function png(width, height, painter, text = []) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    const row = y * (width * 4 + 1);
    raw[row] = 0;
    for (let x = 0; x < width; x++) {
      const [r, g, b, a = 255] = painter(x, y);
      const i = row + 1 + x * 4;
      raw[i] = r; raw[i + 1] = g; raw[i + 2] = b; raw[i + 3] = a;
    }
  }
  drawText(raw, width, height, text);
  return Buffer.concat([pngSignature, chunk("IHDR", ihdr(width, height)), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

function drawText(raw, width, height, runs) {
  for (const run of runs) {
    const scale = Math.max(2, Math.round(run.size / 10));
    let cursor = run.x;
    for (const char of run.text.toUpperCase()) {
      const glyph = font[char] ?? font[" "];
      for (let gy = 0; gy < glyph.length; gy++) {
        for (let gx = 0; gx < glyph[gy].length; gx++) {
          if (glyph[gy][gx] !== "1") continue;
          rect(raw, width, height, cursor + gx * scale, run.y + gy * scale, scale, scale, run.color);
        }
      }
      cursor += (glyph[0].length + 1) * scale;
    }
  }
}

function rect(raw, width, height, x, y, w, h, color) {
  for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) {
    if (xx < 0 || yy < 0 || xx >= width || yy >= height) continue;
    const i = yy * (width * 4 + 1) + 1 + xx * 4;
    raw[i] = color[0]; raw[i + 1] = color[1]; raw[i + 2] = color[2]; raw[i + 3] = color[3];
  }
}

function ihdr(width, height) {
  const buf = Buffer.alloc(13);
  buf.writeUInt32BE(width, 0);
  buf.writeUInt32BE(height, 4);
  buf[8] = 8; buf[9] = 6; buf[10] = 0; buf[11] = 0; buf[12] = 0;
  return buf;
}

function chunk(type, data) {
  const name = Buffer.from(type);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([name, data])));
  return Buffer.concat([length, name, data, crc]);
}

function crc32(buf) {
  let crc = -1;
  for (const byte of buf) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ -1) >>> 0;
}

function mix(a, b, t) {
  const clamped = Math.max(0, Math.min(1, t));
  return [0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * clamped)).concat(255);
}

const font = {
  " ": ["000", "000", "000", "000", "000", "000", "000"],
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  C: ["01111", "10000", "10000", "10000", "10000", "10000", "01111"],
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  G: ["01111", "10000", "10000", "10111", "10001", "10001", "01111"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["111", "010", "010", "010", "010", "010", "111"],
  J: ["00111", "00010", "00010", "00010", "10010", "10010", "01100"],
  K: ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  Q: ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  V: ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
  W: ["10001", "10001", "10001", "10101", "10101", "10101", "01010"],
  X: ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
  Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
  Z: ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
  "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  "1": ["010", "110", "010", "010", "010", "010", "111"],
  "2": ["01110", "10001", "00001", "00010", "00100", "01000", "11111"],
  "3": ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
  "4": ["10010", "10010", "10010", "11111", "00010", "00010", "00010"],
  "5": ["11111", "10000", "10000", "11110", "00001", "00001", "11110"],
  "6": ["01111", "10000", "10000", "11110", "10001", "10001", "01110"],
  "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  "9": ["01110", "10001", "10001", "01111", "00001", "00001", "11110"],
  ".": ["0", "0", "0", "0", "0", "0", "1"],
  "$": ["01110", "10100", "10100", "01110", "00101", "00101", "01110"],
  "·": ["0", "0", "1", "0", "0", "0", "0"]
};

await main();
