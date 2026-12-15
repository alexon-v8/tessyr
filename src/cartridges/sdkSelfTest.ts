import type { CartridgeManifest } from '../types/tessyr';

export const SDK_SELFTEST_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>SDK Self-Test Cartridge</title>
  <style>
    :root {
      color-scheme: dark;
      --bg: #020617;
      --surface: #0f172a;
      --border: #1e293b;
      --text: #f8fafc;
      --muted: #94a3b8;
      --cyan: #38bdf8;
      --amber: #f59e0b;
      --emerald: #10b981;
      --danger: #ef4444;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 16px;
      background: var(--bg);
      color: var(--text);
      font-family: system-ui, -apple-system, sans-serif;
      line-height: 1.45;
    }
    .wrap {
      max-width: 680px;
      margin: 0 auto;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 14px;
    }
    h1 {
      margin: 0 0 4px;
      font-size: 1.1rem;
      color: var(--cyan);
    }
    .sub {
      margin: 0;
      font-size: 0.85rem;
      color: var(--muted);
    }
    .grid {
      display: grid;
      grid-template-columns: 1fr;
      gap: 8px;
    }
    @media (min-width: 520px) {
      .grid { grid-template-columns: 1fr 1fr; }
    }
    button {
      appearance: none;
      border: 1px solid var(--border);
      background: #131f38;
      color: var(--text);
      border-radius: 10px;
      padding: 11px 12px;
      font-size: 0.88rem;
      font-weight: 600;
      cursor: pointer;
      text-align: left;
      transition: border-color 0.15s, background 0.15s;
    }
    button:hover {
      border-color: var(--cyan);
      background: #172542;
    }
    button.primary {
      border-color: rgba(56, 189, 248, 0.5);
      background: rgba(56, 189, 248, 0.12);
      color: var(--cyan);
    }
    button.danger {
      border-color: rgba(239, 68, 68, 0.5);
      background: rgba(239, 68, 68, 0.12);
      color: #fca5a5;
    }
    .kv-banner {
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 0.8rem;
      color: var(--amber);
      background: rgba(245, 158, 11, 0.08);
      border: 1px solid rgba(245, 158, 11, 0.25);
      border-radius: 8px;
      padding: 8px 10px;
      word-break: break-all;
    }
    pre {
      margin: 0;
      padding: 12px;
      background: #060d1f;
      border: 1px solid var(--border);
      border-radius: 10px;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 0.78rem;
      color: #cbd5e1;
      white-space: pre-wrap;
      word-break: break-word;
      max-height: 240px;
      overflow-y: auto;
    }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="card">
      <h1>Tessyr HubSDK v1.0 Self-Test</h1>
      <p class="sub">Sandboxed iframe (<code>allow-scripts</code>) · Kinematics I · Anti-Cheat &amp; Watchdog Probe</p>
    </div>

    <div class="kv-banner" id="kv-status">Loading persisted KV value...</div>

    <div class="card">
      <div class="grid">
        <button id="btn-kv" class="primary">1. Test KV Save &amp; Load</button>
        <button id="btn-mastery" class="primary">2. Submit Valid Mastery</button>
        <button id="btn-anticheat">3. Test Too-Fast / Duplicate</button>
        <button id="btn-ai">4. Test Unauthorized AI Call</button>
        <button id="btn-csp">5. Test CSP Network Block</button>
        <button id="btn-loop" class="danger">6. Trigger Infinite Loop (2.5s Watchdog)</button>
      </div>
    </div>

    <pre id="log">[init] Booting HubSDK self-test cartridge...</pre>
  </div>

  <script>
    (function() {
      var logEl = document.getElementById('log');
      var kvEl = document.getElementById('kv-status');
      var lastValidHash = null;

      function appendLog(label, payload) {
        var line = '[' + new Date().toLocaleTimeString() + '] ' + label;
        if (payload !== undefined) {
          line += ': ' + (typeof payload === 'string' ? payload : JSON.stringify(payload));
        }
        logEl.textContent = line + '\\n' + logEl.textContent;
      }

      async function refreshKvBanner() {
        try {
          var val = await window.HubSDK.storage.get('selftest_key');
          kvEl.textContent = val
            ? 'Persisted selftest_key: ' + val
            : 'Persisted selftest_key: (none yet — click Test KV Save & Load)';
        } catch (err) {
          kvEl.textContent = 'KV read error: ' + err.message;
        }
      }

      window.HubSDK.lifecycle.ready()
        .then(function(res) {
          appendLog('lifecycle.ready', res);
          return refreshKvBanner();
        })
        .catch(function(err) {
          appendLog('lifecycle.ready ERROR', err.message);
        });

      document.getElementById('btn-kv').addEventListener('click', async function() {
        try {
          var value = 'kv_ok_' + new Date().toISOString();
          await window.HubSDK.storage.set('selftest_key', value);
          var readBack = await window.HubSDK.storage.get('selftest_key');
          await refreshKvBanner();
          appendLog('KV Save & Load', { wrote: value, readBack: readBack, match: value === readBack });
        } catch (err) {
          appendLog('KV ERROR', err.message);
        }
      });

      document.getElementById('btn-mastery').addEventListener('click', async function() {
        try {
          var hash = 'kinematics_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
          lastValidHash = hash;
          var res = await window.HubSDK.mastery.submitAttempt({
            promptHash: hash,
            elapsedMs: 1500,
            difficulty: 1,
            score: 1.0
          });
          appendLog('Valid Mastery', res);
        } catch (err) {
          appendLog('Valid Mastery ERROR', err.message);
        }
      });

      document.getElementById('btn-anticheat').addEventListener('click', async function() {
        try {
          var fastRes = await window.HubSDK.mastery.submitAttempt({
            promptHash: 'fast_' + Date.now(),
            elapsedMs: 250,
            difficulty: 1,
            score: 1.0
          });
          appendLog('Anti-Cheat TOO_FAST', fastRes);

          var dupHash = lastValidHash || ('dup_' + Date.now());
          if (!lastValidHash) {
            await window.HubSDK.mastery.submitAttempt({
              promptHash: dupHash,
              elapsedMs: 1500,
              difficulty: 1,
              score: 1.0
            });
            lastValidHash = dupHash;
          }
          var dupRes = await window.HubSDK.mastery.submitAttempt({
            promptHash: dupHash,
            elapsedMs: 1500,
            difficulty: 1,
            score: 1.0
          });
          appendLog('Anti-Cheat DUPLICATE_HASH', dupRes);
        } catch (err) {
          appendLog('Anti-Cheat ERROR', err.message);
        }
      });

      document.getElementById('btn-ai').addEventListener('click', async function() {
        try {
          var res = await window.HubSDK.ai.reason('test');
          appendLog('Unexpected AI success', res);
        } catch (err) {
          appendLog('Unauthorized AI Blocked (Expected)', { code: err.code, message: err.message });
        }
      });

      document.getElementById('btn-csp').addEventListener('click', async function() {
        try {
          var res = await fetch('https://example.com');
          appendLog('Unexpected fetch success', res.status);
        } catch (err) {
          appendLog('CSP Network Block (Expected)', err.message || String(err));
        }
      });

      document.getElementById('btn-loop').addEventListener('click', function() {
        appendLog('Infinite Loop', 'Locking guest thread now — host watchdog should halt within ~2.5-4.5s...');
        setTimeout(function() {
          while (true) {}
        }, 30);
      });
    })();
  </script>
</body>
</html>`;

export const SDK_SELFTEST_MANIFEST: CartridgeManifest = {
  id: 'devteam.sdk-selftest',
  version: '1.0.0',
  title: 'SDK Self-Test & Kinematics I',
  hub: 'GameHub',
  subMode: 'study-game',
  topicTag: 'physics:kinematics',
  permissions: ['lifecycle', 'storage', 'mastery', 'telemetry'],
  maxBundleBytes: 153600,
  antiCheat: {
    minSolveMs: 1000,
  },
  entryHtml: SDK_SELFTEST_HTML,
};
