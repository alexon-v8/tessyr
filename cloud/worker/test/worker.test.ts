import { describe, expect, it } from 'vitest';
import { createApp, createInMemoryDb } from '../src/index.js';

function makeJsonRequest(path: string, method: string, body?: unknown): Request {
  return new Request(`https://tessyr.workers.dev${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

describe('Tessyr Cloud Worker', () => {
  it('creates and fetches a profile under 1 KB', async () => {
    const app = createApp(createInMemoryDb());

    const createRes = await app.fetch(
      makeJsonRequest('/api/profiles', 'POST', {
        user_id: 'u-1',
        handle: 'alekhyo',
        display_name: 'Alekhyo',
        bio: 'Local-first math grinder',
        avatar_dna: 'dna:v1:0a1b2c',
        merkle_root: 'root-0',
        unlocked_bitmask: '0x01',
      })
    );
    expect(createRes.status).toBe(200);
    const created = (await createRes.json()) as { ok: boolean; profile: { handle: string } };
    expect(created.ok).toBe(true);
    expect(created.profile.handle).toBe('alekhyo');

    const getRes = await app.fetch(makeJsonRequest('/api/profiles/alekhyo', 'GET'));
    expect(getRes.status).toBe(200);
    const fetched = (await getRes.json()) as {
      ok: boolean;
      profile: { user_id: string; bio: string };
    };
    expect(fetched.profile.user_id).toBe('u-1');
    expect(fetched.profile.bio).toBe('Local-first math grinder');
  });

  it('updates DNA-Avatar via PATCH /api/profiles/:id/avatar', async () => {
    const app = createApp(createInMemoryDb());

    await app.fetch(
      makeJsonRequest('/api/profiles', 'POST', {
        user_id: 'u-2',
        handle: 'dna_user',
        display_name: 'DNA User',
        avatar_dna: 'dna:v1:initial',
      })
    );

    const patchRes = await app.fetch(
      makeJsonRequest('/api/profiles/u-2/avatar', 'PATCH', {
        avatar_dna: 'dna:v1:mutated-ff00aa',
      })
    );
    expect(patchRes.status).toBe(200);
    const patched = (await patchRes.json()) as {
      ok: boolean;
      profile: { avatar_dna: string };
    };
    expect(patched.ok).toBe(true);
    expect(patched.profile.avatar_dna).toBe('dna:v1:mutated-ff00aa');
  });

  it('accepts Merkle-Receipt-Sync upsert under 1 KB and rejects duplicate session_id with 409 Conflict', async () => {
    const app = createApp(createInMemoryDb());

    await app.fetch(
      makeJsonRequest('/api/profiles', 'POST', {
        user_id: 'u-3',
        handle: 'merkle_dev',
        display_name: 'Merkle Dev',
        avatar_dna: 'dna:v1:1234',
      })
    );

    const syncPayload = {
      user_id: 'u-3',
      merkle_root: 'abc123def456',
      unlocked_bitmask: '0x0f',
      session_id: 'sess-9001',
    };

    const firstSync = await app.fetch(makeJsonRequest('/api/sync/merkle', 'POST', syncPayload));
    expect(firstSync.status).toBe(200);
    const firstJson = (await firstSync.json()) as {
      ok: boolean;
      merkle_root: string;
      unlocked_bitmask: string;
    };
    expect(firstJson.ok).toBe(true);
    expect(firstJson.merkle_root).toBe('abc123def456');

    // Duplicate write with the same session_id must be rejected with 409 Conflict
    const secondSync = await app.fetch(makeJsonRequest('/api/sync/merkle', 'POST', syncPayload));
    expect(secondSync.status).toBe(409);
  });

  it('rejects payloads larger than 1024 bytes with 413 Payload Too Large', async () => {
    const app = createApp(createInMemoryDb());
    const oversized = 'x'.repeat(1100);

    const profileRes = await app.fetch(
      makeJsonRequest('/api/profiles', 'POST', {
        user_id: 'u-big',
        handle: 'big',
        display_name: oversized,
        avatar_dna: 'dna:v1:0',
      })
    );
    expect(profileRes.status).toBe(413);

    const merkleRes = await app.fetch(
      makeJsonRequest('/api/sync/merkle', 'POST', {
        user_id: 'u-big',
        merkle_root: oversized,
        unlocked_bitmask: '0x01',
        session_id: 'sess-big',
      })
    );
    expect(merkleRes.status).toBe(413);
  });

  it('supports bounties and ghost records endpoints', async () => {
    const app = createApp(createInMemoryDb());

    const createBounty = await app.fetch(
      makeJsonRequest('/api/bounties', 'POST', {
        author_id: 'u-1',
        topic_tag: 'calc-u-sub',
        problem_json: '{"q":"int x*sin(x^2) dx"}',
        stuck_line: 'du = 2x dx',
        reward_credits: 50,
      })
    );
    expect(createBounty.status).toBe(201);

    const listBounties = await app.fetch(makeJsonRequest('/api/bounties?topic_tag=calc-u-sub', 'GET'));
    expect(listBounties.status).toBe(200);
    const listed = (await listBounties.json()) as { bounties: Array<{ topic_tag: string }> };
    expect(listed.bounties).toHaveLength(1);
    expect(listed.bounties[0].topic_tag).toBe('calc-u-sub');

    const createGhost = await app.fetch(
      makeJsonRequest('/api/ghosts', 'POST', {
        cartridge_id: 'devteam.vector-breach',
        seed: 'seed-42',
        user_id: 'u-1',
        total_ms: 4210,
        trace_json: '[{"t":120,"op":"step"}]',
        verified_hash: 'sha256:deadbeef',
      })
    );
    expect(createGhost.status).toBe(201);
  });
});
