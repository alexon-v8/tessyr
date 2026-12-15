export const MAX_PAYLOAD_BYTES = 1024;
export const MAX_BIO_LENGTH = 160;
const DEFAULT_RATE_LIMIT_MAX = 10;
const DEFAULT_RATE_LIMIT_WINDOW_MS = 60_000;

export interface ProfileRecord {
  user_id: string;
  handle: string;
  display_name: string;
  bio: string;
  avatar_dna: string;
  merkle_root: string;
  unlocked_bitmask: string;
  rep_score: number;
  updated_at: number;
}

export interface BountyRecord {
  bounty_id: string;
  author_id: string;
  topic_tag: string;
  problem_json: string;
  stuck_line: string;
  reward_credits: number;
  status: string;
  created_at: number;
}

export interface GhostRecord {
  record_id: string;
  cartridge_id: string;
  seed: string;
  user_id: string;
  total_ms: number;
  trace_json: string;
  verified_hash: string;
}

export interface MerkleSyncInput {
  user_id: string;
  merkle_root: string;
  unlocked_bitmask: string;
  session_id: string;
}

export interface CloudDb {
  upsertProfile(profile: ProfileRecord): Promise<ProfileRecord>;
  getProfileByHandle(handle: string): Promise<ProfileRecord | null>;
  updateAvatarDna(userId: string, avatarDna: string, updatedAt: number): Promise<ProfileRecord | null>;
  syncMerkleReceipt(
    input: MerkleSyncInput,
    now: number
  ): Promise<{ conflict: true } | { conflict: false; merkle_root: string; unlocked_bitmask: string }>;
  createBounty(bounty: BountyRecord): Promise<BountyRecord>;
  listBounties(filter?: { topic_tag?: string; status?: string }): Promise<BountyRecord[]>;
  createGhostRecord(ghost: GhostRecord): Promise<GhostRecord>;
}

export interface AppOptions {
  rateLimitMax?: number;
  rateLimitWindowMs?: number;
  now?: () => number;
}

export interface Env {
  TURSO_DB_URL?: string;
  TURSO_AUTH_TOKEN?: string;
}

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...CORS_HEADERS,
    },
  });
}

function isNonEmptyString(val: unknown): val is string {
  return typeof val === 'string' && val.trim().length > 0;
}

/**
 * Reads and validates a JSON body whose raw UTF-8 byte length must not exceed 1024 bytes.
 */
async function readBoundedJson<T extends Record<string, unknown>>(
  request: Request
): Promise<{ ok: true; data: T } | { ok: false; response: Response }> {
  const contentLengthHeader = request.headers.get('content-length');
  if (contentLengthHeader !== null) {
    const declared = Number(contentLengthHeader);
    if (Number.isFinite(declared) && declared > MAX_PAYLOAD_BYTES) {
      return {
        ok: false,
        response: jsonResponse({ error: 'Payload Too Large', maxBytes: MAX_PAYLOAD_BYTES }, 413),
      };
    }
  }

  const rawText = await request.text();
  const byteLength = new TextEncoder().encode(rawText).byteLength;
  if (byteLength > MAX_PAYLOAD_BYTES) {
    return {
      ok: false,
      response: jsonResponse(
        { error: 'Payload Too Large', maxBytes: MAX_PAYLOAD_BYTES, actualBytes: byteLength },
        413
      ),
    };
  }

  try {
    const parsed = JSON.parse(rawText) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, response: jsonResponse({ error: 'Invalid JSON object' }, 400) };
    }
    return { ok: true, data: parsed as T };
  } catch {
    return { ok: false, response: jsonResponse({ error: 'Malformed JSON body' }, 400) };
  }
}

/**
 * In-memory CloudDb implementation for local dev and unit tests.
 */
export function createInMemoryDb(): CloudDb {
  const profilesById = new Map<string, ProfileRecord>();
  const handleToId = new Map<string, string>();
  const bounties = new Map<string, BountyRecord>();
  const ghosts = new Map<string, GhostRecord>();
  const merkleSessions = new Set<string>();

  return {
    async upsertProfile(profile: ProfileRecord): Promise<ProfileRecord> {
      const existing = profilesById.get(profile.user_id);
      if (existing && existing.handle !== profile.handle) {
        handleToId.delete(existing.handle);
      }
      profilesById.set(profile.user_id, profile);
      handleToId.set(profile.handle, profile.user_id);
      return profile;
    },

    async getProfileByHandle(handle: string): Promise<ProfileRecord | null> {
      const userId = handleToId.get(handle);
      if (!userId) return null;
      return profilesById.get(userId) ?? null;
    },

    async updateAvatarDna(
      userId: string,
      avatarDna: string,
      updatedAt: number
    ): Promise<ProfileRecord | null> {
      const existing = profilesById.get(userId);
      if (!existing) return null;
      const updated: ProfileRecord = { ...existing, avatar_dna: avatarDna, updated_at: updatedAt };
      profilesById.set(userId, updated);
      return updated;
    },

    async syncMerkleReceipt(input: MerkleSyncInput, now: number) {
      if (merkleSessions.has(input.session_id)) {
        return { conflict: true };
      }
      merkleSessions.add(input.session_id);

      const existing = profilesById.get(input.user_id);
      if (existing) {
        profilesById.set(input.user_id, {
          ...existing,
          merkle_root: input.merkle_root,
          unlocked_bitmask: input.unlocked_bitmask,
          updated_at: now,
        });
      }
      return {
        conflict: false,
        merkle_root: input.merkle_root,
        unlocked_bitmask: input.unlocked_bitmask,
      };
    },

    async createBounty(bounty: BountyRecord): Promise<BountyRecord> {
      bounties.set(bounty.bounty_id, bounty);
      return bounty;
    },

    async listBounties(filter?: { topic_tag?: string; status?: string }): Promise<BountyRecord[]> {
      const results: BountyRecord[] = [];
      for (const b of bounties.values()) {
        if (filter?.topic_tag && b.topic_tag !== filter.topic_tag) continue;
        if (filter?.status && b.status !== filter.status) continue;
        results.push(b);
      }
      return results.sort((a, b) => b.created_at - a.created_at);
    },

    async createGhostRecord(ghost: GhostRecord): Promise<GhostRecord> {
      ghosts.set(ghost.record_id, ghost);
      return ghost;
    },
  };
}

/**
 * Minimal stateless Turso HTTP v2 pipeline adapter.
 */
export class TursoHttpDb implements CloudDb {
  private readonly endpoint: string;
  private readonly authToken: string;

  constructor(dbUrl: string, authToken: string) {
    this.endpoint = dbUrl.replace(/^libsql:\/\//, 'https://').replace(/\/$/, '') + '/v2/pipeline';
    this.authToken = authToken;
  }

  private async query(sql: string, args: Array<string | number> = []): Promise<Record<string, unknown>[]> {
    const typedArgs = args.map((v) =>
      typeof v === 'number'
        ? { type: 'integer', value: String(Math.trunc(v)) }
        : { type: 'text', value: v }
    );

    const res = await fetch(this.endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.authToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        requests: [{ type: 'execute', stmt: { sql, args: typedArgs } }, { type: 'close' }],
      }),
    });

    if (!res.ok) {
      throw new Error(`Turso HTTP error ${res.status}`);
    }

    const payload = (await res.json()) as {
      results?: Array<{
        type: string;
        response?: {
          result?: {
            cols?: Array<{ name: string }>;
            rows?: Array<Array<{ value: string | null }>>;
          };
        };
      }>;
    };

    const result = payload.results?.[0]?.response?.result;
    if (!result?.cols || !result?.rows) return [];
    const colNames = result.cols.map((c) => c.name);
    return result.rows.map((row) => {
      const obj: Record<string, unknown> = {};
      colNames.forEach((name, idx) => {
        obj[name] = row[idx]?.value ?? null;
      });
      return obj;
    });
  }

  async upsertProfile(profile: ProfileRecord): Promise<ProfileRecord> {
    await this.query(
      `INSERT INTO profiles (user_id, handle, display_name, bio, avatar_dna, merkle_root, unlocked_bitmask, rep_score, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         handle = excluded.handle,
         display_name = excluded.display_name,
         bio = excluded.bio,
         avatar_dna = excluded.avatar_dna,
         merkle_root = excluded.merkle_root,
         unlocked_bitmask = excluded.unlocked_bitmask,
         rep_score = excluded.rep_score,
         updated_at = excluded.updated_at`,
      [
        profile.user_id,
        profile.handle,
        profile.display_name,
        profile.bio,
        profile.avatar_dna,
        profile.merkle_root,
        profile.unlocked_bitmask,
        profile.rep_score,
        profile.updated_at,
      ]
    );
    return profile;
  }

  async getProfileByHandle(handle: string): Promise<ProfileRecord | null> {
    const rows = await this.query('SELECT * FROM profiles WHERE handle = ? LIMIT 1', [handle]);
    if (rows.length === 0) return null;
    const r = rows[0];
    return {
      user_id: String(r.user_id),
      handle: String(r.handle),
      display_name: String(r.display_name),
      bio: String(r.bio ?? ''),
      avatar_dna: String(r.avatar_dna),
      merkle_root: String(r.merkle_root),
      unlocked_bitmask: String(r.unlocked_bitmask),
      rep_score: Number(r.rep_score ?? 0),
      updated_at: Number(r.updated_at ?? 0),
    };
  }

  async updateAvatarDna(
    userId: string,
    avatarDna: string,
    updatedAt: number
  ): Promise<ProfileRecord | null> {
    await this.query('UPDATE profiles SET avatar_dna = ?, updated_at = ? WHERE user_id = ?', [
      avatarDna,
      updatedAt,
      userId,
    ]);
    const rows = await this.query('SELECT * FROM profiles WHERE user_id = ? LIMIT 1', [userId]);
    if (rows.length === 0) return null;
    const r = rows[0];
    return {
      user_id: String(r.user_id),
      handle: String(r.handle),
      display_name: String(r.display_name),
      bio: String(r.bio ?? ''),
      avatar_dna: String(r.avatar_dna),
      merkle_root: String(r.merkle_root),
      unlocked_bitmask: String(r.unlocked_bitmask),
      rep_score: Number(r.rep_score ?? 0),
      updated_at: Number(r.updated_at ?? 0),
    };
  }

  async syncMerkleReceipt(input: MerkleSyncInput, now: number) {
    const existing = await this.query(
      'SELECT session_id FROM merkle_sessions WHERE session_id = ? LIMIT 1',
      [input.session_id]
    );
    if (existing.length > 0) {
      return { conflict: true } as const;
    }

    await this.query(
      'INSERT INTO merkle_sessions (session_id, user_id, merkle_root, unlocked_bitmask, created_at) VALUES (?, ?, ?, ?, ?)',
      [input.session_id, input.user_id, input.merkle_root, input.unlocked_bitmask, now]
    );
    await this.query(
      'UPDATE profiles SET merkle_root = ?, unlocked_bitmask = ?, updated_at = ? WHERE user_id = ?',
      [input.merkle_root, input.unlocked_bitmask, now, input.user_id]
    );
    return {
      conflict: false,
      merkle_root: input.merkle_root,
      unlocked_bitmask: input.unlocked_bitmask,
    } as const;
  }

  async createBounty(bounty: BountyRecord): Promise<BountyRecord> {
    await this.query(
      `INSERT INTO bounties (bounty_id, author_id, topic_tag, problem_json, stuck_line, reward_credits, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        bounty.bounty_id,
        bounty.author_id,
        bounty.topic_tag,
        bounty.problem_json,
        bounty.stuck_line,
        bounty.reward_credits,
        bounty.status,
        bounty.created_at,
      ]
    );
    return bounty;
  }

  async listBounties(filter?: { topic_tag?: string; status?: string }): Promise<BountyRecord[]> {
    const clauses: string[] = [];
    const args: string[] = [];
    if (filter?.topic_tag) {
      clauses.push('topic_tag = ?');
      args.push(filter.topic_tag);
    }
    if (filter?.status) {
      clauses.push('status = ?');
      args.push(filter.status);
    }
    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = await this.query(
      `SELECT * FROM bounties ${where} ORDER BY created_at DESC LIMIT 100`,
      args
    );
    return rows.map((r) => ({
      bounty_id: String(r.bounty_id),
      author_id: String(r.author_id),
      topic_tag: String(r.topic_tag),
      problem_json: String(r.problem_json),
      stuck_line: String(r.stuck_line),
      reward_credits: Number(r.reward_credits ?? 0),
      status: String(r.status),
      created_at: Number(r.created_at ?? 0),
    }));
  }

  async createGhostRecord(ghost: GhostRecord): Promise<GhostRecord> {
    await this.query(
      `INSERT INTO ghost_records (record_id, cartridge_id, seed, user_id, total_ms, trace_json, verified_hash)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        ghost.record_id,
        ghost.cartridge_id,
        ghost.seed,
        ghost.user_id,
        ghost.total_ms,
        ghost.trace_json,
        ghost.verified_hash,
      ]
    );
    return ghost;
  }
}

/**
 * Creates a stateless Cloudflare Worker request handler backed by `db`.
 */
export function createApp(db: CloudDb, options: AppOptions = {}) {
  const rateLimitMax = options.rateLimitMax ?? DEFAULT_RATE_LIMIT_MAX;
  const rateLimitWindowMs = options.rateLimitWindowMs ?? DEFAULT_RATE_LIMIT_WINDOW_MS;
  const getNow = options.now ?? (() => Date.now());
  const rateBuckets = new Map<string, number[]>();

  function isRateLimited(key: string, now: number): boolean {
    const windowStart = now - rateLimitWindowMs;
    const timestamps = (rateBuckets.get(key) ?? []).filter((t) => t > windowStart);
    if (timestamps.length >= rateLimitMax) {
      rateBuckets.set(key, timestamps);
      return true;
    }
    timestamps.push(now);
    rateBuckets.set(key, timestamps);
    return false;
  }

  return {
    async fetch(request: Request): Promise<Response> {
      if (request.method === 'OPTIONS') {
        return new Response(null, { status: 204, headers: CORS_HEADERS });
      }

      const url = new URL(request.url);
      const path = url.pathname;
      const method = request.method.toUpperCase();

      // POST /api/profiles
      if (method === 'POST' && path === '/api/profiles') {
        const parsed = await readBoundedJson<Record<string, unknown>>(request);
        if (!parsed.ok) return parsed.response;
        const body = parsed.data;

        if (
          !isNonEmptyString(body.user_id) ||
          !isNonEmptyString(body.handle) ||
          !isNonEmptyString(body.display_name) ||
          !isNonEmptyString(body.avatar_dna)
        ) {
          return jsonResponse(
            { error: 'user_id, handle, display_name, and avatar_dna are required' },
            400
          );
        }

        const bio = body.bio === undefined ? '' : body.bio;
        if (typeof bio !== 'string' || bio.length > MAX_BIO_LENGTH) {
          return jsonResponse(
            { error: `bio must be a string with length <= ${MAX_BIO_LENGTH}` },
            400
          );
        }

        const profile = await db.upsertProfile({
          user_id: body.user_id,
          handle: body.handle,
          display_name: body.display_name,
          bio,
          avatar_dna: body.avatar_dna,
          merkle_root: typeof body.merkle_root === 'string' ? body.merkle_root : '',
          unlocked_bitmask: typeof body.unlocked_bitmask === 'string' ? body.unlocked_bitmask : '0x0',
          rep_score: typeof body.rep_score === 'number' ? Math.trunc(body.rep_score) : 0,
          updated_at: getNow(),
        });

        return jsonResponse({ ok: true, profile }, 200);
      }

      // PATCH /api/profiles/:id/avatar
      const avatarMatch = path.match(/^\/api\/profiles\/([^/]+)\/avatar$/);
      if (method === 'PATCH' && avatarMatch) {
        const parsed = await readBoundedJson<Record<string, unknown>>(request);
        if (!parsed.ok) return parsed.response;

        const avatarDna = parsed.data.avatar_dna;
        if (!isNonEmptyString(avatarDna)) {
          return jsonResponse({ error: 'avatar_dna must be a non-empty string' }, 400);
        }

        const userId = decodeURIComponent(avatarMatch[1]);
        const updated = await db.updateAvatarDna(userId, avatarDna, getNow());
        if (!updated) {
          return jsonResponse({ error: 'Profile not found' }, 404);
        }
        return jsonResponse({ ok: true, profile: updated }, 200);
      }

      // GET /api/profiles/:handle
      const handleMatch = path.match(/^\/api\/profiles\/([^/]+)$/);
      if (method === 'GET' && handleMatch) {
        const handle = decodeURIComponent(handleMatch[1]);
        const profile = await db.getProfileByHandle(handle);
        if (!profile) {
          return jsonResponse({ error: 'Profile not found' }, 404);
        }
        return jsonResponse({ ok: true, profile }, 200);
      }

      // POST /api/sync/merkle
      if (method === 'POST' && path === '/api/sync/merkle') {
        const parsed = await readBoundedJson<Record<string, unknown>>(request);
        if (!parsed.ok) return parsed.response;
        const body = parsed.data;

        if (
          !isNonEmptyString(body.user_id) ||
          !isNonEmptyString(body.merkle_root) ||
          !isNonEmptyString(body.unlocked_bitmask) ||
          !isNonEmptyString(body.session_id)
        ) {
          return jsonResponse(
            { error: 'user_id, merkle_root, unlocked_bitmask, and session_id are required' },
            400
          );
        }

        const now = getNow();
        const rateKey = request.headers.get('cf-connecting-ip') ?? body.user_id;
        if (isRateLimited(rateKey, now)) {
          return jsonResponse({ error: 'Too Many Requests' }, 429);
        }

        const result = await db.syncMerkleReceipt(
          {
            user_id: body.user_id,
            merkle_root: body.merkle_root,
            unlocked_bitmask: body.unlocked_bitmask,
            session_id: body.session_id,
          },
          now
        );

        if (result.conflict) {
          return jsonResponse(
            { error: 'Conflict: session_id already wrote a Merkle receipt' },
            409
          );
        }

        return jsonResponse(
          {
            ok: true,
            session_id: body.session_id,
            merkle_root: result.merkle_root,
            unlocked_bitmask: result.unlocked_bitmask,
          },
          200
        );
      }

      // POST /api/bounties
      if (method === 'POST' && path === '/api/bounties') {
        const parsed = await readBoundedJson<Record<string, unknown>>(request);
        if (!parsed.ok) return parsed.response;
        const body = parsed.data;

        if (
          !isNonEmptyString(body.author_id) ||
          !isNonEmptyString(body.topic_tag) ||
          !isNonEmptyString(body.problem_json) ||
          !isNonEmptyString(body.stuck_line) ||
          typeof body.reward_credits !== 'number' ||
          !Number.isFinite(body.reward_credits) ||
          body.reward_credits < 0
        ) {
          return jsonResponse(
            {
              error:
                'author_id, topic_tag, problem_json, stuck_line, and non-negative reward_credits are required',
            },
            400
          );
        }

        const bounty = await db.createBounty({
          bounty_id: isNonEmptyString(body.bounty_id) ? body.bounty_id : crypto.randomUUID(),
          author_id: body.author_id,
          topic_tag: body.topic_tag,
          problem_json: body.problem_json,
          stuck_line: body.stuck_line,
          reward_credits: Math.trunc(body.reward_credits),
          status: 'open',
          created_at: getNow(),
        });
        return jsonResponse({ ok: true, bounty }, 201);
      }

      // GET /api/bounties
      if (method === 'GET' && path === '/api/bounties') {
        const topic_tag = url.searchParams.get('topic_tag') ?? undefined;
        const status = url.searchParams.get('status') ?? undefined;
        const bounties = await db.listBounties({ topic_tag, status });
        return jsonResponse({ ok: true, bounties }, 200);
      }

      // POST /api/ghosts
      if (method === 'POST' && path === '/api/ghosts') {
        const parsed = await readBoundedJson<Record<string, unknown>>(request);
        if (!parsed.ok) return parsed.response;
        const body = parsed.data;

        if (
          !isNonEmptyString(body.cartridge_id) ||
          !isNonEmptyString(body.seed) ||
          !isNonEmptyString(body.user_id) ||
          typeof body.total_ms !== 'number' ||
          !Number.isFinite(body.total_ms) ||
          body.total_ms < 0 ||
          !isNonEmptyString(body.trace_json) ||
          !isNonEmptyString(body.verified_hash)
        ) {
          return jsonResponse(
            {
              error:
                'cartridge_id, seed, user_id, non-negative total_ms, trace_json, and verified_hash are required',
            },
            400
          );
        }

        const ghost = await db.createGhostRecord({
          record_id: isNonEmptyString(body.record_id) ? body.record_id : crypto.randomUUID(),
          cartridge_id: body.cartridge_id,
          seed: body.seed,
          user_id: body.user_id,
          total_ms: Math.trunc(body.total_ms),
          trace_json: body.trace_json,
          verified_hash: body.verified_hash,
        });
        return jsonResponse({ ok: true, ghost }, 201);
      }

      return jsonResponse({ error: 'Not Found' }, 404);
    },
  };
}

let fallbackDb: CloudDb | null = null;

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const db =
      env.TURSO_DB_URL && env.TURSO_AUTH_TOKEN
        ? new TursoHttpDb(env.TURSO_DB_URL, env.TURSO_AUTH_TOKEN)
        : (fallbackDb ??= createInMemoryDb());
    return createApp(db).fetch(request);
  },
};
