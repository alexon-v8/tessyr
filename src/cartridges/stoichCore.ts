import type { CartridgeManifest } from '../types/tessyr';

export const STOICH_CORE_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Stoich-Core</title>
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
    .hdr h1 { margin: 0; font-size: 1.05rem; color: var(--amber); }
    .hdr .sub { font-size: 0.78rem; color: var(--muted); }
    .pill {
      display: inline-block;
      padding: 3px 9px;
      border-radius: 999px;
      font-size: 0.75rem;
      font-weight: 600;
      background: rgba(56, 189, 248, 0.12);
      border: 1px solid rgba(56, 189, 248, 0.35);
      color: var(--cyan);
    }
    .card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 12px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .heat-track {
      height: 12px;
      border-radius: 999px;
      background: #060d1f;
      border: 1px solid var(--border);
      overflow: hidden;
    }
    .heat-fill {
      height: 100%;
      width: 20%;
      background: linear-gradient(90deg, #10b981, #f59e0b, #ef4444);
      transition: width 0.3s;
    }
    .eq-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: center;
      gap: 8px;
      padding: 12px;
      background: #060d1f;
      border: 1px solid var(--border);
      border-radius: 10px;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 1rem;
    }
    .term {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      background: #0f172a;
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 4px 8px;
    }
    .step-btn {
      appearance: none;
      border: 1px solid var(--border);
      background: #131f38;
      color: var(--cyan);
      border-radius: 6px;
      width: 28px;
      height: 28px;
      font-weight: 700;
      cursor: pointer;
    }
    .row { display: flex; flex-wrap: wrap; gap: 8px; }
    button.choice {
      flex: 1 1 140px;
      appearance: none;
      border: 1px solid var(--border);
      background: #131f38;
      color: var(--text);
      border-radius: 9px;
      padding: 10px 12px;
      font-size: 0.86rem;
      font-weight: 600;
      cursor: pointer;
    }
    button.choice.active {
      border-color: var(--amber);
      background: rgba(245, 158, 11, 0.16);
      color: var(--amber);
    }
    button.primary {
      flex: 1 1 180px;
      appearance: none;
      border: 1px solid var(--cyan);
      background: rgba(56, 189, 248, 0.16);
      color: var(--cyan);
      border-radius: 10px;
      padding: 10px 14px;
      font-size: 0.9rem;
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
        <h1>Stoich-Core</h1>
        <div class="sub">Balance Coefficients &amp; Pick Limiting Reagent Before Thermal Runaway</div>
      </div>
      <span class="pill" id="lvl-pill">Reactor 1 / 3</span>
    </div>

    <div class="card">
      <div style="display:flex;justify-content:space-between;font-size:0.8rem;color:var(--muted);">
        <span>Core Thermal Load</span>
        <span id="heat-txt">20%</span>
      </div>
      <div class="heat-track"><div class="heat-fill" id="heat-fill"></div></div>
      <div class="eq-row" id="eq-row"></div>
      <div style="font-size:0.84rem;color:var(--cyan);" id="feed-txt"></div>
      <div class="row" id="lim-row"></div>
      <div class="row">
        <button id="btn-stabilize" class="primary">Stabilize Reactor</button>
        <button id="btn-next" class="choice" style="flex:0 1 auto;">Next Reaction</button>
      </div>
    </div>

    <div class="status" id="status-box">Adjust stoichiometric coefficients and select the limiting reagent.</div>
  </div>

  <script>
    (function() {
      var LEVELS = [
        {
          terms: ['H2', '+', 'O2', '->', 'H2O'],
          coeffIdx: [0, 2, 4],
          ans: [2, 1, 2],
          feed: 'Feedstock: 3.0 mol H2 and 2.0 mol O2',
          reactants: ['H2', 'O2'],
          limiting: 'H2'
        },
        {
          terms: ['Fe', '+', 'O2', '->', 'Fe2O3'],
          coeffIdx: [0, 2, 4],
          ans: [4, 3, 2],
          feed: 'Feedstock: 4.0 mol Fe and 4.0 mol O2',
          reactants: ['Fe', 'O2'],
          limiting: 'Fe'
        },
        {
          terms: ['CH4', '+', 'O2', '->', 'CO2', '+', 'H2O'],
          coeffIdx: [0, 2, 4, 6],
          ans: [1, 2, 1, 2],
          feed: 'Feedstock: 2.0 mol CH4 and 3.0 mol O2',
          reactants: ['CH4', 'O2'],
          limiting: 'O2'
        }
      ];

      var idx = 0;
      var coeffs = [];
      var selectedLim = '';
      var heat = 18;
      var startMs = Date.now();
      var lvlPill = document.getElementById('lvl-pill');
      var heatTxt = document.getElementById('heat-txt');
      var heatFill = document.getElementById('heat-fill');
      var eqRow = document.getElementById('eq-row');
      var feedTxt = document.getElementById('feed-txt');
      var limRow = document.getElementById('lim-row');
      var statusBox = document.getElementById('status-box');

      function setStatus(msg, cls) {
        statusBox.textContent = msg;
        statusBox.className = 'status' + (cls ? ' ' + cls : '');
      }

      function loadLevel(i) {
        idx = i % LEVELS.length;
        var lv = LEVELS[idx];
        coeffs = lv.ans.map(function() { return 1; });
        selectedLim = lv.reactants[0];
        heat = 18;
        startMs = Date.now();
        lvlPill.textContent = 'Reactor ' + (idx + 1) + ' / ' + LEVELS.length;
        feedTxt.textContent = lv.feed;
        renderEq();
        renderLim();
        setStatus('Balance the equation and pick the limiting reagent.', '');
      }

      function renderEq() {
        var lv = LEVELS[idx];
        eqRow.innerHTML = '';
        var cPtr = 0;
        for (var i = 0; i < lv.terms.length; i++) {
          var t = lv.terms[i];
          if (t === '+' || t === '->') {
            var op = document.createElement('span');
            op.textContent = t === '->' ? ' \u2192 ' : ' + ';
            op.style.color = '#94a3b8';
            eqRow.appendChild(op);
          } else {
            (function(pos) {
              var box = document.createElement('div');
              box.className = 'term';
              var bMinus = document.createElement('button');
              bMinus.className = 'step-btn';
              bMinus.textContent = '-';
              bMinus.addEventListener('click', function() {
                if (coeffs[pos] > 1) { coeffs[pos]--; renderEq(); }
              });
              var val = document.createElement('strong');
              val.textContent = String(coeffs[pos]);
              val.style.minWidth = '16px';
              val.style.textAlign = 'center';
              var bPlus = document.createElement('button');
              bPlus.className = 'step-btn';
              bPlus.textContent = '+';
              bPlus.addEventListener('click', function() {
                if (coeffs[pos] < 9) { coeffs[pos]++; renderEq(); }
              });
              var sp = document.createElement('span');
              sp.textContent = t;
              box.appendChild(bMinus);
              box.appendChild(val);
              box.appendChild(bPlus);
              box.appendChild(sp);
              eqRow.appendChild(box);
            })(cPtr++);
          }
        }
      }

      function renderLim() {
        var lv = LEVELS[idx];
        limRow.innerHTML = '';
        lv.reactants.forEach(function(r) {
          var btn = document.createElement('button');
          btn.className = 'choice' + (selectedLim === r ? ' active' : '');
          btn.textContent = 'Limiting Reagent: ' + r;
          btn.addEventListener('click', function() {
            selectedLim = r;
            renderLim();
          });
          limRow.appendChild(btn);
        });
      }

      setInterval(function() {
        heat = Math.min(100, heat + 1.5);
        heatTxt.textContent = Math.round(heat) + '%';
        heatFill.style.width = heat + '%';
        if (heat >= 100) {
          heat = 18;
          setStatus('Thermal runaway! Core vented — try balancing again.', 'warn');
        }
      }, 900);

      document.getElementById('btn-stabilize').addEventListener('click', async function() {
        var lv = LEVELS[idx];
        var balOk = lv.ans.every(function(a, i) { return coeffs[i] === a; });
        var limOk = selectedLim === lv.limiting;
        if (!balOk) {
          setStatus('Unbalanced atoms! Check your stoichiometric coefficients.', 'warn');
          return;
        }
        if (!limOk) {
          setStatus('Coefficients balanced, but wrong limiting reagent!', 'warn');
          return;
        }
        heat = 12;
        setStatus('Reactor stabilized! Submitting mastery...', 'ok');
        try {
          if (window.HubSDK && window.HubSDK.storage) {
            await window.HubSDK.storage.set('sc_last', String(idx + 1));
          }
          if (window.HubSDK && window.HubSDK.mastery) {
            var res = await window.HubSDK.mastery.submitAttempt({
              promptHash: 'sc_' + idx + '_' + coeffs.join('') + '_' + Date.now(),
              elapsedMs: Date.now() - startMs,
              difficulty: 2,
              score: 1.0
            });
            setStatus(res && res.accepted ? 'Reactor stabilized! Mastery verified (' + res.code + ').' : 'Reactor stabilized!', 'ok');
          }
        } catch (err) {
          setStatus('Stabilized! (' + err.message + ')', 'warn');
        }
      });

      document.getElementById('btn-next').addEventListener('click', function() {
        loadLevel(idx + 1);
      });

      if (window.HubSDK && window.HubSDK.lifecycle) {
        window.HubSDK.lifecycle.ready().catch(function() {});
      }
      loadLevel(0);
    })();
  </script>
</body>
</html>`;

export const STOICH_CORE_MANIFEST: CartridgeManifest = {
  id: 'devteam.stoich-core',
  version: '1.0.0',
  title: 'Stoich-Core: Reactor Balancer',
  hub: 'GameHub',
  subMode: 'study-game',
  topicTag: 'chem:stoichiometry',
  permissions: ['lifecycle', 'storage', 'mastery'],
  maxBundleBytes: 51200,
  antiCheat: {
    minSolveMs: 1200,
  },
  entryHtml: STOICH_CORE_HTML,
};
