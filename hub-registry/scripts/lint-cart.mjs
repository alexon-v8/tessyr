#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import { pathToFileURL } from 'node:url';

export const MAX_BUNDLE_BYTES = 153600; // 150 KB

const VALID_HUBS = new Set([
  'GameHub',
  'UtilHub',
  'LabHub',
  'DrillHub',
  'PackHub',
  'BossHub',
  'SkinHub',
]);

/**
 * Recursively computes the total byte size of all files in a directory.
 * @param {string} dirPath
 * @returns {Promise<number>}
 */
async function getDirTotalBytes(dirPath) {
  let total = 0;
  const entries = await fs.readdir(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      total += await getDirTotalBytes(full);
    } else if (entry.isFile()) {
      const stat = await fs.stat(full);
      total += stat.size;
    }
  }
  return total;
}

/**
 * Validates manifest.json structure and constraints.
 * @param {unknown} manifest
 * @returns {Array<{ rule: string, severity: 'error' | 'warning', message: string, line?: number }>}
 */
function validateManifest(manifest) {
  const diagnostics = [];
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    diagnostics.push({
      rule: 'ERR_INVALID_MANIFEST',
      severity: 'error',
      message: 'manifest.json must be a JSON object.',
    });
    return diagnostics;
  }

  for (const field of ['id', 'version', 'title', 'entryHtml']) {
    if (typeof manifest[field] !== 'string' || !manifest[field].trim()) {
      diagnostics.push({
        rule: 'ERR_INVALID_MANIFEST',
        severity: 'error',
        message: `Manifest "${field}" must be a non-empty string.`,
      });
    }
  }

  if (!VALID_HUBS.has(manifest.hub)) {
    diagnostics.push({
      rule: 'ERR_INVALID_MANIFEST',
      severity: 'error',
      message: `Invalid hub "${String(manifest.hub)}".`,
    });
  }

  if (!Array.isArray(manifest.permissions)) {
    diagnostics.push({
      rule: 'ERR_INVALID_MANIFEST',
      severity: 'error',
      message: 'Manifest "permissions" must be an array.',
    });
  }

  if (
    typeof manifest.maxBundleBytes !== 'number' ||
    manifest.maxBundleBytes <= 0 ||
    manifest.maxBundleBytes > MAX_BUNDLE_BYTES
  ) {
    diagnostics.push({
      rule: 'ERR_INVALID_MANIFEST',
      severity: 'error',
      message: `maxBundleBytes must be between 1 and ${MAX_BUNDLE_BYTES}.`,
    });
  }

  if (
    !manifest.antiCheat ||
    typeof manifest.antiCheat.minSolveMs !== 'number' ||
    manifest.antiCheat.minSolveMs < 0
  ) {
    diagnostics.push({
      rule: 'ERR_INVALID_MANIFEST',
      severity: 'error',
      message: 'antiCheat.minSolveMs must be a number >= 0.',
    });
  }

  return diagnostics;
}

/**
 * Checks HTML content for external URLs, unsafe eval, CSP violations, and mastery hooks.
 * @param {string} html
 * @param {Record<string, any>} manifest
 * @returns {Array<{ rule: string, severity: 'error' | 'warning', message: string, line?: number }>}
 */
function runStaticHtmlChecks(html, manifest) {
  const diagnostics = [];
  const lines = html.split(/\r?\n/);

  for (let i = 0; i < lines.length; i++) {
    const lineNum = i + 1;
    const line = lines[i];

    // Exempt standard SVG XML namespace
    const sanitizedForXmlns = line.replace(
      /xmlns\s*=\s*["']http:\/\/www\.w3\.org\/2000\/svg["']/gi,
      '',
    );
    if (/https?:\/\//i.test(sanitizedForXmlns)) {
      diagnostics.push({
        rule: 'ERR_EXTERNAL_URL',
        severity: 'error',
        message: 'External HTTP/HTTPS URLs are forbidden in offline cartridges.',
        line: lineNum,
      });
    }

    if (/\beval\s*\(/.test(line) || /\bnew\s+Function\s*\(/.test(line)) {
      diagnostics.push({
        rule: 'ERR_UNSAFE_EVAL',
        severity: 'error',
        message: 'Dynamic code execution (eval / new Function) is forbidden.',
        line: lineNum,
      });
    }

    if (/\bdocument\.write\s*\(/.test(line)) {
      diagnostics.push({
        rule: 'ERR_CSP_UNSAFE_DOM',
        severity: 'error',
        message: 'document.write() violates CSP safety.',
        line: lineNum,
      });
    }
  }

  // Check CSP meta tag if author included one
  const cspMatches = html.matchAll(
    /<meta[^>]+http-equiv\s*=\s*["']Content-Security-Policy["'][^>]*content\s*=\s*["']([^"']*)["'][^>]*>/gi,
  );
  for (const match of cspMatches) {
    const cspContent = match[1] || '';
    if (/\bunsafe-eval\b|\*|https?:|wss?:/i.test(cspContent)) {
      diagnostics.push({
        rule: 'ERR_CSP_UNSAFE_POLICY',
        severity: 'error',
        message: 'CSP meta policy must not permit unsafe-eval, wildcards (*), or network URLs.',
      });
    }
  }

  // Check study-game mastery hook requirement
  if (
    manifest.subMode === 'study-game' &&
    !/HubSDK\.mastery\.submitAttempt\b/.test(html) &&
    !/mastery\.submitAttempt\b/.test(html)
  ) {
    diagnostics.push({
      rule: 'ERR_MISSING_MASTERY_HOOK',
      severity: 'error',
      message: 'study-game cartridges must call HubSDK.mastery.submitAttempt(...).',
    });
  }

  return diagnostics;
}

/**
 * Creates a deterministic sandboxed DOM + HubSDK mock for VM execution checks.
 */
function createDeterministicSandbox(manifest) {
  let lifecycleReadyCalled = false;

  const makeMockElement = () => {
    const ctx2d = new Proxy(
      {},
      {
        get(_t, prop) {
          if (prop === 'canvas') return { width: 600, height: 340 };
          return () => {};
        },
        set() {
          return true;
        },
      },
    );

    const el = {
      value: '34',
      textContent: '',
      innerHTML: '',
      className: '',
      width: 600,
      height: 340,
      style: {},
      addEventListener() {},
      removeEventListener() {},
      getContext() {
        return ctx2d;
      },
      setAttribute() {},
      appendChild() {},
    };
    return el;
  };

  const elements = new Map();
  const getEl = (id) => {
    if (!elements.has(id)) elements.set(id, makeMockElement());
    return elements.get(id);
  };

  const mockDocument = {
    getElementById: getEl,
    querySelector: getEl,
    querySelectorAll: () => [],
    createElement: makeMockElement,
    addEventListener() {},
    body: makeMockElement(),
    documentElement: makeMockElement(),
  };

  const mockHubSDK = {
    context: {
      nodeId: 'lint-node',
      cartridgeId: manifest.id || 'lint-cart',
      topicTag: manifest.topicTag || 'general',
      seed: 'lint-seed',
      subMode: manifest.subMode || 'study-game',
    },
    lifecycle: {
      ready() {
        lifecycleReadyCalled = true;
        return Promise.resolve({ seed: 'lint-seed' });
      },
    },
    storage: {
      get: () => Promise.resolve(null),
      set: () => Promise.resolve(),
    },
    mastery: {
      submitAttempt: () =>
        Promise.resolve({
          accepted: true,
          code: 'OK',
          message: 'Lint mock',
          unlockedNodes: [],
          nodeState: 'cleared',
          masteryLevel: 1,
        }),
    },
    telemetry: {
      recordKeyframe: () => Promise.resolve(),
    },
  };

  const deterministicMath = Object.create(Math);
  let seed = 1337;
  deterministicMath.random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const mockWindow = {
    document: mockDocument,
    HubSDK: mockHubSDK,
    addEventListener() {},
    removeEventListener() {},
    requestAnimationFrame: () => 1,
    cancelAnimationFrame() {},
    setTimeout: () => 1,
    clearTimeout() {},
    Math: deterministicMath,
    Date: { now: () => 1700000000000 },
  };
  mockWindow.window = mockWindow;
  mockWindow.self = mockWindow;

  return {
    sandbox: {
      ...mockWindow,
      console: { log() {}, warn() {}, error() {} },
      parseFloat,
      parseInt,
      Number,
      String,
      Boolean,
      Array,
      Object,
      JSON,
      Promise,
      Error,
    },
    didCallReady: () => lifecycleReadyCalled,
  };
}

/**
 * Extracts inline <script> blocks and verifies they parse and execute deterministically
 * within a strict timeout (catches syntax errors and top-level infinite loops).
 * @param {string} html
 * @param {Record<string, any>} manifest
 * @returns {{ diagnostics: Array<{ rule: string, severity: 'error' | 'warning', message: string }>, readyCalled: boolean }}
 */
function runDeterministicExecutionCheck(html, manifest) {
  const diagnostics = [];
  const scriptRegex = /<script(?![^>]*\bsrc\s*=)[^>]*>([\s\S]*?)<\/script>/gi;
  const scripts = [];
  let match;
  while ((match = scriptRegex.exec(html)) !== null) {
    if (match[1].trim()) {
      scripts.push(match[1]);
    }
  }

  if (scripts.length === 0) {
    return { diagnostics, readyCalled: false };
  }

  const { sandbox, didCallReady } = createDeterministicSandbox(manifest);
  const context = vm.createContext(sandbox);

  for (let i = 0; i < scripts.length; i++) {
    try {
      const compiled = new vm.Script(scripts[i], {
        filename: `${manifest.id || 'cartridge'}-script-${i + 1}.js`,
      });
      compiled.runInContext(context, { timeout: 1000 });
    } catch (err) {
      diagnostics.push({
        rule: 'ERR_DETERMINISTIC_EXECUTION',
        severity: 'error',
        message: `Script #${i + 1} failed deterministic execution check: ${err instanceof Error ? err.message : String(err)}`,
      });
    }
  }

  return { diagnostics, readyCalled: didCallReady() };
}

/**
 * Lints a cartridge directory containing `manifest.json` and its entry HTML file.
 * @param {string} dirPath
 */
export async function lintCartridgeDir(dirPath) {
  const resolvedDir = path.resolve(dirPath);
  const diagnostics = [];

  let manifestRaw;
  try {
    manifestRaw = await fs.readFile(path.join(resolvedDir, 'manifest.json'), 'utf8');
  } catch (err) {
    return {
      ok: false,
      dirPath: resolvedDir,
      cartridgeId: path.basename(resolvedDir),
      byteLength: 0,
      totalDirBytes: 0,
      diagnostics: [
        {
          rule: 'ERR_MISSING_MANIFEST',
          severity: 'error',
          message: `Could not read manifest.json: ${err instanceof Error ? err.message : String(err)}`,
        },
      ],
    };
  }

  let manifest;
  try {
    manifest = JSON.parse(manifestRaw);
  } catch (err) {
    return {
      ok: false,
      dirPath: resolvedDir,
      cartridgeId: path.basename(resolvedDir),
      byteLength: 0,
      totalDirBytes: 0,
      diagnostics: [
        {
          rule: 'ERR_INVALID_MANIFEST',
          severity: 'error',
          message: `manifest.json is not valid JSON: ${err instanceof Error ? err.message : String(err)}`,
        },
      ],
    };
  }

  diagnostics.push(...validateManifest(manifest));

  const totalDirBytes = await getDirTotalBytes(resolvedDir);
  if (totalDirBytes > MAX_BUNDLE_BYTES) {
    diagnostics.push({
      rule: 'ERR_BUNDLE_TOO_LARGE',
      severity: 'error',
      message: `Total cartridge directory size is ${totalDirBytes} bytes (max ${MAX_BUNDLE_BYTES} bytes).`,
    });
  }

  let entryHtml = '';
  let byteLength = 0;
  if (typeof manifest.entryHtml === 'string' && manifest.entryHtml.trim()) {
    const entryRef = manifest.entryHtml.trim();
    if (entryRef.startsWith('<')) {
      entryHtml = entryRef;
    } else {
      const entryPath = path.resolve(resolvedDir, entryRef);
      if (!entryPath.startsWith(resolvedDir + path.sep) && entryPath !== resolvedDir) {
        diagnostics.push({
          rule: 'ERR_INVALID_MANIFEST',
          severity: 'error',
          message: 'entryHtml path escapes cartridge directory.',
        });
      } else {
        try {
          entryHtml = await fs.readFile(entryPath, 'utf8');
        } catch (err) {
          diagnostics.push({
            rule: 'ERR_MISSING_ENTRY_HTML',
            severity: 'error',
            message: `Could not read entryHtml "${entryRef}": ${err instanceof Error ? err.message : String(err)}`,
          });
        }
      }
    }
  }

  if (entryHtml) {
    byteLength = Buffer.byteLength(entryHtml, 'utf8');
    if (byteLength > MAX_BUNDLE_BYTES) {
      diagnostics.push({
        rule: 'ERR_BUNDLE_TOO_LARGE',
        severity: 'error',
        message: `entryHtml is ${byteLength} bytes (max ${MAX_BUNDLE_BYTES} bytes).`,
      });
    }
    if (typeof manifest.maxBundleBytes === 'number' && byteLength > manifest.maxBundleBytes) {
      diagnostics.push({
        rule: 'ERR_BUNDLE_TOO_LARGE',
        severity: 'error',
        message: `entryHtml (${byteLength} bytes) exceeds manifest.maxBundleBytes (${manifest.maxBundleBytes} bytes).`,
      });
    }

    diagnostics.push(...runStaticHtmlChecks(entryHtml, manifest));
    const execResult = runDeterministicExecutionCheck(entryHtml, manifest);
    diagnostics.push(...execResult.diagnostics);
  }

  const ok = diagnostics.every((d) => d.severity !== 'error');
  return {
    ok,
    dirPath: resolvedDir,
    cartridgeId: typeof manifest.id === 'string' ? manifest.id : path.basename(resolvedDir),
    byteLength,
    totalDirBytes,
    diagnostics,
  };
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length === 0) {
    console.error('Usage: node scripts/lint-cart.mjs <cartridge-dir> [...]');
    process.exit(1);
  }

  let allOk = true;
  for (const target of args) {
    const report = await lintCartridgeDir(target);
    if (report.ok) {
      console.log(`PASS ${report.cartridgeId} (${report.byteLength} bytes, dir ${report.totalDirBytes} bytes)`);
    } else {
      allOk = false;
      console.error(`FAIL ${report.cartridgeId}:`);
      for (const d of report.diagnostics) {
        const loc = d.line ? `:${d.line}` : '';
        console.error(`  [${d.rule}]${loc} ${d.message}`);
      }
    }
  }

  process.exit(allOk ? 0 : 1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
