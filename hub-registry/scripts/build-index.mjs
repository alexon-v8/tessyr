#!/usr/bin/env node
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_REGISTRY_ROOT = path.resolve(__dirname, '..');

/**
 * Scans `cartridges/<hub>/<id>/`, computes SHA-256 hex checksums of
 * `entryHtml` + `manifest.json`, and writes minified `index.min.json`.
 * @param {string} [registryRoot]
 */
export async function buildIndex(registryRoot = DEFAULT_REGISTRY_ROOT) {
  const cartridgesDir = path.join(registryRoot, 'cartridges');
  const entries = [];

  let hubDirs = [];
  try {
    hubDirs = await fs.readdir(cartridgesDir, { withFileTypes: true });
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      hubDirs = [];
    } else {
      throw err;
    }
  }

  for (const hubDirent of hubDirs) {
    if (!hubDirent.isDirectory()) continue;
    const hubName = hubDirent.name;
    const hubPath = path.join(cartridgesDir, hubName);
    const cartDirs = await fs.readdir(hubPath, { withFileTypes: true });

    for (const cartDirent of cartDirs) {
      if (!cartDirent.isDirectory()) continue;
      const cartDirName = cartDirent.name;
      const cartPath = path.join(hubPath, cartDirName);
      const manifestPath = path.join(cartPath, 'manifest.json');

      let manifestRaw;
      try {
        manifestRaw = await fs.readFile(manifestPath, 'utf8');
      } catch {
        continue;
      }

      const manifest = JSON.parse(manifestRaw);
      const entryRel =
        typeof manifest.entryHtml === 'string' && !manifest.entryHtml.trim().startsWith('<')
          ? manifest.entryHtml.trim()
          : 'index.html';
      const entryPath = path.join(cartPath, entryRel);
      const entryHtmlRaw = await fs.readFile(entryPath, 'utf8');

      const sha256 = crypto
        .createHash('sha256')
        .update(entryHtmlRaw, 'utf8')
        .update(manifestRaw, 'utf8')
        .digest('hex');

      const byteLength = Buffer.byteLength(entryHtmlRaw, 'utf8');
      const downloadUrl = ['cartridges', hubName, cartDirName, entryRel]
        .join('/')
        .replace(/\\/g, '/');

      entries.push({
        id: manifest.id,
        version: manifest.version,
        title: manifest.title,
        hub: manifest.hub,
        ...(manifest.subMode ? { subMode: manifest.subMode } : {}),
        topicTag: manifest.topicTag || 'general',
        permissions: Array.isArray(manifest.permissions) ? manifest.permissions : [],
        maxBundleBytes: manifest.maxBundleBytes,
        antiCheat: manifest.antiCheat,
        sha256,
        downloadUrl,
        byteLength,
      });
    }
  }

  entries.sort((a, b) => {
    const hubCmp = String(a.hub).localeCompare(String(b.hub));
    if (hubCmp !== 0) return hubCmp;
    return String(a.id).localeCompare(String(b.id));
  });

  const index = {
    generatedAt: new Date().toISOString(),
    registryUrl:
      process.env.REGISTRY_URL ||
      'https://raw.githubusercontent.com/tessyr/hub-registry/main',
    cartridges: entries,
  };

  const outPath = path.join(registryRoot, 'index.min.json');
  await fs.writeFile(outPath, JSON.stringify(index), 'utf8');
  return { outPath, count: entries.length, index };
}

async function main() {
  const { outPath, count } = await buildIndex();
  console.log(`Generated ${outPath} (${count} cartridge${count === 1 ? '' : 's'})`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
