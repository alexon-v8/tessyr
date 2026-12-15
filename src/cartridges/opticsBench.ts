import type { CartridgeManifest } from '../types/tessyr';

export const OPTICS_BENCH_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Optics-Bench</title>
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
    .card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 12px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    svg#bench {
      display: block;
      width: 100%;
      height: auto;
      aspect-ratio: 600 / 240;
      background: #040b1c;
      border: 1px solid var(--border);
      border-radius: 10px;
    }
    .controls {
      display: grid;
      grid-template-columns: 1fr;
      gap: 10px;
    }
    @media (min-width: 520px) {
      .controls { grid-template-columns: 1fr 1fr; }
    }
    .ctrl {
      background: #060d1f;
      border: 1px solid var(--border);
      border-radius: 9px;
      padding: 10px;
      display: flex;
      flex-direction: column;
      gap: 5px;
      font-size: 0.84rem;
    }
    input[type="range"] { width: 100%; accent-color: var(--cyan); }
    .readout {
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 0.85rem;
      padding: 9px 12px;
      background: #060d1f;
      border: 1px solid var(--border);
      border-radius: 9px;
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      gap: 8px;
    }
    .row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    button {
      appearance: none;
      border: 1px solid var(--border);
      background: #131f38;
      color: var(--text);
      border-radius: 9px;
      padding: 9px 14px;
      font-size: 0.86rem;
      font-weight: 600;
      cursor: pointer;
    }
    button.primary { border-color: var(--cyan); background: rgba(56, 189, 248, 0.16); color: var(--cyan); }
    button.pipe { border-color: var(--amber); background: rgba(245, 158, 11, 0.16); color: var(--amber); }
    .status { font-size: 0.82rem; color: var(--muted); }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="hdr">
      <div>
        <h1>Optics-Bench</h1>
        <div class="sub">Interactive Thin-Lens Ray Tracer · 1/f = 1/u + 1/v</div>
      </div>
      <span id="type-pill" style="font-size:0.78rem;color:var(--emerald);font-weight:600;">Real &amp; Inverted</span>
    </div>

    <div class="card">
      <svg id="bench" viewBox="0 0 600 240" aria-label="Thin Lens Ray Diagram"></svg>
      <div class="controls">
        <div class="ctrl">
          <div style="display:flex;justify-content:space-between;"><span>Focal Length (f)</span><strong id="f-val">80 mm</strong></div>
          <input id="f-range" type="range" min="30" max="140" step="5" value="80" />
        </div>
        <div class="ctrl">
          <div style="display:flex;justify-content:space-between;"><span>Object Distance (u)</span><strong id="u-val">140 mm</strong></div>
          <input id="u-range" type="range" min="30" max="240" step="5" value="140" />
        </div>
      </div>
      <div class="readout">
        <span id="v-read">v = 186.7 mm</span>
        <span id="m-read">m = -1.33x</span>
        <span id="kind-read">Image: Real</span>
      </div>
    </div>

    <div class="card row" style="justify-content:space-between;">
      <div class="row">
        <button id="btn-mastery" class="primary">Log Optics Mastery</button>
        <button id="btn-pipe" class="pipe">Send to Pipe</button>
      </div>
      <span class="status" id="status-txt">Adjust f &amp; u to trace rays.</span>
    </div>
  </div>

  <script>
    (function() {
      var svg = document.getElementById('bench');
      var fRange = document.getElementById('f-range');
      var uRange = document.getElementById('u-range');
      var fVal = document.getElementById('f-val');
      var uVal = document.getElementById('u-val');
      var vRead = document.getElementById('v-read');
      var mRead = document.getElementById('m-read');
      var kindRead = document.getElementById('kind-read');
      var typePill = document.getElementById('type-pill');
      var statusTxt = document.getElementById('status-txt');
      var startMs = Date.now();

      function el(tag, attrs) {
        var n = document.createElementNS('http://www.w3.org/2000/svg', tag);
        for (var k in attrs) n.setAttribute(k, String(attrs[k]));
        return n;
      }

      function computeOptics() {
        var f = parseFloat(fRange.value);
        var u = parseFloat(uRange.value);
        var v = Math.abs(u - f) < 0.5 ? Infinity : (f * u) / (u - f);
        var m = isFinite(v) ? -v / u : Infinity;
        return { f: f, u: u, v: v, m: m };
      }

      function render() {
        var o = computeOptics();
        fVal.textContent = o.f + ' mm';
        uVal.textContent = o.u + ' mm';
        vRead.textContent = isFinite(o.v) ? ('v = ' + o.v.toFixed(1) + ' mm') : 'v = inf (at F)';
        mRead.textContent = isFinite(o.m) ? ('m = ' + o.m.toFixed(2) + 'x') : 'm = inf';
        var isReal = isFinite(o.v) && o.v > 0;
        var kind = !isFinite(o.v) ? 'Parallel Rays (At Focal Point)' : (isReal ? 'Real & Inverted' : 'Virtual & Upright');
        kindRead.textContent = 'Image: ' + kind;
        typePill.textContent = kind;
        typePill.style.color = !isFinite(o.v) ? '#f59e0b' : (isReal ? '#10b981' : '#38bdf8');

        while (svg.firstChild) svg.removeChild(svg.firstChild);
        var cx = 300;
        var cy = 120;
        var scale = 1.0;

        // Axis & Lens
        svg.appendChild(el('line', { x1: 10, y1: cy, x2: 590, y2: cy, stroke: '#334155', 'stroke-width': 1.5 }));
        svg.appendChild(el('ellipse', { cx: cx, cy: cy, rx: 7, ry: 88, fill: 'rgba(56,189,248,0.16)', stroke: '#38bdf8', 'stroke-width': 2 }));

        // Focal points
        [cx - o.f * scale, cx + o.f * scale].forEach(function(fx) {
          svg.appendChild(el('circle', { cx: fx, cy: cy, r: 3.5, fill: '#f59e0b' }));
        });

        // Object arrow
        var ox = cx - o.u * scale;
        var oh = 42;
        svg.appendChild(el('line', { x1: ox, y1: cy, x2: ox, y2: cy - oh, stroke: '#f8fafc', 'stroke-width': 3 }));
        svg.appendChild(el('circle', { cx: ox, cy: cy - oh, r: 4, fill: '#f8fafc' }));

        // Ray 1: parallel to axis -> through F'
        svg.appendChild(el('line', { x1: ox, y1: cy - oh, x2: cx, y2: cy - oh, stroke: '#38bdf8', 'stroke-width': 1.8 }));
        if (isFinite(o.v)) {
          var ix = cx + o.v * scale;
          var iy = cy - oh * o.m;
          svg.appendChild(el('line', { x1: cx, y1: cy - oh, x2: ix, y2: iy, stroke: '#38bdf8', 'stroke-width': 1.8, 'stroke-dasharray': isReal ? '' : '5 4' }));
          // Ray 2: through optical center
          svg.appendChild(el('line', { x1: ox, y1: cy - oh, x2: ix, y2: iy, stroke: '#f59e0b', 'stroke-width': 1.8, 'stroke-dasharray': isReal ? '' : '5 4' }));
          // Image arrow
          if (ix > 15 && ix < 585) {
            svg.appendChild(el('line', { x1: ix, y1: cy, x2: ix, y2: iy, stroke: isReal ? '#10b981' : '#38bdf8', 'stroke-width': 3, 'stroke-dasharray': isReal ? '' : '4 3' }));
          }
        }
      }

      fRange.addEventListener('input', render);
      uRange.addEventListener('input', render);

      document.getElementById('btn-mastery').addEventListener('click', async function() {
        var o = computeOptics();
        statusTxt.textContent = 'Submitting mastery...';
        try {
          var res = await window.HubSDK.mastery.submitAttempt({
            promptHash: 'ob_f' + o.f + '_u' + o.u + '_' + Date.now(),
            elapsedMs: Date.now() - startMs,
            difficulty: 2,
            score: 1.0
          });
          statusTxt.textContent = res && res.accepted ? 'Optics Mastery verified (' + res.code + ')!' : 'Logged!';
        } catch (err) {
          statusTxt.textContent = 'Error: ' + err.message;
        }
      });

      document.getElementById('btn-pipe').addEventListener('click', async function() {
        var o = computeOptics();
        if (!window.HubSDK || !window.HubSDK.pipe) {
          statusTxt.textContent = 'Pipe API unavailable.';
          return;
        }
        try {
          await window.HubSDK.pipe.emit('application/vnd.tessyr.formula-params+json', {
            formula: '1/f = 1/u + 1/v',
            f: o.f,
            u: o.u,
            v: isFinite(o.v) ? Number(o.v.toFixed(2)) : null,
            magnification: isFinite(o.m) ? Number(o.m.toFixed(2)) : null
          });
          statusTxt.textContent = 'Emitted params to Pipe!';
        } catch (err) {
          statusTxt.textContent = 'Pipe error: ' + err.message;
        }
      });

      if (window.HubSDK && window.HubSDK.lifecycle) {
        window.HubSDK.lifecycle.ready().catch(function() {});
      }
      render();
    })();
  </script>
</body>
</html>`;

export const OPTICS_BENCH_MANIFEST: CartridgeManifest = {
  id: 'devteam.optics-bench',
  version: '1.0.0',
  title: 'Optics-Bench: Ray Tracer',
  hub: 'LabHub',
  topicTag: 'physics:optics',
  permissions: ['lifecycle', 'storage', 'mastery', 'pipe'],
  pipe: {
    emits: ['application/vnd.tessyr.formula-params+json'],
  },
  maxBundleBytes: 51200,
  antiCheat: {
    minSolveMs: 1000,
  },
  entryHtml: OPTICS_BENCH_HTML,
};
