import type { CartridgeManifest } from '../types/tessyr';

export const LOGIC_SIEGE_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Logic-Siege</title>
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
      background: rgba(56, 189, 248, 0.12);
      border: 1px solid rgba(56, 189, 248, 0.35);
      color: var(--cyan);
    }
    .pill.amber {
      background: rgba(245, 158, 11, 0.12);
      border-color: rgba(245, 158, 11, 0.35);
      color: var(--amber);
    }
    canvas {
      display: block;
      width: 100%;
      height: auto;
      aspect-ratio: 600 / 230;
      background: #040b1c;
      border: 1px solid var(--border);
      border-radius: 12px;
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
    .row {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;
    }
    button {
      appearance: none;
      border: 1px solid var(--border);
      background: #131f38;
      color: var(--text);
      border-radius: 9px;
      padding: 9px 13px;
      font-size: 0.86rem;
      font-weight: 600;
      cursor: pointer;
      min-height: 40px;
    }
    button.active {
      border-color: var(--amber);
      background: rgba(245, 158, 11, 0.16);
      color: var(--amber);
    }
    button.bit-on {
      border-color: var(--cyan);
      background: rgba(56, 189, 248, 0.18);
      color: var(--cyan);
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    }
    button.fire {
      flex: 1 1 150px;
      border-color: var(--cyan);
      background: rgba(56, 189, 248, 0.16);
      color: var(--cyan);
    }
    .preview {
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 0.86rem;
      padding: 8px 10px;
      border-radius: 8px;
      background: #060d1f;
      border: 1px solid var(--border);
      color: #cbd5e1;
    }
    .status {
      font-size: 0.83rem;
      color: var(--muted);
      padding: 8px 12px;
      border-radius: 10px;
      background: var(--surface);
      border: 1px solid var(--border);
    }
    .status.ok {
      border-color: rgba(16, 185, 129, 0.45);
      color: #6ee7b7;
    }
    .status.warn {
      border-color: rgba(245, 158, 11, 0.45);
      color: #fcd34d;
    }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="hdr">
      <div>
        <h1>Logic-Siege</h1>
        <div class="sub">Binary Packet Tower Defense · Neutralize waves with XOR / NAND / AND</div>
      </div>
      <div style="display:flex;gap:6px;">
        <span class="pill" id="wave-pill">Wave 1</span>
        <span class="pill amber" id="core-pill">Core: 100%</span>
      </div>
    </div>

    <canvas id="arena" width="600" height="230"></canvas>

    <div class="card">
      <div class="row">
        <span style="font-size:0.82rem;color:var(--muted);">Tower Gate:</span>
        <button class="gate-btn active" data-gate="XOR">XOR (&rarr; 0000)</button>
        <button class="gate-btn" data-gate="NAND">NAND (&rarr; 1111)</button>
        <button class="gate-btn" data-gate="AND">AND (&rarr; 0000)</button>
      </div>
      <div class="row">
        <span style="font-size:0.82rem;color:var(--muted);">Key Bits:</span>
        <button class="bit-btn bit-on" data-idx="0">1</button>
        <button class="bit-btn" data-idx="1">0</button>
        <button class="bit-btn bit-on" data-idx="2">1</button>
        <button class="bit-btn" data-idx="3">0</button>
        <button id="btn-fire" class="fire">Fire Gate Pulse</button>
        <button id="btn-reset">New Wave</button>
      </div>
      <div class="preview" id="preview">Target: 1010 XOR 1010 = 0000 (NEUTRALIZED)</div>
    </div>

    <div class="status" id="status-box">Select gate + 4-bit key, then Fire Gate Pulse to neutralize the lead packet.</div>
  </div>

  <script>
    (function() {
      var WAVES = [
        ['1010', '1100', '0110', '1111'],
        ['0101', '1001', '1110', '0011'],
        ['1011', '0111', '1101', '1000']
      ];
      var canvas = document.getElementById('arena');
      var ctx = canvas.getContext('2d');
      var wavePill = document.getElementById('wave-pill');
      var corePill = document.getElementById('core-pill');
      var previewEl = document.getElementById('preview');
      var statusBox = document.getElementById('status-box');

      var waveIdx = 0;
      var coreHp = 100;
      var gate = 'XOR';
      var keyBits = [1, 0, 1, 0];
      var packets = [];
      var spawnQueue = [];
      var spawnTimer = 0;
      var clearedCount = 0;
      var startMs = Date.now();
      var lastFrame = performance.now();

      function bitsToStr(arr) { return arr.join(''); }

      function evalBit(g, a, b) {
        if (g === 'XOR') return a ^ b;
        if (g === 'AND') return a & b;
        return (a & b) ? 0 : 1;
      }

      function applyGate(g, pktStr, keyArr) {
        var out = '';
        for (var i = 0; i < 4; i++) {
          var pb = pktStr.charCodeAt(i) === 49 ? 1 : 0;
          out += String(evalBit(g, pb, keyArr[i]));
        }
        return out;
      }

      function isNeutralized(g, outStr) {
        return g === 'NAND' ? outStr === '1111' : outStr === '0000';
      }

      function startWave(idx) {
        waveIdx = idx % WAVES.length;
        spawnQueue = WAVES[waveIdx].slice();
        packets = [];
        clearedCount = 0;
        spawnTimer = 0.2;
        startMs = Date.now();
        wavePill.textContent = 'Wave ' + (waveIdx + 1);
        corePill.textContent = 'Core: ' + coreHp + '%';
        setStatus('Wave ' + (waveIdx + 1) + ' inbound! Neutralize all 4 binary packets.', '');
        updatePreview();
      }

      function setStatus(msg, cls) {
        statusBox.textContent = msg;
        statusBox.className = 'status' + (cls ? ' ' + cls : '');
      }

      function updatePreview() {
        var lead = packets.length > 0 ? packets[0].bits : (spawnQueue[0] || '0000');
        var res = applyGate(gate, lead, keyBits);
        var ok = isNeutralized(gate, res);
        previewEl.textContent = 'Lead: ' + lead + ' ' + gate + ' ' + bitsToStr(keyBits) + ' = ' + res + (ok ? ' (MATCH!)' : ' (No match)');
        previewEl.style.color = ok ? '#6ee7b7' : '#cbd5e1';
      }

      function draw() {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        // Lane
        ctx.strokeStyle = '#1e293b';
        ctx.lineWidth = 24;
        ctx.beginPath();
        ctx.moveTo(20, 115);
        ctx.lineTo(525, 115);
        ctx.stroke();

        // Tower
        ctx.fillStyle = '#0f172a';
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 2;
        ctx.fillRect(255, 30, 90, 44);
        ctx.strokeRect(255, 30, 90, 44);
        ctx.fillStyle = '#f59e0b';
        ctx.font = 'bold 12px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(gate + ' ' + bitsToStr(keyBits), 300, 56);

        // Core
        ctx.fillStyle = coreHp > 40 ? 'rgba(56,189,248,0.18)' : 'rgba(239,68,68,0.22)';
        ctx.strokeStyle = coreHp > 40 ? '#38bdf8' : '#ef4444';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(550, 115, 28, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#f8fafc';
        ctx.font = 'bold 11px sans-serif';
        ctx.fillText('CORE', 550, 119);

        // Packets
        for (var i = 0; i < packets.length; i++) {
          var p = packets[i];
          ctx.fillStyle = i === 0 ? '#122645' : '#0f172a';
          ctx.strokeStyle = i === 0 ? '#38bdf8' : '#475569';
          ctx.lineWidth = 2;
          ctx.fillRect(p.x - 28, 95, 56, 40);
          ctx.strokeRect(p.x - 28, 95, 56, 40);
          ctx.fillStyle = '#f8fafc';
          ctx.font = 'bold 14px monospace';
          ctx.fillText(p.bits, p.x, 120);
        }
      }

      function loop(now) {
        var dt = Math.min(0.05, (now - lastFrame) / 1000);
        lastFrame = now;

        if (spawnQueue.length > 0) {
          spawnTimer -= dt;
          if (spawnTimer <= 0) {
            packets.push({ bits: spawnQueue.shift(), x: 35, speed: 24 + waveIdx * 4 });
            spawnTimer = 2.6;
            updatePreview();
          }
        }

        for (var i = packets.length - 1; i >= 0; i--) {
          packets[i].x += packets[i].speed * dt;
          if (packets[i].x >= 520) {
            packets.splice(i, 1);
            coreHp = Math.max(0, coreHp - 25);
            corePill.textContent = 'Core: ' + coreHp + '%';
            setStatus('Packet breached core! Core HP: ' + coreHp + '%', 'warn');
            if (coreHp <= 0) {
              coreHp = 100;
              startWave(waveIdx);
              break;
            }
          }
        }

        draw();
        requestAnimationFrame(loop);
      }

      async function onWaveCleared() {
        setStatus('Wave ' + (waveIdx + 1) + ' cleared! Submitting mastery...', 'ok');
        try {
          if (window.HubSDK && window.HubSDK.storage) {
            await window.HubSDK.storage.set('ls_wave', String(waveIdx + 1));
          }
          if (window.HubSDK && window.HubSDK.mastery) {
            var res = await window.HubSDK.mastery.submitAttempt({
              promptHash: 'ls_w' + (waveIdx + 1) + '_' + Date.now(),
              elapsedMs: Date.now() - startMs,
              difficulty: 2,
              score: coreHp / 100
            });
            setStatus(res && res.accepted ? 'Wave cleared! Mastery verified (' + res.code + ').' : 'Wave cleared!', 'ok');
          }
        } catch (err) {
          setStatus('Wave cleared! (' + err.message + ')', 'warn');
        }
      }

      document.querySelectorAll('.gate-btn').forEach(function(btn) {
        btn.addEventListener('click', function() {
          gate = btn.getAttribute('data-gate');
          document.querySelectorAll('.gate-btn').forEach(function(b) { b.classList.toggle('active', b === btn); });
          updatePreview();
        });
      });

      document.querySelectorAll('.bit-btn').forEach(function(btn) {
        btn.addEventListener('click', function() {
          var idx = parseInt(btn.getAttribute('data-idx'), 10);
          keyBits[idx] = keyBits[idx] ? 0 : 1;
          btn.textContent = String(keyBits[idx]);
          btn.classList.toggle('bit-on', keyBits[idx] === 1);
          updatePreview();
        });
      });

      document.getElementById('btn-fire').addEventListener('click', function() {
        if (packets.length === 0) return;
        var lead = packets[0];
        var out = applyGate(gate, lead.bits, keyBits);
        if (isNeutralized(gate, out)) {
          packets.shift();
          clearedCount++;
          if (window.HubSDK && window.HubSDK.telemetry) {
            window.HubSDK.telemetry.recordKeyframe({ gate: gate, packet: lead.bits, key: bitsToStr(keyBits), cleared: clearedCount }).catch(function() {});
          }
          updatePreview();
          if (packets.length === 0 && spawnQueue.length === 0) {
            onWaveCleared();
          } else {
            setStatus('Neutralized ' + lead.bits + '!', 'ok');
          }
        } else {
          setStatus('Mismatch: ' + lead.bits + ' ' + gate + ' ' + bitsToStr(keyBits) + ' = ' + out, 'warn');
        }
      });

      document.getElementById('btn-reset').addEventListener('click', function() {
        coreHp = 100;
        startWave(waveIdx + 1);
      });

      if (window.HubSDK && window.HubSDK.lifecycle) {
        window.HubSDK.lifecycle.ready().catch(function() {});
      }
      startWave(0);
      requestAnimationFrame(loop);
    })();
  </script>
</body>
</html>`;

export const LOGIC_SIEGE_MANIFEST: CartridgeManifest = {
  id: 'devteam.logic-siege',
  version: '1.0.0',
  title: 'Logic-Siege: Binary Gate Defense',
  hub: 'GameHub',
  subMode: 'study-game',
  topicTag: 'cs:logic',
  permissions: ['lifecycle', 'storage', 'mastery', 'telemetry'],
  maxBundleBytes: 51200,
  antiCheat: {
    minSolveMs: 1200,
  },
  entryHtml: LOGIC_SIEGE_HTML,
};
