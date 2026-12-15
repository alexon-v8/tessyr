import type { CartridgeManifest } from '../types/tessyr';

export const CHRONO_GLITCH_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Chrono-Glitch</title>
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
      padding: 12px;
      background: var(--bg);
      color: var(--text);
      font-family: system-ui, -apple-system, sans-serif;
      line-height: 1.4;
    }
    .wrap {
      max-width: 760px;
      margin: 0 auto;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .hdr {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 10px 14px;
    }
    .hdr h1 { margin: 0; font-size: 1.05rem; color: var(--cyan); }
    .hdr .sub { font-size: 0.78rem; color: var(--muted); }
    .pill {
      display: inline-block;
      padding: 3px 9px;
      border-radius: 999px;
      font-size: 0.75rem;
      font-weight: 600;
      background: rgba(245, 158, 11, 0.12);
      border: 1px solid rgba(245, 158, 11, 0.35);
      color: var(--amber);
    }
    .card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 12px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .node-btn {
      appearance: none;
      width: 100%;
      text-align: left;
      border: 1px solid var(--border);
      background: #060d1f;
      color: var(--text);
      border-radius: 10px;
      padding: 11px 13px;
      font-size: 0.88rem;
      cursor: pointer;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
    }
    .node-btn:hover { border-color: var(--cyan); }
    .node-btn.hit { border-color: var(--emerald); background: rgba(16, 185, 129, 0.14); color: #6ee7b7; }
    .node-btn.miss { border-color: var(--danger); background: rgba(239, 68, 68, 0.14); color: #fca5a5; }
    .row { display: flex; flex-wrap: wrap; gap: 8px; justify-content: space-between; align-items: center; }
    button.primary {
      appearance: none;
      border: 1px solid var(--cyan);
      background: rgba(56, 189, 248, 0.16);
      color: var(--cyan);
      border-radius: 10px;
      padding: 9px 14px;
      font-size: 0.86rem;
      font-weight: 600;
      cursor: pointer;
    }
    .status {
      font-size: 0.83rem;
      color: var(--muted);
      padding: 9px 12px;
      border-radius: 10px;
      background: var(--surface);
      border: 1px solid var(--border);
    }
    .status.ok { border-color: rgba(16, 185, 129, 0.45); color: #6ee7b7; }
    .status.warn { border-color: rgba(239, 68, 68, 0.45); color: #fca5a5; }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="hdr">
      <div>
        <h1>Chrono-Glitch</h1>
        <div class="sub">Tap the Deliberate Anachronism or Broken Causal Link</div>
      </div>
      <span class="pill" id="timer-pill">0.0s</span>
    </div>

    <div class="card">
      <div class="row">
        <strong id="case-title" style="color:var(--cyan);">Case 1</strong>
        <button id="btn-next" class="primary">Next Case</button>
      </div>
      <div id="nodes-list" style="display:flex;flex-direction:column;gap:8px;"></div>
    </div>

    <div class="status" id="status-box">Inspect the sequence and tap the single glitch node.</div>
  </div>

  <script>
    (function() {
      var CASES = [
        {
          title: 'Industrial & Computing Timeline',
          nodes: [
            { text: '1769: James Watt patents improved steam engine condenser', glitch: false },
            { text: '1843: Ada Lovelace publishes algorithm for the Analytical Engine', glitch: false },
            { text: '1928: ARPANET transmits first packet-switched message', glitch: true, why: 'ARPANET first transmitted in 1969, not 1928!' },
            { text: '1947: Bardeen, Brattain & Shockley demonstrate the transistor', glitch: false }
          ]
        },
        {
          title: 'Central Dogma & Cellular Respiration',
          nodes: [
            { text: 'Glycolysis splits glucose into 2 pyruvate in the cytosol', glitch: false },
            { text: 'Pyruvate oxidation forms Acetyl-CoA entering the Krebs cycle', glitch: false },
            { text: 'Ribosomes transcribe DNA directly into ATP inside the lysosome', glitch: true, why: 'Ribosomes translate mRNA into polypeptides; ATP is made in mitochondria/cytosol!' },
            { text: 'Oxidative phosphorylation uses NADH/FADH2 along the inner mitochondrial membrane', glitch: false }
          ]
        },
        {
          title: 'Spaceflight Milestones',
          nodes: [
            { text: '1957: Sputnik 1 enters low Earth orbit', glitch: false },
            { text: '1961: Yuri Gagarin completes first human orbital flight', glitch: false },
            { text: '1969: Apollo 11 lands on the lunar surface', glitch: false },
            { text: '1975: James Webb Space Telescope launches to L2', glitch: true, why: 'JWST launched in December 2021, not 1975!' }
          ]
        }
      ];

      var idx = 0;
      var startMs = Date.now();
      var solved = false;
      var caseTitle = document.getElementById('case-title');
      var nodesList = document.getElementById('nodes-list');
      var statusBox = document.getElementById('status-box');
      var timerPill = document.getElementById('timer-pill');

      setInterval(function() {
        if (!solved) {
          timerPill.textContent = ((Date.now() - startMs) / 1000).toFixed(1) + 's';
        }
      }, 200);

      function setStatus(msg, cls) {
        statusBox.textContent = msg;
        statusBox.className = 'status' + (cls ? ' ' + cls : '');
      }

      function renderCase(i) {
        idx = i % CASES.length;
        solved = false;
        startMs = Date.now();
        var c = CASES[idx];
        caseTitle.textContent = 'Case ' + (idx + 1) + ': ' + c.title;
        nodesList.innerHTML = '';
        c.nodes.forEach(function(n, nIdx) {
          var btn = document.createElement('button');
          btn.className = 'node-btn';
          btn.innerHTML = '<span>' + (nIdx + 1) + '. ' + n.text + '</span><span style="color:var(--muted);font-size:0.75rem;">Inspect</span>';
          btn.addEventListener('click', async function() {
            if (solved) return;
            if (n.glitch) {
              solved = true;
              btn.classList.add('hit');
              setStatus('Glitch isolated: ' + n.why + ' Logging mastery...', 'ok');
              try {
                if (window.HubSDK && window.HubSDK.storage) {
                  await window.HubSDK.storage.set('cg_last', String(idx + 1));
                }
                if (window.HubSDK && window.HubSDK.mastery) {
                  var res = await window.HubSDK.mastery.submitAttempt({
                    promptHash: 'cg_' + idx + '_' + Date.now(),
                    elapsedMs: Date.now() - startMs,
                    difficulty: 2,
                    score: 1.0
                  });
                  setStatus('Glitch isolated: ' + n.why + (res && res.accepted ? ' (' + res.code + ')' : ''), 'ok');
                }
              } catch (err) {
                setStatus('Glitch isolated! (' + err.message + ')', 'ok');
              }
            } else {
              btn.classList.add('miss');
              setStatus('Not a glitch — that link is historically/biologically accurate.', 'warn');
            }
          });
          nodesList.appendChild(btn);
        });
        setStatus('Tap the single anachronism or broken causal link.', '');
      }

      document.getElementById('btn-next').addEventListener('click', function() {
        renderCase(idx + 1);
      });

      if (window.HubSDK && window.HubSDK.lifecycle) {
        window.HubSDK.lifecycle.ready().catch(function() {});
      }
      renderCase(0);
    })();
  </script>
</body>
</html>`;

export const CHRONO_GLITCH_MANIFEST: CartridgeManifest = {
  id: 'devteam.chrono-glitch',
  version: '1.0.0',
  title: 'Chrono-Glitch: Anomaly Hunter',
  hub: 'GameHub',
  subMode: 'study-game',
  topicTag: 'history:timelines',
  permissions: ['lifecycle', 'storage', 'mastery'],
  maxBundleBytes: 51200,
  antiCheat: {
    minSolveMs: 1200,
  },
  entryHtml: CHRONO_GLITCH_HTML,
};
