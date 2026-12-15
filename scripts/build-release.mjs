#!/usr/bin/env node
import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, copyFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const rootDir = resolve(import.meta.dirname, '..');
const tauriDir = join(rootDir, 'src-tauri');
const logoPath = join(tauriDir, 'icons', 'tessyr_logo.svg');
const confPath = join(tauriDir, 'tauri.conf.json');
const distReleaseDir = join(rootDir, 'release');

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const targetIdx = args.indexOf('--target');
const target = targetIdx !== -1 ? args[targetIdx + 1] : 'msi';

if (!['msi', 'apk', 'all'].includes(target)) {
  console.error(`Unsupported --target "${target}". Use "msi", "apk", or "all".`);
  process.exit(1);
}

function verifyPreconditions() {
  if (!existsSync(logoPath)) {
    throw new Error(`Missing logo asset: ${logoPath}`);
  }
  const svg = readFileSync(logoPath, 'utf8');
  if (!svg.includes('<svg')) {
    throw new Error('tessyr_logo.svg is not a valid SVG document');
  }

  if (!existsSync(confPath)) {
    throw new Error(`Missing Tauri config: ${confPath}`);
  }
  const conf = JSON.parse(readFileSync(confPath, 'utf8'));
  if (conf.productName !== 'Tessyr' || conf.identifier !== 'com.tessyr.app') {
    throw new Error('tauri.conf.json productName/identifier mismatch');
  }
  if (!conf.bundle?.windows?.wix) {
    throw new Error('tauri.conf.json missing bundle.windows.wix metadata');
  }
  if (!conf.bundle?.android?.minSdkVersion) {
    throw new Error('tauri.conf.json missing bundle.android.minSdkVersion metadata');
  }

  console.log('[build-release] Preconditions verified:');
  console.log(`  - Logo: ${logoPath}`);
  console.log(`  - Config: ${confPath} (product=${conf.productName}, version=${conf.version})`);
  console.log(`  - Target: ${target}${dryRun ? ' (dry-run)' : ''}`);
}

function run(cmd, cwd = rootDir) {
  console.log(`[build-release] > ${cmd}`);
  execSync(cmd, { cwd, stdio: 'inherit' });
}

try {
  verifyPreconditions();

  if (dryRun) {
    run('npm run build', rootDir);
    console.log('[build-release] Dry-run succeeded cleanly.');
    process.exit(0);
  }

  mkdirSync(distReleaseDir, { recursive: true });
  run('npm run build', rootDir);

  if (target === 'msi' || target === 'all') {
    run('npx tauri build --bundles msi', rootDir);
    const msiSrc = join(tauriDir, 'target', 'release', 'bundle', 'msi', 'Tessyr_0.1.0_x64_en-US.msi');
    const msiDst = join(distReleaseDir, 'tessyr-v1.0-x64.msi');
    if (existsSync(msiSrc)) {
      copyFileSync(msiSrc, msiDst);
      console.log(`[build-release] Packaged ${msiDst}`);
    }
  }

  if (target === 'apk' || target === 'all') {
    run('npx tauri android build --apk --target aarch64', rootDir);
    const apkSrc = join(
      tauriDir,
      'gen',
      'android',
      'app',
      'build',
      'outputs',
      'apk',
      'universal',
      'release',
      'app-universal-release.apk'
    );
    const apkDst = join(distReleaseDir, 'tessyr-v1.0-arm64.apk');
    if (existsSync(apkSrc)) {
      copyFileSync(apkSrc, apkDst);
      console.log(`[build-release] Packaged ${apkDst} (arm64-v8a)`);
    }
  }
} catch (err) {
  console.error('[build-release] Failed:', err instanceof Error ? err.message : err);
  process.exit(1);
}
