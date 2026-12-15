import type { CartridgeManifest } from '../types/tessyr';

export const OMNI_PULSE_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Omni-Pulse</title>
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
      max-width: 740px;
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
    .card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 14px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .clock {
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 2.3rem;
      font-weight: 700;
      text-align: center;
      color: var(--cyan);
      padding: 10px;
      background: #060d1f;
      border: 1px solid var(--border);
      border-radius: 10px;
    }
    .row { display: flex; flex-wrap: wrap; gap: 8px; }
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
    button.primary {
      border-color: var(--cyan);
      background: rgba(56, 189, 248, 0.16);
      color: var(--cyan);
    }
    button.active {
      border-color: var(--amber);
      background: rgba(245, 158, 11, 0.16);
      color: var(--amber);
    }
    .laps {
      max-height: 150px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 4px;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 0.8rem;
    }
    .lap-item {
      display: flex;
      justify-content: space-between;
      padding: 5px 8px;
      background: #060d1f;
      border: 1px solid var(--border);
      border-radius: 6px;
    }
    input[type="range"] { flex: 1; accent-color: var(--cyan); }
    .status { font-size: 0.82rem; color: var(--muted); }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="hdr">
      <div>
        <h1>Omni-Pulse</h1>
        <div class="sub">Exam Split-Timer &amp; Procedural Web Audio Focus Synthesizer</div>
      </div>
      <span id="audio-pill" style="font-size:0.76rem;color:var(--amber);">Audio: Off</span>
    </div>

    <div class="card">
      <div class="clock" id="clock">25:00.0</div>
      <div class="row">
        <button id="btn-start" class="primary" style="flex:1;">Start</button>
        <button id="btn-lap">Lap Split</button>
        <button id="btn-reset">Reset 25m</button>
        <button id="btn-10m">10m Sprint</button>
      </div>
      <div class="laps" id="laps"></div>
    </div>

    <div class="card">
      <div style="font-size:0.84rem;font-weight:600;color:var(--cyan);">Zero-Asset Focus Synthesizer (Web Audio API)</div>
      <div class="row">
        <button class="synth-btn active" data-mode="off">Mute</button>
        <button class="synth-btn" data-mode="brown">Brown Noise</button>
        <button class="synth-btn" data-mode="binaural">40Hz Binaural Hum</button>
        <button class="synth-btn" data-mode="pulse">Minimalist Pulse</button>
      </div>
      <div class="row" style="align-items:center;">
        <span style="font-size:0.8rem;color:var(--muted);">Gain</span>
        <input id="vol-slider" type="range" min="0" max="0.35" step="0.01" value="0.12" />
      </div>
    </div>

    <div class="card" style="flex-direction:row;justify-content:space-between;align-items:center;flex-wrap:wrap;">
      <button id="btn-mastery" class="primary">Log Focus Session Mastery</button>
      <span class="status" id="status-txt">Ready for timed focus sprint.</span>
    </div>
  </div>

  <script>
    (function() {
      var durationMs = 25 * 60 * 1000;
      var remainingMs = durationMs;
      var running = false;
      var lastTick = 0;
      var laps = [];
      var startSessionMs = Date.now();

      var clockEl = document.getElementById('clock');
      var lapsEl = document.getElementById('laps');
      var btnStart = document.getElementById('btn-start');
      var audioPill = document.getElementById('audio-pill');
      var statusTxt = document.getElementById('status-txt');
      var volSlider = document.getElementById('vol-slider');

      var audioCtx = null;
      var masterGain = null;
      var activeNodes = [];
      var pulseTimer = null;

      function fmt(ms) {
        var s = Math.max(0, ms / 1000);
        var m = Math.floor(s / 60);
        var rem = s - m * 60;
        return String(m).padStart(2, '0') + ':' + rem.toFixed(1).padStart(4, '0');
      }

      function renderClock() { clockEl.textContent = fmt(remainingMs); }

      function renderLaps() {
        lapsEl.innerHTML = '';
        for (var i = laps.length - 1; i >= 0; i--) {
          var d = document.createElement('div');
          d.className = 'lap-item';
          d.innerHTML = '<span>Split #' + (i + 1) + '</span><span>' + laps[i] + '</span>';
          lapsEl.appendChild(d);
        }
      }

      setInterval(function() {
        if (!running) return;
        var now = performance.now();
        remainingMs = Math.max(0, remainingMs - (now - lastTick));
        lastTick = now;
        renderClock();
        if (remainingMs <= 0) {
          running = false;
          btnStart.textContent = 'Start';
          statusTxt.textContent = 'Sprint complete!';
        }
      }, 100);

      btnStart.addEventListener('click', function() {
        running = !running;
        if (running) lastTick = performance.now();
        btnStart.textContent = running ? 'Pause' : 'Start';
      });

      document.getElementById('btn-lap').addEventListener('click', function() {
        laps.push(fmt(durationMs - remainingMs) + ' elapsed');
        renderLaps();
        if (window.HubSDK && window.HubSDK.storage) {
          window.HubSDK.storage.set('op_laps', JSON.stringify(laps)).catch(function() {});
        }
      });

      document.getElementById('btn-reset').addEventListener('click', function() {
        running = false;
        durationMs = 25 * 60 * 1000;
        remainingMs = durationMs;
        laps = [];
        btnStart.textContent = 'Start';
        renderClock();
        renderLaps();
      });

      document.getElementById('btn-10m').addEventListener('click', function() {
        running = false;
        durationMs = 10 * 60 * 1000;
        remainingMs = durationMs;
        laps = [];
        btnStart.textContent = 'Start';
        renderClock();
        renderLaps();
      });

      function stopAudio() {
        if (pulseTimer) { clearInterval(pulseTimer); pulseTimer = null; }
        for (var i = 0; i < activeNodes.length; i++) {
          try { activeNodes[i].stop && activeNodes[i].stop(); } catch (e) {}
          try { activeNodes[i].disconnect(); } catch (e) {}
        }
        activeNodes = [];
      }

      function setSynth(mode) {
        stopAudio();
        audioPill.textContent = 'Audio: ' + mode;
        if (mode === 'off') return;
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) { statusTxt.textContent = 'Web Audio unavailable.'; return; }
        if (!audioCtx) audioCtx = new AC();
        if (audioCtx.state === 'suspended') audioCtx.resume();
        if (!masterGain) {
          masterGain = audioCtx.createGain();
          masterGain.connect(audioCtx.destination);
        }
        masterGain.gain.value = parseFloat(volSlider.value);

        if (mode === 'brown') {
          var bufSize = audioCtx.sampleRate * 2;
          var buf = audioCtx.createBuffer(1, bufSize, audioCtx.sampleRate);
          var out = buf.getChannelData(0);
          var lastOut = 0;
          for (var i = 0; i < bufSize; i++) {
            var white = Math.random() * 2 - 1;
            out[i] = (lastOut + 0.02 * white) / 1.02;
            lastOut = out[i];
            out[i] *= 3.0;
          }
          var src = audioCtx.createBufferSource();
          src.buffer = buf;
          src.loop = true;
          src.connect(masterGain);
          src.start();
          activeNodes.push(src);
        } else if (mode === 'binaural') {
          var oscL = audioCtx.createOscillator();
          var oscR = audioCtx.createOscillator();
          oscL.frequency.value = 180;
          oscR.frequency.value = 220;
          oscL.connect(masterGain);
          oscR.connect(masterGain);
          oscL.start();
          oscR.start();
          activeNodes.push(oscL, oscR);
        } else if (mode === 'pulse') {
          var osc = audioCtx.createOscillator();
          var g = audioCtx.createGain();
          osc.type = 'sine';
          osc.frequency.value = 136.1;
          g.gain.value = 0;
          osc.connect(g);
          g.connect(masterGain);
          osc.start();
          activeNodes.push(osc, g);
          pulseTimer = setInterval(function() {
            var t = audioCtx.currentTime;
            g.gain.cancelScheduledValues(t);
            g.gain.setValueAtTime(0.01, t);
            g.gain.exponentialRampToValueAtTime(0.6, t + 0.08);
            g.gain.exponentialRampToValueAtTime(0.01, t + 0.55);
          }, 1000);
        }
      }

      document.querySelectorAll('.synth-btn').forEach(function(btn) {
        btn.addEventListener('click', function() {
          document.querySelectorAll('.synth-btn').forEach(function(b) { b.classList.toggle('active', b === btn); });
          setSynth(btn.getAttribute('data-mode'));
        });
      });

      volSlider.addEventListener('input', function() {
        if (masterGain) masterGain.gain.value = parseFloat(volSlider.value);
      });

      document.getElementById('btn-mastery').addEventListener('click', async function() {
        statusTxt.textContent = 'Logging focus mastery...';
        try {
          var res = await window.HubSDK.mastery.submitAttempt({
            promptHash: 'op_' + laps.length + '_' + Date.now(),
            elapsedMs: Date.now() - startSessionMs,
            difficulty: 1,
            score: 1.0
          });
          statusTxt.textContent = res && res.accepted ? 'Focus Mastery verified (' + res.code + ')!' : 'Logged!';
        } catch (err) {
          statusTxt.textContent = 'Error: ' + err.message;
        }
      });

      if (window.HubSDK && window.HubSDK.lifecycle) {
        window.HubSDK.lifecycle.ready().catch(function() {});
      }
      renderClock();
    })();
  </script>
</body>
</html>`;

export const OMNI_PULSE_MANIFEST: CartridgeManifest = {
  id: 'devteam.omni-pulse',
  version: '1.0.0',
  title: 'Omni-Pulse: Focus Timer & Synth',
  hub: 'UtilHub',
  topicTag: 'study:focus',
  permissions: ['lifecycle', 'storage', 'mastery'],
  maxBundleBytes: 51200,
  antiCheat: {
    minSolveMs: 1000,
  },
  entryHtml: OMNI_PULSE_HTML,
};
