import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ICONS_DIR = path.resolve(__dirname, '../src-tauri/icons');
const SVG_PATH = path.join(ICONS_DIR, 'tessyr_logo.svg');

const BROWSER_CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
];

function findBrowser() {
  for (const candidate of BROWSER_CANDIDATES) {
    if (existsSync(candidate)) return candidate;
  }
  throw new Error(
    `No Chromium browser found. Checked:\n${BROWSER_CANDIDATES.map((p) => `  - ${p}`).join('\n')}`
  );
}

function setSvgDimensions(svgText, size) {
  return svgText.replace(/<svg\b([^>]*)>/i, (_match, attrs) => {
    const cleaned = attrs
      .replace(/\bwidth\s*=\s*["'][^"']*["']/gi, '')
      .replace(/\bheight\s*=\s*["'][^"']*["']/gi, '')
      .trim();
    return `<svg ${cleaned} width="${size}" height="${size}">`;
  });
}

async function launchBrowser(executablePath, userDataDir) {
  const args = [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--disable-extensions',
    '--disable-background-networking',
    '--mute-audio',
    '--remote-debugging-port=0',
    `--user-data-dir=${userDataDir}`,
    'about:blank',
  ];

  const proc = spawn(executablePath, args, {
    stdio: ['ignore', 'ignore', 'pipe'],
  });

  const wsUrl = await new Promise((resolve, reject) => {
    let settled = false;
    let stderrBuf = '';

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        reject(new Error(`Timed out waiting for DevTools URL.\nStderr:\n${stderrBuf}`));
      }
    }, 15000);

    proc.once('error', (err) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(err);
      }
    });

    proc.once('exit', (code, signal) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(new Error(`Browser exited early (code=${code}, signal=${signal}).\nStderr:\n${stderrBuf}`));
      }
    });

    proc.stderr.on('data', (chunk) => {
      stderrBuf += chunk.toString('utf8');
      const match = stderrBuf.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (match && !settled) {
        settled = true;
        clearTimeout(timer);
        resolve(match[1]);
      }
    });
  });

  return { proc, wsUrl };
}

class CdpClient {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 1;
    this.pending = new Map();

    ws.addEventListener('message', (event) => {
      const msg = JSON.parse(String(event.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) {
          reject(new Error(`CDP error ${msg.error.code}: ${msg.error.message}`));
        } else {
          resolve(msg.result);
        }
      }
    });

    ws.addEventListener('close', () => {
      for (const { reject } of this.pending.values()) {
        reject(new Error('CDP WebSocket closed'));
      }
      this.pending.clear();
    });
  }

  static async connect(url) {
    const ws = new WebSocket(url);
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', () => resolve(), { once: true });
      ws.addEventListener('error', (err) => reject(err.error ?? new Error('WebSocket error')), {
        once: true,
      });
    });
    return new CdpClient(ws);
  }

  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  close() {
    this.ws.close();
  }
}

async function getPageWsUrl(browserWsUrl) {
  const parsed = new URL(browserWsUrl);
  const res = await fetch(`http://${parsed.host}/json/list`);
  if (!res.ok) throw new Error(`Failed to query /json/list: ${res.status}`);
  const targets = await res.json();
  const page = targets.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
  if (!page) {
    const newRes = await fetch(`http://${parsed.host}/json/new?about:blank`, { method: 'PUT' });
    if (!newRes.ok) throw new Error(`Failed to create target: ${newRes.status}`);
    const created = await newRes.json();
    return created.webSocketDebuggerUrl;
  }
  return page.webSocketDebuggerUrl;
}

async function renderSvgToPng(cdp, svgText, size) {
  const sizedSvg = setSvgDimensions(svgText, size);
  const dataUrl = `data:image/svg+xml;base64,${Buffer.from(sizedSvg, 'utf8').toString('base64')}`;

  const expression = `(async () => {
    const img = new Image();
    img.src = ${JSON.stringify(dataUrl)};
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = ${size};
    canvas.height = ${size};
    const ctx = canvas.getContext('2d', { alpha: true });
    ctx.clearRect(0, 0, ${size}, ${size});
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, ${size}, ${size});
    return canvas.toDataURL('image/png');
  })()`;

  const result = await cdp.send('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true,
  });

  if (result.exceptionDetails) {
    throw new Error(
      `SVG render failed at ${size}x${size}: ${result.exceptionDetails.text ?? 'unknown error'}`
    );
  }

  const pngDataUrl = result.result?.value;
  if (typeof pngDataUrl !== 'string' || !pngDataUrl.startsWith('data:image/png;base64,')) {
    throw new Error(`Unexpected render output for ${size}x${size}`);
  }

  return Buffer.from(pngDataUrl.slice('data:image/png;base64,'.length), 'base64');
}

function buildIco(frames) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // image type: 1 = icon
  header.writeUInt16LE(frames.length, 4);

  const dirEntries = [];
  let offset = 6 + 16 * frames.length;

  for (const { size, buffer } of frames) {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(size >= 256 ? 0 : size, 0); // width (0 means 256)
    entry.writeUInt8(size >= 256 ? 0 : size, 1); // height (0 means 256)
    entry.writeUInt8(0, 2); // color palette count
    entry.writeUInt8(0, 3); // reserved
    entry.writeUInt16LE(1, 4); // color planes
    entry.writeUInt16LE(32, 6); // bits per pixel
    entry.writeUInt32LE(buffer.length, 8); // size of image data
    entry.writeUInt32LE(offset, 12); // offset of image data
    dirEntries.push(entry);
    offset += buffer.length;
  }

  return Buffer.concat([header, ...dirEntries, ...frames.map((f) => f.buffer)]);
}

function assertValidPng(buf, expectedSize, label) {
  const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (buf.length < 24 || !buf.subarray(0, 8).equals(pngSig)) {
    throw new Error(`${label}: invalid PNG signature`);
  }
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  if (width !== expectedSize || height !== expectedSize) {
    throw new Error(`${label}: expected ${expectedSize}x${expectedSize}, got ${width}x${height}`);
  }
}

async function main() {
  const browserPath = findBrowser();
  const svgText = await fs.readFile(SVG_PATH, 'utf8');
  const userDataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'tessyr-icons-'));

  let proc;
  let cdp;

  try {
    console.log(`Using browser: ${browserPath}`);
    const launched = await launchBrowser(browserPath, userDataDir);
    proc = launched.proc;

    const pageWsUrl = await getPageWsUrl(launched.wsUrl);
    cdp = await CdpClient.connect(pageWsUrl);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');

    const png32 = await renderSvgToPng(cdp, svgText, 32);
    const png128 = await renderSvgToPng(cdp, svgText, 128);
    const png256 = await renderSvgToPng(cdp, svgText, 256);

    assertValidPng(png32, 32, '32x32.png');
    assertValidPng(png128, 128, '128x128.png');
    assertValidPng(png256, 256, '128x128@2x.png / icon.png');

    const ico = buildIco([
      { size: 32, buffer: png32 },
      { size: 128, buffer: png128 },
      { size: 256, buffer: png256 },
    ]);

    const outputs = [
      ['32x32.png', png32],
      ['128x128.png', png128],
      ['128x128@2x.png', png256],
      ['icon.png', png256],
      ['icon.ico', ico],
    ];

    await fs.mkdir(ICONS_DIR, { recursive: true });
    for (const [name, buf] of outputs) {
      const target = path.join(ICONS_DIR, name);
      await fs.writeFile(target, buf);
      console.log(`Wrote ${name} (${buf.length} bytes)`);
    }
  } finally {
    if (cdp) {
      try {
        cdp.close();
      } catch {
        // ignore
      }
    }
    if (proc && proc.exitCode === null) {
      proc.kill();
      await new Promise((resolve) => {
        const t = setTimeout(resolve, 2000);
        proc.once('exit', () => {
          clearTimeout(t);
          resolve();
        });
      });
    }
    await fs.rm(userDataDir, { recursive: true, force: true }).catch(() => {});
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
