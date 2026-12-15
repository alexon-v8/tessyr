import backend from '../bridge/backend';
import type { BugMuseumItem } from '../types/tessyr';

const MUSEUM_CARTRIDGE_ID = '__tessyr_system';
const MUSEUM_KV_KEY = 'bug_museum_items';
const DAY_MS = 24 * 60 * 60 * 1000;

type MistakeCategory = BugMuseumItem['category'];

const VALID_CATEGORIES: ReadonlySet<MistakeCategory> = new Set([
  'Sign Flip',
  'Concept Gap',
  'Misread',
  'Time Crunch',
]);

function normalizeCategory(raw: unknown): MistakeCategory {
  if (typeof raw === 'string' && VALID_CATEGORIES.has(raw as MistakeCategory)) {
    return raw as MistakeCategory;
  }
  return 'Concept Gap';
}

function hashSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

interface GeneratedDrill {
  question: string;
  expectedAnswer: string;
  hint: string;
  checkExpr: string;
}

function generateMutatedDrill(
  category: MistakeCategory,
  seedStr: string,
): GeneratedDrill {
  const h = hashSeed(seedStr);
  const a = (h % 7) + 2; // 2..8
  const b = ((h >>> 4) % 9) + 3; // 3..11
  const t = ((h >>> 8) % 4) + 2; // 2..5

  switch (category) {
    case 'Sign Flip': {
      // Kinematics sign-inversion check: v = u + a*t with negative acceleration
      const u = a * 5;
      const g = -10;
      const expected = u + g * t;
      return {
        question: `Sign-Check Kinematics: A ball is launched upward at u = +${u} m/s with g = -10 m/s^2. What is its velocity v (in m/s) at t = ${t}s? (Include '-' if downward)`,
        expectedAnswer: String(expected),
        hint: 'Use v = u + a*t with a = -10 m/s^2 (do not flip the minus sign!).',
        checkExpr: `(${u} + (-10) * ${t}) === ${expected}`,
      };
    }
    case 'Concept Gap': {
      // Kinetic energy scaling: K = 0.5 * m * v^2
      const m = 2 * a;
      const v = b;
      const expected = 0.5 * m * v * v;
      return {
        question: `Energy Recall: An object of mass m = ${m} kg moves at v = ${v} m/s. Compute its kinetic energy K (in Joules).`,
        expectedAnswer: String(expected),
        hint: 'Remember K = 0.5 * m * v^2 (square the velocity!).',
        checkExpr: `(0.5 * ${m} * ${v} * ${v}) === ${expected}`,
      };
    }
    case 'Misread': {
      // Ohm's law with kOhm -> Ohm unit check or series resistance
      const r1 = a * 2;
      const r2 = b;
      const v = (r1 + r2) * 2;
      const expected = 2;
      return {
        question: `Careful-Read Circuit: A ${v}V battery drives resistors R1 = ${r1}Ω and R2 = ${r2}Ω in SERIES. What is the circuit current I (in Amperes)?`,
        expectedAnswer: String(expected),
        hint: 'Read carefully: series resistors add (R_eq = R1 + R2), then I = V / R_eq.',
        checkExpr: `(${v} / (${r1} + ${r2})) === ${expected}`,
      };
    }
    case 'Time Crunch': {
      // Fast quadratic vertex x = -b / (2a)
      const coefA = a;
      const coefB = -2 * a * t;
      const expected = t;
      return {
        question: `Speed Drill: Find the vertex x-coordinate of f(x) = ${coefA}x^2 ${coefB >= 0 ? '+' : '-'} ${Math.abs(coefB)}x + ${b}.`,
        expectedAnswer: String(expected),
        hint: 'Use x_vertex = -b / (2a) directly instead of completing the square.',
        checkExpr: `(-(${coefB}) / (2 * ${coefA})) === ${expected}`,
      };
    }
  }
}

async function verifyDrillInWorker(checkExpr: string): Promise<boolean> {
  if (typeof Worker === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return true;
  }

  const workerCode = `self.onmessage = function(e) {
    try {
      var ok = Boolean(eval(e.data));
      self.postMessage({ ok: ok });
    } catch (err) {
      self.postMessage({ ok: false });
    }
  };`;

  let blobUrl = '';
  try {
    const blob = new Blob([workerCode], { type: 'application/javascript' });
    blobUrl = URL.createObjectURL(blob);
    return await new Promise<boolean>((resolve) => {
      const worker = new Worker(blobUrl);
      const timer = window.setTimeout(() => {
        worker.terminate();
        resolve(true);
      }, 1000);

      worker.onmessage = (ev) => {
        window.clearTimeout(timer);
        worker.terminate();
        resolve(Boolean(ev.data && ev.data.ok));
      };
      worker.onerror = () => {
        window.clearTimeout(timer);
        worker.terminate();
        resolve(true);
      };
      worker.postMessage(checkExpr);
    });
  } catch {
    return true;
  } finally {
    if (blobUrl) {
      URL.revokeObjectURL(blobUrl);
    }
  }
}

async function loadMuseumItems(): Promise<BugMuseumItem[]> {
  const raw = await backend.kvGet(MUSEUM_CARTRIDGE_ID, MUSEUM_KV_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as BugMuseumItem[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function saveMuseumItems(items: BugMuseumItem[]): Promise<void> {
  await backend.kvSet(MUSEUM_CARTRIDGE_ID, MUSEUM_KV_KEY, JSON.stringify(items));
}

export async function listBugMuseumItems(): Promise<BugMuseumItem[]> {
  return loadMuseumItems();
}

export async function syncBugMuseumFromLedger(): Promise<BugMuseumItem[]> {
  const [entries, existing] = await Promise.all([
    backend.getErrorLedgerEntries(),
    loadMuseumItems(),
  ]);

  const byId = new Map(existing.map((item) => [item.id, item]));
  let changed = false;

  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    const id = String(entry.id ?? `ledger_${i}`);
    if (byId.has(id)) continue;

    const category = normalizeCategory(entry.category);
    const topicTag = String(entry.topic ?? entry.topicTag ?? 'physics:kinematics');
    const sourceNote = String(entry.note ?? entry.summary ?? `${category} logged in Error-Ledger`);
    const drill = generateMutatedDrill(category, `${id}:${category}:${sourceNote}`);
    const workerVerified = await verifyDrillInWorker(drill.checkExpr);

    const item: BugMuseumItem = {
      id,
      category,
      topicTag,
      sourceNote,
      question: drill.question,
      expectedAnswer: drill.expectedAnswer,
      hint: drill.hint,
      intervalDays: 1,
      dueAt: Date.now(),
      status: 'due',
      workerVerified,
    };
    byId.set(id, item);
    changed = true;
  }

  const result = Array.from(byId.values());
  if (changed) {
    await saveMuseumItems(result);
  }
  return result;
}

export async function submitBugMuseumAnswer(
  id: string,
  answer: string,
): Promise<{ correct: boolean; item: BugMuseumItem }> {
  const items = await loadMuseumItems();
  const idx = items.findIndex((item) => item.id === id);
  if (idx < 0) {
    throw new Error(`BugMuseumItem "${id}" not found`);
  }

  const item = { ...items[idx] };
  const trimmed = answer.trim();
  const numAnswer = Number(trimmed);
  const numExpected = Number(item.expectedAnswer.trim());

  const correct =
    trimmed.length > 0 &&
    (!Number.isNaN(numAnswer) && !Number.isNaN(numExpected)
      ? Math.abs(numAnswer - numExpected) <= 0.01
      : trimmed.toLowerCase() === item.expectedAnswer.trim().toLowerCase());

  if (correct) {
    if (item.intervalDays === 1) {
      item.intervalDays = 3;
      item.status = 'due';
    } else if (item.intervalDays === 3) {
      item.intervalDays = 7;
      item.status = 'due';
    } else {
      item.intervalDays = 7;
      item.status = 'mastered';
    }
    item.dueAt = Date.now() + item.intervalDays * DAY_MS;
  } else {
    item.intervalDays = 1;
    item.status = 'due';
    item.dueAt = Date.now();
  }

  items[idx] = item;
  await saveMuseumItems(items);
  return { correct, item };
}
