import type {
  AnchorPackEntry,
  BuddyResponse,
  BuddySnippet,
  CachedHubCartridge,
  CartridgeManifest,
  HubIndex,
  HubIndexEntry,
  ReferenceDoc,
} from '../types/tessyr';
import {
  DEFAULT_HUB_REGISTRY_URL,
  SEEDED_REFS,
  STORAGE_HUB_CACHE_KEY,
  STORAGE_HUB_INDEX_KEY,
  invoke,
  isTauri,
  loadLocalNodes,
  loadLocalRefs,
  readStorageJson,
  saveLocalRefs,
  sha256Hex,
  utf8ByteLength,
  writeStorageJson,
} from './adapter';
import { deleteNoteImage } from './mediaStore';
import { lanGetPeers } from './profileStore';
import { kvGet, kvSet } from './studyStore';

const STORAGE_NOTES_KEY = 'tessyr_notes_v1';
const STORAGE_FLASHCARDS_KEY = 'tessyr_flashcards_v1';
const STORAGE_MISTAKES_KEY = 'tessyr_mistakes_v1';

export interface NoteItem {
  id: string;
  title: string;
  topicTag: string;
  body: string;
  imageId?: string;
  sourceUrl?: string;
  createdAt: number;
  updatedAt: number;
}

export interface FlashcardItem {
  id: string;
  topicTag: string;
  front: string;
  back: string;
  ease: 'new' | 'hard' | 'easy';
  reviews: number;
  dueAt: number;
  createdAt: number;
}

export interface MistakeEntry {
  id: string;
  topicTag: string;
  title: string;
  category: 'Sign Flip' | 'Concept Gap' | 'Misread' | 'Time Crunch' | 'Shaky';
  note: string;
  status: 'open' | 'mastered';
  createdAt: number;
}

function createSeedNotes(): NoteItem[] {
  const now = Date.now();
  return [
    {
      id: 'note_seed_kinematics',
      title: 'SUVAT Sign Conventions Cheat Sheet',
      topicTag: 'physics:kinematics',
      body:
        'Pick +y upward before writing equations. Gravity is a = -9.8 m/s^2 the entire flight — even at the apex where vy = 0. Time of flight for symmetric launch: T = 2*u*sin(theta)/g.',
      createdAt: now - 3600 * 1000,
      updatedAt: now - 3600 * 1000,
    },
    {
      id: 'note_seed_energy',
      title: 'When to Skip Kinematics & Use Energy',
      topicTag: 'physics:energy',
      body:
        'If a problem asks for speed after dropping a height h or going down a curved frictionless ramp (no time asked), use K_i + U_i = K_f + U_f. Remember W = F*d*cos(theta), so perpendicular forces do zero work.',
      createdAt: now - 1800 * 1000,
      updatedAt: now - 1800 * 1000,
    },
  ];
}

function createSeedFlashcards(): FlashcardItem[] {
  const now = Date.now();
  return [
    {
      id: 'fc_seed_1',
      topicTag: 'physics:kinematics',
      front: 'Which kinematic equation does not include time t?',
      back: 'v^2 = u^2 + 2as',
      ease: 'new',
      reviews: 0,
      dueAt: now,
      createdAt: now,
    },
    {
      id: 'fc_seed_2',
      topicTag: 'physics:vectors',
      front: 'At the peak of a projectile trajectory, what are vy and ay?',
      back: 'vy = 0 m/s, while ay = -9.8 m/s^2 (gravity still acts downward).',
      ease: 'new',
      reviews: 0,
      dueAt: now,
      createdAt: now,
    },
    {
      id: 'fc_seed_3',
      topicTag: 'physics:energy',
      front: 'What is the formula for kinetic energy and work done at angle θ?',
      back: 'K = ½mv²,  W = F·d·cos(θ)',
      ease: 'new',
      reviews: 0,
      dueAt: now,
      createdAt: now,
    },
    {
      id: 'fc_seed_4',
      topicTag: 'physics:circuits',
      front: 'How do equivalent resistances combine in series vs parallel?',
      back: 'Series: R_eq = R1 + R2.  Parallel: 1/R_eq = 1/R1 + 1/R2.',
      ease: 'new',
      reviews: 0,
      dueAt: now,
      createdAt: now,
    },
    {
      id: 'fc_seed_5',
      topicTag: 'math:algebra',
      front: 'What does the discriminant b² − 4ac tell you about a quadratic?',
      back: '> 0: two real roots;  = 0: one repeated root;  < 0: two complex roots.',
      ease: 'new',
      reviews: 0,
      dueAt: now,
      createdAt: now,
    },
    {
      id: 'fc_seed_6',
      topicTag: 'physics:optics',
      front: 'State Snell’s Law and where angles θ₁, θ₂ are measured from.',
      back: 'n₁·sin(θ₁) = n₂·sin(θ₂), measured from the surface normal.',
      ease: 'new',
      reviews: 0,
      dueAt: now,
      createdAt: now,
    },
  ];
}

const BUILTIN_HUB_HTML: Record<string, string> = {
  'devteam.drill-kinematics': `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Kinematics Rapid Drill</title>
  <style>
    body { margin:0; padding:16px; background:#020617; color:#f8fafc; font-family:system-ui,sans-serif; }
    .card { max-width:520px; margin:0 auto; background:#0f172a; border:1px solid #1e293b; border-radius:12px; padding:16px; }
    h1 { margin:0 0 8px; font-size:1.1rem; color:#38bdf8; }
    p { color:#94a3b8; font-size:0.9rem; }
    input, button { width:100%; padding:10px 12px; border-radius:8px; border:1px solid #1e293b; background:#020617; color:#f8fafc; margin-top:8px; font-size:0.95rem; }
    button { background:#38bdf8; color:#020617; font-weight:700; cursor:pointer; border:none; }
    #out { margin-top:10px; font-size:0.85rem; color:#10b981; }
  </style>
</head>
<body>
  <div class="card">
    <h1>Kinematics Rapid Drill</h1>
    <p>A car accelerates from u = 4 m/s at a = 3 m/s^2 for t = 5s. Find final velocity v (m/s).</p>
    <input id="ans" type="number" placeholder="Enter v in m/s" />
    <button id="submit">Check &amp; Submit Mastery</button>
    <div id="out"></div>
  </div>
  <script>
    (function(){
      var t0 = Date.now();
      window.HubSDK.lifecycle.ready();
      document.getElementById('submit').addEventListener('click', async function() {
        var val = Number(document.getElementById('ans').value);
        var out = document.getElementById('out');
        if (val !== 19) {
          out.style.color = '#ef4444';
          out.textContent = 'Not quite! Hint: v = u + a*t = 4 + 3*5.';
          return;
        }
        var res = await window.HubSDK.mastery.submitAttempt({
          promptHash: 'drill_kin_' + Date.now(),
          elapsedMs: Math.max(1200, Date.now() - t0),
          difficulty: 1,
          score: 1.0
        });
        out.style.color = '#10b981';
        out.textContent = res.message;
      });
    })();
  </script>
</body>
</html>`,
  'devteam.pack-physics-101': `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Physics 101 Formula Pack</title>
  <style>
    body { margin:0; padding:16px; background:#020617; color:#f8fafc; font-family:system-ui,sans-serif; }
    .card { max-width:520px; margin:0 auto; background:#0f172a; border:1px solid #1e293b; border-radius:12px; padding:16px; }
    h1 { margin:0 0 8px; font-size:1.1rem; color:#f59e0b; }
    li { margin:6px 0; color:#cbd5e1; font-family:ui-monospace,monospace; font-size:0.85rem; }
  </style>
</head>
<body>
  <div class="card">
    <h1>Physics 101 Reference Pack</h1>
    <ul>
      <li>v = u + a*t</li>
      <li>K = 0.5*m*v^2</li>
      <li>V = I*R</li>
      <li>n1*sin(theta1) = n2*sin(theta2)</li>
    </ul>
  </div>
  <script>window.HubSDK.lifecycle.ready();</script>
</body>
</html>`,
};

async function buildOfflineHubIndexSeed(registryUrl: string): Promise<HubIndex> {
  const html1 = BUILTIN_HUB_HTML['devteam.drill-kinematics'];
  const html2 = BUILTIN_HUB_HTML['devteam.pack-physics-101'];
  const [sha1, sha2] = await Promise.all([sha256Hex(html1), sha256Hex(html2)]);
  return {
    generatedAt: new Date().toISOString(),
    registryUrl,
    cartridges: [
      {
        id: 'devteam.drill-kinematics',
        version: '1.0.0',
        title: 'Kinematics Rapid Drill',
        hub: 'DrillHub',
        subMode: 'study-game',
        topicTag: 'physics:kinematics',
        permissions: ['lifecycle', 'mastery'],
        maxBundleBytes: 51200,
        antiCheat: { minSolveMs: 1000 },
        sha256: sha1,
        downloadUrl: 'tessyr://hub/devteam.drill-kinematics',
        byteLength: utf8ByteLength(html1),
      },
      {
        id: 'devteam.pack-physics-101',
        version: '1.0.0',
        title: 'Physics 101 Formula Pack',
        hub: 'PackHub',
        topicTag: 'physics:energy',
        permissions: ['lifecycle'],
        maxBundleBytes: 51200,
        antiCheat: { minSolveMs: 500 },
        sha256: sha2,
        downloadUrl: 'tessyr://hub/devteam.pack-physics-101',
        byteLength: utf8ByteLength(html2),
      },
    ],
  };
}

export async function buddyQuery(
  contextTag: string,
  query: string,
): Promise<BuddyResponse> {
  if (isTauri()) {
    return invoke<BuddyResponse>('buddy_query', { contextTag, query });
  }

  const nodes = loadLocalNodes();
  const qLower = query.trim().toLowerCase();
  const tokens = qLower.split(/\s+/).filter(Boolean);

  const scored = SEEDED_REFS.map((note) => {
    let score = 0;
    if (contextTag && note.topicTag === contextTag) score += 5;
    else if (contextTag && note.topicTag.split(':')[0] === contextTag.split(':')[0]) {
      score += 2;
    }
    const haystack = `${note.title} ${note.topicTag} ${note.excerpt} ${note.formulas.join(' ')}`.toLowerCase();
    for (const tok of tokens) {
      if (haystack.includes(tok)) score += 3;
    }
    return { note, score };
  }).sort((a, b) => b.score - a.score);

  const topNotes = scored.filter((s) => s.score > 0).slice(0, 2);
  const selected = topNotes.length > 0 ? topNotes.map((s) => s.note) : [SEEDED_REFS[0]];

  const snippets: BuddySnippet[] = selected.map((n) => ({
    title: n.title,
    topicTag: n.topicTag,
    excerpt: n.excerpt,
  }));

  const hints = selected.flatMap((n) => n.hints).slice(0, 4);
  const formulas = selected.flatMap((n) => n.formulas).slice(0, 5);
  const nextFrontier = nodes.find((n) => n.state === 'frontier');
  const nextNodeSuggestion = nextFrontier
    ? `${nextFrontier.title} (${nextFrontier.id})`
    : null;

  return {
    mode: 'ZERO_WEIGHT_MODE',
    badge: 'Buddy · Fast Offline Mode (0 MB)',
    contextTag,
    hints,
    formulas,
    nextNodeSuggestion,
    snippets,
  };
}

export async function fetchReference(
  url: string,
  topicTag = 'general',
): Promise<ReferenceDoc> {
  if (isTauri()) {
    return invoke<ReferenceDoc>('fetch_reference', { url, topicTag });
  }

  const trimmed = url.trim();
  if (
    !trimmed.startsWith('https://') &&
    !trimmed.startsWith('http://localhost') &&
    !trimmed.startsWith('http://127.0.0.1')
  ) {
    throw new Error('Only HTTPS educational URLs are supported');
  }

  let title = 'Offline Reference';
  let body = `Cached study reference for ${trimmed} (${topicTag}).`;

  try {
    const parsed = new URL(trimmed);
    title = decodeURIComponent(
      parsed.pathname.split('/').filter(Boolean).pop() || parsed.hostname,
    ).replace(/_/g, ' ');

    if (typeof navigator !== 'undefined' && navigator.onLine) {
      let fetchTarget = trimmed;
      if (
        parsed.hostname.endsWith('wikipedia.org') &&
        parsed.pathname.startsWith('/wiki/')
      ) {
        const slug = parsed.pathname.slice('/wiki/'.length);
        fetchTarget = `https://${parsed.hostname}/api/rest_v1/page/summary/${slug}`;
      }
      const resp = await fetch(fetchTarget);
      if (resp.ok) {
        const ct = resp.headers.get('content-type') || '';
        if (ct.includes('application/json')) {
          const json = (await resp.json()) as { title?: string; extract?: string };
          if (json.title) title = json.title;
          if (json.extract) body = json.extract;
        } else {
          const text = await resp.text();
          const stripped = text
            .replace(/<script[\s\S]*?<\/script>/gi, ' ')
            .replace(/<style[\s\S]*?<\/style>/gi, ' ')
            .replace(/<[^>]+>/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
          if (stripped) {
            body = stripped.slice(0, 65536);
          }
        }
      }
    }
  } catch {
    // Keep clean offline fallback body when offline or CORS-blocked
  }

  const doc: ReferenceDoc = {
    title,
    url: trimmed,
    topicTag,
    body,
    fetchedAt: Math.floor(Date.now() / 1000),
  };

  const refs = loadLocalRefs().filter((r) => r.url !== doc.url);
  refs.unshift(doc);
  saveLocalRefs(refs);
  return doc;
}

export async function searchReferences(
  query: string,
  limit = 10,
): Promise<ReferenceDoc[]> {
  if (isTauri()) {
    return invoke<ReferenceDoc[]>('search_references', { query, limit });
  }

  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const allDocs: ReferenceDoc[] = [
    ...loadLocalRefs(),
    ...SEEDED_REFS.map((n) => ({
      title: n.title,
      url: `tessyr://reference/${n.topicTag}`,
      topicTag: n.topicTag,
      body: `${n.excerpt} Formulas: ${n.formulas.join('; ')}. ${n.hints.join(' ')}`,
      fetchedAt: 0,
    })),
  ];

  if (tokens.length === 0) {
    return allDocs.slice(0, limit);
  }

  return allDocs
    .map((doc) => {
      const hay = `${doc.title} ${doc.topicTag} ${doc.body}`.toLowerCase();
      let score = 0;
      for (const tok of tokens) {
        if (hay.includes(tok)) score += 1;
      }
      return { doc, score };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((item) => item.doc);
}

export async function listUserCartridges(): Promise<CartridgeManifest[]> {
  const raw = await kvGet('__tessyr_system', 'user_cartridges');
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as CartridgeManifest[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function saveUserCartridge(manifest: CartridgeManifest): Promise<void> {
  const existing = await listUserCartridges();
  const filtered = existing.filter((c) => c.id !== manifest.id);
  filtered.unshift(manifest);
  await kvSet('__tessyr_system', 'user_cartridges', JSON.stringify(filtered));
}

export async function deleteUserCartridge(id: string): Promise<void> {
  const existing = await listUserCartridges();
  const filtered = existing.filter((c) => c.id !== id);
  await kvSet('__tessyr_system', 'user_cartridges', JSON.stringify(filtered));
}

export async function getErrorLedgerEntries(): Promise<Array<Record<string, unknown>>> {
  const raw = await kvGet('devteam.error-ledger', 'error_ledger_entries');
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as Array<Record<string, unknown>>;
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function fetchHubIndex(
  registryUrl = DEFAULT_HUB_REGISTRY_URL,
): Promise<HubIndex> {
  if (typeof navigator !== 'undefined' && navigator.onLine && registryUrl) {
    try {
      const ctrl = new AbortController();
      const timer = window.setTimeout(() => ctrl.abort(), 2500);
      const resp = await fetch(registryUrl, { signal: ctrl.signal });
      window.clearTimeout(timer);
      if (resp.ok) {
        const parsed = (await resp.json()) as Partial<HubIndex>;
        if (Array.isArray(parsed.cartridges)) {
          const index: HubIndex = {
            generatedAt: parsed.generatedAt ?? new Date().toISOString(),
            registryUrl,
            cartridges: parsed.cartridges,
          };
          writeStorageJson(STORAGE_HUB_INDEX_KEY, index);
          return index;
        }
      }
    } catch {
      // Fall through to cached / offline seed index
    }
  }

  const cached = readStorageJson<HubIndex>(STORAGE_HUB_INDEX_KEY);
  if (cached && Array.isArray(cached.cartridges) && cached.cartridges.length > 0) {
    return cached;
  }

  const seedIndex = await buildOfflineHubIndexSeed(registryUrl);
  writeStorageJson(STORAGE_HUB_INDEX_KEY, seedIndex);
  return seedIndex;
}

export async function listCachedHubCartridges(): Promise<CachedHubCartridge[]> {
  const parsed = readStorageJson<CachedHubCartridge[]>(STORAGE_HUB_CACHE_KEY);
  return Array.isArray(parsed) ? parsed : [];
}

export async function downloadAndVerifyCartridge(
  entry: HubIndexEntry,
  rawHtmlOverride?: string,
): Promise<CachedHubCartridge> {
  const peers = await lanGetPeers();
  const hasLanPeer = peers.length > 1;
  let source: CachedHubCartridge['source'] = hasLanPeer ? 'lan-peer' : 'cdn';

  let entryHtml = rawHtmlOverride;
  if (entryHtml === undefined) {
    if (entry.downloadUrl.startsWith('tessyr://') && BUILTIN_HUB_HTML[entry.id]) {
      entryHtml = BUILTIN_HUB_HTML[entry.id];
      source = hasLanPeer ? 'lan-peer' : 'local';
    } else {
      try {
        const resp = await fetch(entry.downloadUrl);
        if (!resp.ok) {
          throw new Error(`HTTP ${resp.status}`);
        }
        entryHtml = await resp.text();
      } catch {
        if (BUILTIN_HUB_HTML[entry.id]) {
          entryHtml = BUILTIN_HUB_HTML[entry.id];
          source = hasLanPeer ? 'lan-peer' : 'local';
        } else {
          throw new Error(`ERR_OFFLINE_DOWNLOAD_FAILED: ${entry.downloadUrl}`);
        }
      }
    }
  }

  const actualSha256 = await sha256Hex(entryHtml);
  if (actualSha256.toLowerCase() !== entry.sha256.toLowerCase()) {
    throw new Error(
      `ERR_SHA256_MISMATCH: expected ${entry.sha256.slice(0, 12)}..., got ${actualSha256.slice(0, 12)}...`,
    );
  }

  const manifest: CartridgeManifest = {
    id: entry.id,
    version: entry.version,
    title: entry.title,
    hub: entry.hub,
    subMode: entry.subMode,
    topicTag: entry.topicTag,
    permissions: entry.permissions,
    maxBundleBytes: entry.maxBundleBytes,
    antiCheat: entry.antiCheat,
    entryHtml,
  };

  const cached: CachedHubCartridge = {
    manifest,
    sha256: actualSha256,
    source,
    cachedAt: Math.floor(Date.now() / 1000),
  };

  const list = (await listCachedHubCartridges()).filter(
    (c) => c.manifest.id !== entry.id,
  );
  list.unshift(cached);
  writeStorageJson(STORAGE_HUB_CACHE_KEY, list);
  await saveUserCartridge(manifest);
  return cached;
}

export async function listAnchorPacks(): Promise<AnchorPackEntry[]> {
  const rawSeeds: Array<Omit<AnchorPackEntry, 'sha256'>> = [
    {
      id: 'anchor.cbse-11-physics',
      title: 'CBSE Class 11 Physics Core',
      board: 'CBSE',
      grade: 'Grade 11',
      datasetUrl: 'tessyr://anchor/cbse-11-physics',
      sizeLabel: '14 KB',
      refs: [
        {
          title: 'CBSE 11: Laws of Motion & Impulse',
          topicTag: 'physics:dynamics',
          body: 'Newton second law F = dp/dt; impulse J = F*dt = mv - mu; conservation of linear momentum in isolated systems.',
        },
        {
          title: 'CBSE 11: Work-Energy Theorem',
          topicTag: 'physics:energy',
          body: 'Net work done equals change in kinetic energy W_net = 0.5*m*v^2 - 0.5*m*u^2; conservative forces preserve mechanical energy.',
        },
      ],
    },
    {
      id: 'anchor.ap-physics-1',
      title: 'AP Physics 1 & Optics Bridge',
      board: 'AP / CollegeBoard',
      grade: 'Grade 11-12',
      datasetUrl: 'tessyr://anchor/ap-physics-1',
      sizeLabel: '12 KB',
      refs: [
        {
          title: 'AP Physics: Rotational & Projectile Kinematics',
          topicTag: 'physics:kinematics',
          body: 'Horizontal velocity vx = v*cos(theta) remains constant; vertical motion obeys y = vy*t - 0.5*g*t^2.',
        },
        {
          title: 'AP Physics: Thin Lens & Snell Law',
          topicTag: 'physics:optics',
          body: 'Thin lens equation 1/f = 1/u + 1/v with magnification m = -v/u; Snell law n1*sin(theta1) = n2*sin(theta2).',
        },
      ],
    },
  ];

  const entries: AnchorPackEntry[] = [];
  for (const seed of rawSeeds) {
    const sha256 = await sha256Hex(JSON.stringify(seed.refs));
    entries.push({ ...seed, sha256 });
  }
  return entries;
}

export async function downloadAnchorPack(
  entry: AnchorPackEntry,
): Promise<{ indexedCount: number; source: 'lan-peer' | 'cdn' | 'local' }> {
  const peers = await lanGetPeers();
  const hasLanPeer = peers.length > 1;
  const source: 'lan-peer' | 'cdn' | 'local' = hasLanPeer
    ? 'lan-peer'
    : entry.datasetUrl.startsWith('tessyr://')
      ? 'local'
      : 'cdn';

  const actualSha = await sha256Hex(JSON.stringify(entry.refs));
  if (actualSha.toLowerCase() !== entry.sha256.toLowerCase()) {
    throw new Error(
      `ERR_SHA256_MISMATCH: expected ${entry.sha256.slice(0, 12)}..., got ${actualSha.slice(0, 12)}...`,
    );
  }

  const existing = loadLocalRefs();
  const now = Math.floor(Date.now() / 1000);
  const byUrl = new Map(existing.map((r) => [r.url, r]));
  for (const refItem of entry.refs) {
    const url = `${entry.datasetUrl}#${encodeURIComponent(refItem.title)}`;
    byUrl.set(url, {
      title: refItem.title,
      url,
      topicTag: refItem.topicTag,
      body: refItem.body,
      fetchedAt: now,
    });
  }
  saveLocalRefs(Array.from(byUrl.values()));
  return { indexedCount: entry.refs.length, source };
}

// ---------- Student Notes CRUD ----------

export async function listNotes(): Promise<NoteItem[]> {
  const parsed = readStorageJson<NoteItem[]>(STORAGE_NOTES_KEY);
  if (Array.isArray(parsed)) {
    return parsed;
  }
  const seeded = createSeedNotes();
  writeStorageJson(STORAGE_NOTES_KEY, seeded);
  return seeded;
}

export async function saveNote(
  note: Omit<NoteItem, 'id' | 'createdAt' | 'updatedAt'> & {
    id?: string;
    createdAt?: number;
  },
): Promise<NoteItem> {
  const notes = await listNotes();
  const now = Date.now();
  const id = note.id || `note_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const existing = notes.find((n) => n.id === id);

  const saved: NoteItem = {
    id,
    title: note.title.trim() || 'Untitled Note',
    topicTag: note.topicTag || 'general',
    body: note.body,
    imageId: note.imageId,
    sourceUrl: note.sourceUrl,
    createdAt: existing?.createdAt ?? note.createdAt ?? now,
    updatedAt: now,
  };

  const next = [saved, ...notes.filter((n) => n.id !== id)];
  writeStorageJson(STORAGE_NOTES_KEY, next);
  return saved;
}

export async function deleteNote(id: string): Promise<void> {
  const notes = await listNotes();
  const target = notes.find((n) => n.id === id);
  if (target?.imageId) {
    await deleteNoteImage(target.imageId);
  }
  writeStorageJson(
    STORAGE_NOTES_KEY,
    notes.filter((n) => n.id !== id),
  );
}

// ---------- Student Flashcards CRUD ----------

export async function listFlashcards(): Promise<FlashcardItem[]> {
  const parsed = readStorageJson<FlashcardItem[]>(STORAGE_FLASHCARDS_KEY);
  if (Array.isArray(parsed)) {
    return parsed;
  }
  const seeded = createSeedFlashcards();
  writeStorageJson(STORAGE_FLASHCARDS_KEY, seeded);
  return seeded;
}

export async function saveFlashcard(
  card: Omit<FlashcardItem, 'id' | 'ease' | 'reviews' | 'dueAt' | 'createdAt'> & {
    id?: string;
    ease?: FlashcardItem['ease'];
    reviews?: number;
    dueAt?: number;
    createdAt?: number;
  },
): Promise<FlashcardItem> {
  const cards = await listFlashcards();
  const now = Date.now();
  const id = card.id || `fc_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const existing = cards.find((c) => c.id === id);

  const saved: FlashcardItem = {
    id,
    topicTag: card.topicTag || 'general',
    front: card.front.trim(),
    back: card.back.trim(),
    ease: card.ease ?? existing?.ease ?? 'new',
    reviews: card.reviews ?? existing?.reviews ?? 0,
    dueAt: card.dueAt ?? existing?.dueAt ?? now,
    createdAt: existing?.createdAt ?? card.createdAt ?? now,
  };

  const next = [saved, ...cards.filter((c) => c.id !== id)];
  writeStorageJson(STORAGE_FLASHCARDS_KEY, next);
  return saved;
}

export async function reviewFlashcard(
  id: string,
  rating: 'hard' | 'easy',
): Promise<FlashcardItem | null> {
  const cards = await listFlashcards();
  const target = cards.find((c) => c.id === id);
  if (!target) return null;

  const now = Date.now();
  const dayMs = 24 * 60 * 60 * 1000;
  target.ease = rating;
  target.reviews += 1;
  target.dueAt = rating === 'hard' ? now + 10 * 60 * 1000 : now + Math.min(14, Math.max(1, target.reviews * 2)) * dayMs;

  writeStorageJson(STORAGE_FLASHCARDS_KEY, cards);
  return target;
}

export async function deleteFlashcard(id: string): Promise<void> {
  const cards = await listFlashcards();
  writeStorageJson(
    STORAGE_FLASHCARDS_KEY,
    cards.filter((c) => c.id !== id),
  );
}

// ---------- Student Mistakes CRUD (synced with Error-Ledger) ----------

const VALID_MISTAKE_CATEGORIES: MistakeEntry['category'][] = [
  'Sign Flip',
  'Concept Gap',
  'Misread',
  'Time Crunch',
  'Shaky',
];

function normalizeCategory(raw: unknown): MistakeEntry['category'] {
  if (typeof raw === 'string') {
    const match = VALID_MISTAKE_CATEGORIES.find(
      (c) => c.toLowerCase() === raw.trim().toLowerCase(),
    );
    if (match) return match;
  }
  return 'Concept Gap';
}

export async function listMistakes(): Promise<MistakeEntry[]> {
  const stored = readStorageJson<MistakeEntry[]>(STORAGE_MISTAKES_KEY);
  const entries: MistakeEntry[] = Array.isArray(stored) ? [...stored] : [];

  const ledgerEntries = await getErrorLedgerEntries();
  let merged = false;
  const knownIds = new Set(entries.map((m) => m.id));

  for (let i = 0; i < ledgerEntries.length; i++) {
    const raw = ledgerEntries[i];
    const ledgerId =
      typeof raw.id === 'string' && raw.id
        ? `ledger_${raw.id}`
        : `ledger_idx_${i}_${String(raw.createdAt ?? raw.timestamp ?? i)}`;
    if (knownIds.has(ledgerId)) continue;

    const noteText = String(raw.note ?? raw.description ?? raw.reason ?? '').trim();
    const titleText = String(
      raw.title ?? raw.topic ?? (noteText ? noteText.slice(0, 48) : 'Error Ledger Item'),
    ).trim();
    entries.push({
      id: ledgerId,
      topicTag: String(raw.topicTag ?? 'physics:general'),
      title: titleText,
      category: normalizeCategory(raw.category ?? raw.tag),
      note: noteText,
      status: raw.status === 'mastered' ? 'mastered' : 'open',
      createdAt:
        typeof raw.createdAt === 'number'
          ? raw.createdAt
          : typeof raw.timestamp === 'number'
            ? raw.timestamp
            : Date.now(),
    });
    knownIds.add(ledgerId);
    merged = true;
  }

  if (merged || !Array.isArray(stored)) {
    writeStorageJson(STORAGE_MISTAKES_KEY, entries);
  }
  return entries.sort((a, b) => b.createdAt - a.createdAt);
}

export async function logMistake(
  entry: Omit<MistakeEntry, 'id' | 'status' | 'createdAt'> & {
    id?: string;
    status?: MistakeEntry['status'];
    createdAt?: number;
  },
): Promise<MistakeEntry> {
  const mistakes = await listMistakes();
  const now = Date.now();
  const saved: MistakeEntry = {
    id: entry.id || `mk_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    topicTag: entry.topicTag || 'general',
    title: entry.title.trim() || 'Mistake to review',
    category: normalizeCategory(entry.category),
    note: entry.note.trim(),
    status: entry.status ?? 'open',
    createdAt: entry.createdAt ?? now,
  };

  const next = [saved, ...mistakes.filter((m) => m.id !== saved.id)];
  writeStorageJson(STORAGE_MISTAKES_KEY, next);
  return saved;
}

export async function resolveMistake(id: string): Promise<MistakeEntry | null> {
  const mistakes = await listMistakes();
  const target = mistakes.find((m) => m.id === id);
  if (!target) return null;
  target.status = target.status === 'mastered' ? 'open' : 'mastered';
  writeStorageJson(STORAGE_MISTAKES_KEY, mistakes);
  return target;
}

export async function deleteMistake(id: string): Promise<void> {
  const mistakes = await listMistakes();
  writeStorageJson(
    STORAGE_MISTAKES_KEY,
    mistakes.filter((m) => m.id !== id),
  );
}

export const libraryStore = {
  buddyQuery,
  fetchReference,
  searchReferences,
  fetchHubIndex,
  downloadAndVerifyCartridge,
  listCachedHubCartridges,
  listAnchorPacks,
  downloadAnchorPack,
  listUserCartridges,
  saveUserCartridge,
  deleteUserCartridge,
  getErrorLedgerEntries,
  listNotes,
  saveNote,
  deleteNote,
  listFlashcards,
  saveFlashcard,
  reviewFlashcard,
  deleteFlashcard,
  listMistakes,
  logMistake,
  resolveMistake,
  deleteMistake,
};
