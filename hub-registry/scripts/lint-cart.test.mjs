import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { lintCartridgeDir } from './lint-cart.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REGISTRY_ROOT = path.resolve(__dirname, '..');

async function makeTempCartridge(manifest, html) {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'tessyr-lint-test-'));
  await fs.writeFile(path.join(tmpDir, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');
  await fs.writeFile(path.join(tmpDir, manifest.entryHtml || 'index.html'), html, 'utf8');
  return tmpDir;
}

const BASE_MANIFEST = {
  id: 'test.sample-cart',
  version: '1.0.0',
  title: 'Sample Cartridge',
  hub: 'GameHub',
  subMode: 'study-game',
  topicTag: 'physics:kinematics',
  permissions: ['lifecycle', 'mastery'],
  maxBundleBytes: 51200,
  antiCheat: { minSolveMs: 1000 },
  entryHtml: 'index.html',
};

test('valid cartridge (devteam.vector-breach) passes lintCartridgeDir', async () => {
  const targetDir = path.join(REGISTRY_ROOT, 'cartridges', 'GameHub', 'devteam.vector-breach');
  const report = await lintCartridgeDir(targetDir);

  assert.equal(report.ok, true, `Expected PASS, got diagnostics: ${JSON.stringify(report.diagnostics)}`);
  assert.equal(report.cartridgeId, 'devteam.vector-breach');
  assert.equal(report.diagnostics.length, 0);
  assert.ok(report.byteLength > 0);
  assert.ok(report.totalDirBytes <= 153600);
});

test('cartridge with external CDN <script src="https://..."> fails automatically', async () => {
  const html = `<!DOCTYPE html>
<html>
<head><title>CDN Bad</title></head>
<body>
  <script src="https://cdn.example.com/lib.js"></script>
  <script>
    if (window.HubSDK) {
      window.HubSDK.lifecycle.ready();
      window.HubSDK.mastery.submitAttempt({ promptHash: 'x', elapsedMs: 1500, difficulty: 1, score: 1 });
    }
  </script>
</body>
</html>`;
  const tmpDir = await makeTempCartridge({ ...BASE_MANIFEST, id: 'test.external-cdn' }, html);
  try {
    const report = await lintCartridgeDir(tmpDir);
    assert.equal(report.ok, false);
    assert.ok(
      report.diagnostics.some((d) => d.rule === 'ERR_EXTERNAL_URL'),
      `Expected ERR_EXTERNAL_URL, got: ${JSON.stringify(report.diagnostics)}`,
    );
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('study-game cartridge missing mastery.submitAttempt hook fails automatically', async () => {
  const html = `<!DOCTYPE html>
<html>
<head><title>No Mastery</title></head>
<body>
  <script>
    if (window.HubSDK && window.HubSDK.lifecycle) {
      window.HubSDK.lifecycle.ready();
    }
  </script>
</body>
</html>`;
  const tmpDir = await makeTempCartridge({ ...BASE_MANIFEST, id: 'test.missing-mastery' }, html);
  try {
    const report = await lintCartridgeDir(tmpDir);
    assert.equal(report.ok, false);
    assert.ok(
      report.diagnostics.some((d) => d.rule === 'ERR_MISSING_MASTERY_HOOK'),
      `Expected ERR_MISSING_MASTERY_HOOK, got: ${JSON.stringify(report.diagnostics)}`,
    );
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('cartridge using eval() or new Function() fails with ERR_UNSAFE_EVAL', async () => {
  const html = `<!DOCTYPE html>
<html>
<head><title>Unsafe Eval</title></head>
<body>
  <script>
    const fn = eval('1 + 1');
    if (window.HubSDK) window.HubSDK.mastery.submitAttempt({});
  </script>
</body>
</html>`;
  const tmpDir = await makeTempCartridge({ ...BASE_MANIFEST, id: 'test.unsafe-eval' }, html);
  try {
    const report = await lintCartridgeDir(tmpDir);
    assert.equal(report.ok, false);
    assert.ok(
      report.diagnostics.some((d) => d.rule === 'ERR_UNSAFE_EVAL'),
      `Expected ERR_UNSAFE_EVAL, got: ${JSON.stringify(report.diagnostics)}`,
    );
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});
