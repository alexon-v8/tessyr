import type { CartridgeManifest } from '../types/tessyr';

export const CIRCUIT_ZERO_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Circuit-Zero</title>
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
      max-width: 780px;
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
    .tabs {
      display: flex;
      gap: 6px;
    }
    .tab-btn {
      appearance: none;
      border: 1px solid var(--border);
      background: #131f38;
      color: var(--muted);
      border-radius: 9px;
      padding: 8px 12px;
      font-size: 0.84rem;
      font-weight: 600;
      cursor: pointer;
    }
    .tab-btn.active {
      border-color: var(--cyan);
      background: rgba(56, 189, 248, 0.16);
      color: var(--cyan);
    }
    .card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 12px;
    }
    svg.board {
      display: block;
      width: 100%;
      height: auto;
      aspect-ratio: 600 / 260;
      background: #040b1c;
      border: 1px solid var(--border);
      border-radius: 10px;
    }
    .controls {
      display: grid;
      grid-template-columns: 1fr;
      gap: 10px;
    }
    @media (min-width: 540px) {
      .controls { grid-template-columns: 1fr 1fr; }
    }
    .ctrl-box {
      background: #060d1f;
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 10px;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    button.toggle {
      appearance: none;
      border: 1px solid var(--border);
      background: #131f38;
      color: var(--text);
      border-radius: 8px;
      padding: 9px 12px;
      font-size: 0.85rem;
      font-weight: 600;
      cursor: pointer;
    }
    button.toggle.on {
      border-color: var(--emerald);
      background: rgba(16, 185, 129, 0.14);
      color: #6ee7b7;
    }
    button.toggle.danger-on {
      border-color: var(--danger);
      background: rgba(239, 68, 68, 0.18);
      color: #fca5a5;
    }
    input[type="range"] {
      width: 100%;
      accent-color: var(--cyan);
      height: 26px;
    }
    .readout {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      justify-content: space-between;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 0.86rem;
      padding: 9px 12px;
      border-radius: 10px;
      background: #060d1f;
      border: 1px solid var(--border);
    }
    .warn-banner {
      display: none;
      padding: 10px 12px;
      border-radius: 10px;
      background: rgba(239, 68, 68, 0.18);
      border: 1px solid var(--danger);
      color: #fecaca;
      font-weight: 700;
      font-size: 0.86rem;
    }
    .warn-banner.show { display: block; }
    .gate-row {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    table.truth {
      width: 100%;
      border-collapse: collapse;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 0.82rem;
    }
    table.truth th, table.truth td {
      border: 1px solid var(--border);
      padding: 6px 10px;
      text-align: center;
    }
    table.truth tr.active-row {
      background: rgba(56, 189, 248, 0.16);
      color: var(--cyan);
      font-weight: 700;
    }
    .footer-bar {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
    }
    button.primary {
      appearance: none;
      border: 1px solid var(--cyan);
      background: rgba(56, 189, 248, 0.16);
      color: var(--cyan);
      border-radius: 10px;
      padding: 10px 14px;
      font-size: 0.88rem;
      font-weight: 600;
      cursor: pointer;
    }
    .hidden { display: none; }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="hdr">
      <div>
        <h1>Circuit-Zero</h1>
        <div class="sub">DC Breadboard (Ohm's Law) &amp; Logic Gate Lab</div>
      </div>
      <div class="tabs">
        <button id="tab-dc" class="tab-btn active">DC Breadboard</button>
        <button id="tab-logic" class="tab-btn">Logic Gate Lab</button>
      </div>
    </div>

    <div id="dc-pane" style="display:flex;flex-direction:column;gap:10px;">
      <div class="warn-banner" id="short-warn">
        SHORT-CIRCUIT SPARK WARNING! Bypass closed or R = 0 ohm across 9V source — infinite current surge!
      </div>

      <div class="card">
        <svg id="dc-svg" class="board" viewBox="0 0 600 260" aria-label="DC Breadboard">
          <!-- Main loop -->
          <rect x="70" y="45" width="460" height="170" rx="14" fill="none" stroke="#334155" stroke-width="4" />
          <!-- Short-circuit bypass branch -->
          <path id="bypass-wire" d="M 190 45 L 190 130 L 410 130 L 410 45" fill="none" stroke="#475569" stroke-width="3" stroke-dasharray="6 4" />
          <!-- 9V Battery on left -->
          <rect x="44" y="95" width="52" height="70" rx="8" fill="#0f172a" stroke="#f59e0b" stroke-width="2" />
          <text x="70" y="126" fill="#f59e0b" font-size="13" font-weight="700" text-anchor="middle">9V</text>
          <text x="70" y="144" fill="#94a3b8" font-size="10" text-anchor="middle">DC</text>
          <!-- Main Switch top-left -->
          <rect x="115" y="28" width="60" height="34" rx="6" fill="#0f172a" stroke="#38bdf8" stroke-width="1.5" />
          <text id="sw-svg-txt" x="145" y="49" fill="#38bdf8" font-size="11" font-weight="700" text-anchor="middle">SW: ON</text>
          <!-- Resistor top-right -->
          <rect x="260" y="28" width="90" height="34" rx="6" fill="#0f172a" stroke="#94a3b8" stroke-width="1.5" />
          <text id="res-svg-txt" x="305" y="49" fill="#f8fafc" font-size="11" font-family="monospace" text-anchor="middle">R=300&#937;</text>
          <!-- LED on right -->
          <circle id="led-glow" cx="530" cy="130" r="28" fill="rgba(56,189,248,0.18)" />
          <circle id="led-bulb" cx="530" cy="130" r="14" fill="#38bdf8" stroke="#e2e8f0" stroke-width="2" />
          <text x="530" y="160" fill="#94a3b8" font-size="10" text-anchor="middle">LED</text>
          <!-- Bypass switch label -->
          <rect x="255" y="114" width="90" height="30" rx="6" fill="#0f172a" stroke="#ef4444" stroke-width="1.5" />
          <text id="byp-svg-txt" x="300" y="133" fill="#94a3b8" font-size="10" font-weight="700" text-anchor="middle">BYPASS: OFF</text>
          <!-- Animated flow dots -->
          <g id="flow-dots"></g>
          <!-- Short spark group -->
          <g id="spark-fx" visibility="hidden">
            <polygon points="300,104 308,120 324,116 312,130 322,146 304,136 292,150 294,132 278,124 294,118" fill="#f59e0b" stroke="#ef4444" stroke-width="2" />
          </g>
        </svg>
      </div>

      <div class="controls">
        <div class="ctrl-box">
          <div style="display:flex;justify-content:space-between;font-size:0.84rem;">
            <span>Resistor (R)</span>
            <strong id="r-val" style="color:var(--cyan);">300 &Omega;</strong>
          </div>
          <input id="r-slider" type="range" min="0" max="1000" step="10" value="300" />
        </div>
        <div class="ctrl-box" style="flex-direction:row;align-items:center;justify-content:space-between;gap:8px;">
          <button id="btn-sw" class="toggle on" style="flex:1;">Main Switch: CLOSED</button>
          <button id="btn-bypass" class="toggle" style="flex:1;">Bypass: OPEN</button>
        </div>
      </div>

      <div class="readout" id="dc-readout">
        <span>V = 9.0 V</span>
        <span id="i-read">I = 30.0 mA</span>
        <span id="p-read">P = 0.270 W</span>
      </div>
    </div>

    <div id="logic-pane" class="hidden" style="display:flex;flex-direction:column;gap:10px;">
      <div class="card">
        <div class="gate-row" id="gate-row" style="margin-bottom:10px;">
          <button class="tab-btn active" data-gate="AND">AND</button>
          <button class="tab-btn" data-gate="OR">OR</button>
          <button class="tab-btn" data-gate="XOR">XOR</button>
          <button class="tab-btn" data-gate="NOT">NOT</button>
        </div>
        <svg id="logic-svg" class="board" viewBox="0 0 600 210" aria-label="Logic Gate Lab">
          <line id="wire-a" x1="60" y1="65" x2="230" y2="65" stroke="#38bdf8" stroke-width="5" />
          <line id="wire-b" x1="60" y1="145" x2="230" y2="145" stroke="#334155" stroke-width="5" />
          <line id="wire-out" x1="360" y1="105" x2="500" y2="105" stroke="#334155" stroke-width="5" />
          <rect x="230" y="45" width="130" height="120" rx="16" fill="#0f172a" stroke="#38bdf8" stroke-width="2.5" />
          <text id="gate-svg-lbl" x="295" y="112" fill="#f8fafc" font-size="22" font-weight="700" text-anchor="middle">AND</text>
          <text id="a-svg-lbl" x="40" y="70" fill="#f8fafc" font-size="14" font-family="monospace" text-anchor="middle">A=1</text>
          <text id="b-svg-lbl" x="40" y="150" fill="#94a3b8" font-size="14" font-family="monospace" text-anchor="middle">B=0</text>
          <circle id="out-led" cx="530" cy="105" r="22" fill="#1e293b" stroke="#94a3b8" stroke-width="2" />
          <text id="out-svg-lbl" x="530" y="148" fill="#f8fafc" font-size="13" font-family="monospace" text-anchor="middle">OUT=0</text>
        </svg>
      </div>

      <div class="controls">
        <div class="ctrl-box" style="flex-direction:row;gap:8px;">
          <button id="btn-in-a" class="toggle on" style="flex:1;">Input A: 1</button>
          <button id="btn-in-b" class="toggle" style="flex:1;">Input B: 0</button>
        </div>
        <div class="ctrl-box">
          <table class="truth" id="truth-table"></table>
        </div>
      </div>
    </div>

    <div class="card footer-bar">
      <button id="btn-mastery" class="primary">Log Lab Mastery</button>
      <span id="status-text" style="font-size:0.82rem;color:var(--muted);">Experiment with Ohm's Law or Logic Gates, then log mastery.</span>
    </div>
  </div>

  <script>
    (function() {
      var mode = 'dc';
      var swClosed = true;
      var bypassClosed = false;
      var R = 300;
      var V = 9;
      var inA = 1;
      var inB = 0;
      var gate = 'AND';
      var startMs = Date.now();
      var dotPhase = 0;

      var dcPane = document.getElementById('dc-pane');
      var logicPane = document.getElementById('logic-pane');
      var tabDc = document.getElementById('tab-dc');
      var tabLogic = document.getElementById('tab-logic');
      var shortWarn = document.getElementById('short-warn');
      var rSlider = document.getElementById('r-slider');
      var rVal = document.getElementById('r-val');
      var btnSw = document.getElementById('btn-sw');
      var btnBypass = document.getElementById('btn-bypass');
      var iRead = document.getElementById('i-read');
      var pRead = document.getElementById('p-read');
      var swSvgTxt = document.getElementById('sw-svg-txt');
      var resSvgTxt = document.getElementById('res-svg-txt');
      var bypSvgTxt = document.getElementById('byp-svg-txt');
      var ledGlow = document.getElementById('led-glow');
      var ledBulb = document.getElementById('led-bulb');
      var sparkFx = document.getElementById('spark-fx');
      var flowDots = document.getElementById('flow-dots');
      var statusText = document.getElementById('status-text');

      var wireA = document.getElementById('wire-a');
      var wireB = document.getElementById('wire-b');
      var wireOut = document.getElementById('wire-out');
      var gateSvgLbl = document.getElementById('gate-svg-lbl');
      var aSvgLbl = document.getElementById('a-svg-lbl');
      var bSvgLbl = document.getElementById('b-svg-lbl');
      var outLed = document.getElementById('out-led');
      var outSvgLbl = document.getElementById('out-svg-lbl');
      var btnInA = document.getElementById('btn-in-a');
      var btnInB = document.getElementById('btn-in-b');
      var truthTable = document.getElementById('truth-table');

      function setMode(m) {
        mode = m;
        tabDc.classList.toggle('active', m === 'dc');
        tabLogic.classList.toggle('active', m === 'logic');
        dcPane.classList.toggle('hidden', m !== 'dc');
        logicPane.classList.toggle('hidden', m !== 'logic');
        dcPane.style.display = m === 'dc' ? 'flex' : 'none';
        logicPane.style.display = m === 'logic' ? 'flex' : 'none';
      }

      tabDc.addEventListener('click', function() { setMode('dc'); });
      tabLogic.addEventListener('click', function() { setMode('logic'); });

      function updateDc() {
        var isShort = swClosed && (bypassClosed || R === 0);
        shortWarn.classList.toggle('show', isShort);
        sparkFx.setAttribute('visibility', isShort ? 'visible' : 'hidden');
        swSvgTxt.textContent = swClosed ? 'SW: ON' : 'SW: OFF';
        resSvgTxt.textContent = 'R=' + R + ' ohm';
        bypSvgTxt.textContent = bypassClosed ? 'BYPASS: ON' : 'BYPASS: OFF';

        if (!swClosed) {
          iRead.textContent = 'I = 0.0 mA (Open)';
          pRead.textContent = 'P = 0.000 W';
          ledGlow.setAttribute('fill', 'rgba(56,189,248,0)');
          ledBulb.setAttribute('fill', '#1e293b');
        } else if (isShort) {
          iRead.textContent = 'I = SURGE (SHORT!)';
          pRead.textContent = 'P = OVERLOAD';
          ledGlow.setAttribute('fill', 'rgba(239,68,68,0.2)');
          ledBulb.setAttribute('fill', '#ef4444');
        } else {
          var I = V / R;
          var P = V * I;
          iRead.textContent = 'I = ' + (I * 1000).toFixed(1) + ' mA';
          pRead.textContent = 'P = ' + P.toFixed(3) + ' W';
          var alpha = Math.min(0.65, Math.max(0.08, I * 8));
          ledGlow.setAttribute('fill', 'rgba(56,189,248,' + alpha.toFixed(2) + ')');
          ledBulb.setAttribute('fill', '#38bdf8');
        }
      }

      function pointOnLoop(t) {
        var p = ((t % 1) + 1) % 1;
        if (p < 0.35) {
          return { x: 70 + (p / 0.35) * 460, y: 45 };
        } else if (p < 0.5) {
          return { x: 530, y: 45 + ((p - 0.35) / 0.15) * 170 };
        } else if (p < 0.85) {
          return { x: 530 - ((p - 0.5) / 0.35) * 460, y: 215 };
        } else {
          return { x: 70, y: 215 - ((p - 0.85) / 0.15) * 170 };
        }
      }

      function animLoop() {
        if (mode === 'dc' && swClosed) {
          var isShort = bypassClosed || R === 0;
          var speed = isShort ? 0.015 : Math.min(0.012, Math.max(0.0015, (V / Math.max(10, R)) * 0.04));
          dotPhase = (dotPhase + speed) % 1;
          while (flowDots.firstChild) flowDots.removeChild(flowDots.firstChild);
          var ns = 'http://www.w3.org/2000/svg';
          for (var i = 0; i < 8; i++) {
            var pt = pointOnLoop(dotPhase + i / 8);
            var c = document.createElementNS(ns, 'circle');
            c.setAttribute('cx', pt.x.toFixed(1));
            c.setAttribute('cy', pt.y.toFixed(1));
            c.setAttribute('r', '4');
            c.setAttribute('fill', isShort ? '#ef4444' : '#38bdf8');
            flowDots.appendChild(c);
          }
        } else {
          while (flowDots.firstChild) flowDots.removeChild(flowDots.firstChild);
        }
        requestAnimationFrame(animLoop);
      }

      rSlider.addEventListener('input', function() {
        R = parseInt(rSlider.value, 10);
        rVal.textContent = R + ' ohm';
        updateDc();
      });

      btnSw.addEventListener('click', function() {
        swClosed = !swClosed;
        btnSw.textContent = swClosed ? 'Main Switch: CLOSED' : 'Main Switch: OPEN';
        btnSw.classList.toggle('on', swClosed);
        updateDc();
      });

      btnBypass.addEventListener('click', function() {
        bypassClosed = !bypassClosed;
        btnBypass.textContent = bypassClosed ? 'Bypass: CLOSED' : 'Bypass: OPEN';
        btnBypass.classList.toggle('danger-on', bypassClosed);
        updateDc();
      });

      function evalGate(g, a, b) {
        if (g === 'AND') return a & b;
        if (g === 'OR') return a | b;
        if (g === 'XOR') return a ^ b;
        return a ? 0 : 1;
      }

      function updateLogic() {
        var out = evalGate(gate, inA, inB);
        gateSvgLbl.textContent = gate;
        aSvgLbl.textContent = 'A=' + inA;
        bSvgLbl.textContent = gate === 'NOT' ? 'B=N/A' : 'B=' + inB;
        wireA.setAttribute('stroke', inA ? '#38bdf8' : '#334155');
        wireB.setAttribute('stroke', gate === 'NOT' ? '#1e293b' : (inB ? '#38bdf8' : '#334155'));
        wireOut.setAttribute('stroke', out ? '#10b981' : '#334155');
        outLed.setAttribute('fill', out ? '#10b981' : '#1e293b');
        outSvgLbl.textContent = 'OUT=' + out;
        btnInA.textContent = 'Input A: ' + inA;
        btnInA.classList.toggle('on', inA === 1);
        btnInB.textContent = 'Input B: ' + inB;
        btnInB.classList.toggle('on', inB === 1);
        btnInB.disabled = gate === 'NOT';

        var rows = gate === 'NOT' ? [[0, '-', evalGate('NOT', 0, 0)], [1, '-', evalGate('NOT', 1, 0)]] : [
          [0, 0, evalGate(gate, 0, 0)],
          [0, 1, evalGate(gate, 0, 1)],
          [1, 0, evalGate(gate, 1, 0)],
          [1, 1, evalGate(gate, 1, 1)]
        ];
        var html = '<tr><th>A</th><th>B</th><th>OUT</th></tr>';
        for (var i = 0; i < rows.length; i++) {
          var r = rows[i];
          var match = r[0] === inA && (gate === 'NOT' || r[1] === inB);
          html += '<tr class="' + (match ? 'active-row' : '') + '"><td>' + r[0] + '</td><td>' + r[1] + '</td><td>' + r[2] + '</td></tr>';
        }
        truthTable.innerHTML = html;
      }

      document.getElementById('gate-row').addEventListener('click', function(e) {
        var btn = e.target.closest('[data-gate]');
        if (!btn) return;
        gate = btn.getAttribute('data-gate');
        var all = document.querySelectorAll('#gate-row [data-gate]');
        for (var i = 0; i < all.length; i++) all[i].classList.toggle('active', all[i] === btn);
        updateLogic();
      });

      btnInA.addEventListener('click', function() { inA = inA ? 0 : 1; updateLogic(); });
      btnInB.addEventListener('click', function() { inB = inB ? 0 : 1; updateLogic(); });

      document.getElementById('btn-mastery').addEventListener('click', async function() {
        statusText.textContent = 'Submitting lab mastery...';
        try {
          if (window.HubSDK && window.HubSDK.storage) {
            await window.HubSDK.storage.set('cz_last', JSON.stringify({ mode: mode, R: R, gate: gate }));
          }
          var res = await window.HubSDK.mastery.submitAttempt({
            promptHash: 'cz_' + mode + '_' + gate + '_' + R + '_' + Date.now(),
            elapsedMs: Date.now() - startMs,
            difficulty: 2,
            score: 1.0
          });
          statusText.textContent = res && res.accepted
            ? 'Lab Mastery verified (' + res.code + ')!'
            : 'Result: ' + (res ? res.message : 'recorded');
        } catch (err) {
          statusText.textContent = 'Error: ' + err.message;
        }
      });

      if (window.HubSDK && window.HubSDK.lifecycle) {
        window.HubSDK.lifecycle.ready().catch(function() {});
      }

      setMode('dc');
      updateDc();
      updateLogic();
      requestAnimationFrame(animLoop);
    })();
  </script>
</body>
</html>`;

export const CIRCUIT_ZERO_MANIFEST: CartridgeManifest = {
  id: 'devteam.circuit-zero',
  version: '1.0.0',
  title: 'Circuit-Zero: DC & Logic Breadboard',
  hub: 'LabHub',
  topicTag: 'physics:circuits',
  permissions: ['lifecycle', 'storage', 'mastery'],
  maxBundleBytes: 51200,
  antiCheat: {
    minSolveMs: 1200,
  },
  entryHtml: CIRCUIT_ZERO_HTML,
};
