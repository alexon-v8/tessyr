import type { CartridgeManifest } from '../types/tessyr';

export const ERROR_LEDGER_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Error-Ledger</title>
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
    .pill.amber {
      background: rgba(245, 158, 11, 0.12);
      border-color: rgba(245, 158, 11, 0.35);
      color: var(--amber);
    }
    .card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 12px;
    }
    .cat-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
      margin-bottom: 10px;
    }
    .cat-btn {
      appearance: none;
      border: 1px solid var(--border);
      background: #131f38;
      color: var(--text);
      border-radius: 10px;
      padding: 11px 10px;
      font-size: 0.88rem;
      font-weight: 600;
      cursor: pointer;
      text-align: left;
      transition: border-color 0.15s, background 0.15s;
    }
    .cat-btn.active {
      border-color: var(--amber);
      background: rgba(245, 158, 11, 0.14);
      color: var(--amber);
    }
    .row {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    input[type="text"] {
      flex: 1 1 200px;
      background: #020617;
      color: var(--text);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 10px 12px;
      font-size: 0.88rem;
    }
    button.primary {
      appearance: none;
      border: 1px solid var(--cyan);
      background: rgba(56, 189, 248, 0.16);
      color: var(--cyan);
      border-radius: 10px;
      padding: 10px 16px;
      font-size: 0.88rem;
      font-weight: 600;
      cursor: pointer;
      min-height: 42px;
    }
    button.secondary {
      appearance: none;
      border: 1px solid var(--border);
      background: #131f38;
      color: var(--text);
      border-radius: 10px;
      padding: 9px 12px;
      font-size: 0.84rem;
      font-weight: 600;
      cursor: pointer;
    }
    button:disabled { opacity: 0.45; cursor: not-allowed; }
    svg#chart {
      display: block;
      width: 100%;
      height: auto;
      aspect-ratio: 600 / 165;
      background: #040b1c;
      border: 1px solid var(--border);
      border-radius: 10px;
    }
    .entries {
      display: flex;
      flex-direction: column;
      gap: 6px;
      max-height: 220px;
      overflow-y: auto;
    }
    .entry {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
      background: #060d1f;
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 8px 10px;
      font-size: 0.82rem;
    }
    .entry .meta { color: var(--muted); font-size: 0.75rem; }
    .badge-bug {
      font-size: 0.7rem;
      padding: 2px 7px;
      border-radius: 999px;
      background: rgba(16, 185, 129, 0.12);
      border: 1px solid rgba(16, 185, 129, 0.35);
      color: #6ee7b7;
      white-space: nowrap;
    }
    .footer-bar {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
    }
    .status { font-size: 0.82rem; color: var(--muted); }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="hdr">
      <div>
        <h1>Error-Ledger</h1>
        <div class="sub">2-Tap Exam Mistake Logger · Bug Museum Queue</div>
      </div>
      <span class="pill amber" id="total-pill">0 Logged</span>
    </div>

    <div class="card">
      <div style="font-size:0.82rem;color:var(--muted);margin-bottom:8px;">Tap 1: Select Mistake Category</div>
      <div class="cat-grid" id="cat-grid">
        <button class="cat-btn active" data-cat="Sign Flip">Sign Flip (+/-)</button>
        <button class="cat-btn" data-cat="Concept Gap">Concept Gap</button>
        <button class="cat-btn" data-cat="Misread">Misread Prompt</button>
        <button class="cat-btn" data-cat="Time Crunch">Time Crunch</button>
      </div>
      <div class="row">
        <input id="note-input" type="text" placeholder="Optional topic/note (e.g. Quadratics sign)" maxlength="80" />
        <button id="btn-log" class="primary">Tap 2: Log Mistake</button>
      </div>
    </div>

    <div class="card">
      <div style="font-size:0.82rem;color:var(--muted);margin-bottom:8px;">Top Score Leaks (Live SVG Breakdown)</div>
      <svg id="chart" viewBox="0 0 600 165" aria-label="Score leaks bar chart"></svg>
    </div>

    <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
        <span style="font-size:0.82rem;color:var(--muted);">Recent Entries</span>
        <button id="btn-clear" class="secondary" style="padding:5px 10px;font-size:0.76rem;">Clear All</button>
      </div>
      <div class="entries" id="entries-list"></div>
    </div>

    <div class="card footer-bar">
      <button id="btn-mastery" class="primary" disabled>Log Reflection Mastery</button>
      <span class="status" id="status-text">Log at least 1 mistake to queue it for Bug Museum.</span>
    </div>
  </div>

  <script>
    (function() {
      var CATEGORIES = ['Sign Flip', 'Concept Gap', 'Misread', 'Time Crunch'];
      var COLORS = {
        'Sign Flip': '#f59e0b',
        'Concept Gap': '#38bdf8',
        'Misread': '#a78bfa',
        'Time Crunch': '#ef4444'
      };
      var STORAGE_KEY = 'error_ledger_entries';

      var selectedCat = 'Sign Flip';
      var entries = [];
      var startMs = Date.now();

      var catGrid = document.getElementById('cat-grid');
      var noteInput = document.getElementById('note-input');
      var btnLog = document.getElementById('btn-log');
      var btnClear = document.getElementById('btn-clear');
      var btnMastery = document.getElementById('btn-mastery');
      var totalPill = document.getElementById('total-pill');
      var chart = document.getElementById('chart');
      var entriesList = document.getElementById('entries-list');
      var statusText = document.getElementById('status-text');

      function renderChart() {
        while (chart.firstChild) chart.removeChild(chart.firstChild);
        var counts = { 'Sign Flip': 0, 'Concept Gap': 0, 'Misread': 0, 'Time Crunch': 0 };
        for (var i = 0; i < entries.length; i++) {
          var c = entries[i].category;
          if (counts[c] !== undefined) counts[c]++;
        }
        var maxVal = 1;
        for (var j = 0; j < CATEGORIES.length; j++) {
          if (counts[CATEGORIES[j]] > maxVal) maxVal = counts[CATEGORIES[j]];
        }
        var ns = 'http://www.w3.org/2000/svg';
        for (var k = 0; k < CATEGORIES.length; k++) {
          var cat = CATEGORIES[k];
          var val = counts[cat];
          var y = 18 + k * 36;
          var lbl = document.createElementNS(ns, 'text');
          lbl.setAttribute('x', '12');
          lbl.setAttribute('y', String(y + 16));
          lbl.setAttribute('fill', '#cbd5e1');
          lbl.setAttribute('font-size', '12');
          lbl.setAttribute('font-weight', '600');
          lbl.textContent = cat;
          chart.appendChild(lbl);

          var track = document.createElementNS(ns, 'rect');
          track.setAttribute('x', '125');
          track.setAttribute('y', String(y + 3));
          track.setAttribute('width', '410');
          track.setAttribute('height', '18');
          track.setAttribute('rx', '5');
          track.setAttribute('fill', '#0f172a');
          chart.appendChild(track);

          var barW = Math.round((val / maxVal) * 410);
          if (val > 0 && barW < 10) barW = 10;
          var bar = document.createElementNS(ns, 'rect');
          bar.setAttribute('x', '125');
          bar.setAttribute('y', String(y + 3));
          bar.setAttribute('width', String(barW));
          bar.setAttribute('height', '18');
          bar.setAttribute('rx', '5');
          bar.setAttribute('fill', COLORS[cat]);
          chart.appendChild(bar);

          var cntTxt = document.createElementNS(ns, 'text');
          cntTxt.setAttribute('x', '548');
          cntTxt.setAttribute('y', String(y + 16));
          cntTxt.setAttribute('fill', '#f8fafc');
          cntTxt.setAttribute('font-size', '12');
          cntTxt.setAttribute('font-family', 'monospace');
          cntTxt.textContent = String(val);
          chart.appendChild(cntTxt);
        }
      }

      function renderEntries() {
        totalPill.textContent = entries.length + ' Logged';
        btnMastery.disabled = entries.length < 1;
        entriesList.innerHTML = '';
        if (entries.length === 0) {
          var empty = document.createElement('div');
          empty.className = 'meta';
          empty.style.color = '#64748b';
          empty.style.fontSize = '0.82rem';
          empty.textContent = 'No mistakes logged yet.';
          entriesList.appendChild(empty);
          return;
        }
        for (var i = entries.length - 1; i >= 0; i--) {
          var item = entries[i];
          var row = document.createElement('div');
          row.className = 'entry';
          var left = document.createElement('div');
          var title = document.createElement('div');
          title.style.fontWeight = '600';
          title.style.color = COLORS[item.category] || '#f8fafc';
          title.textContent = item.category + (item.note ? ' — ' + item.note : '');
          var meta = document.createElement('div');
          meta.className = 'meta';
          meta.textContent = new Date(item.ts).toLocaleTimeString();
          left.appendChild(title);
          left.appendChild(meta);

          var badge = document.createElement('span');
          badge.className = 'badge-bug';
          badge.textContent = item.queuedForBugMuseum ? 'Bug Museum Queued' : 'Saved';

          row.appendChild(left);
          row.appendChild(badge);
          entriesList.appendChild(row);
        }
      }

      async function saveEntries() {
        if (window.HubSDK && window.HubSDK.storage) {
          await window.HubSDK.storage.set(STORAGE_KEY, JSON.stringify(entries));
        }
      }

      catGrid.addEventListener('click', function(e) {
        var btn = e.target.closest('.cat-btn');
        if (!btn) return;
        selectedCat = btn.getAttribute('data-cat');
        var all = catGrid.querySelectorAll('.cat-btn');
        for (var i = 0; i < all.length; i++) {
          all[i].classList.toggle('active', all[i] === btn);
        }
      });

      btnLog.addEventListener('click', async function() {
        var note = noteInput.value.trim();
        entries.push({
          id: 'err_' + Date.now(),
          category: selectedCat,
          note: note,
          ts: Date.now(),
          queuedForBugMuseum: true
        });
        noteInput.value = '';
        renderChart();
        renderEntries();
        try {
          await saveEntries();
          statusText.textContent = 'Saved "' + selectedCat + '" & queued for Bug Museum.';
        } catch (err) {
          statusText.textContent = 'Storage error: ' + err.message;
        }
      });

      btnClear.addEventListener('click', async function() {
        entries = [];
        renderChart();
        renderEntries();
        await saveEntries().catch(function() {});
        statusText.textContent = 'Ledger cleared.';
      });

      btnMastery.addEventListener('click', async function() {
        if (entries.length < 1) return;
        statusText.textContent = 'Logging reflection mastery...';
        try {
          var res = await window.HubSDK.mastery.submitAttempt({
            promptHash: 'el_' + entries.length + '_' + Date.now(),
            elapsedMs: Date.now() - startMs,
            difficulty: 1,
            score: 1.0
          });
          statusText.textContent = res && res.accepted
            ? 'Reflection Mastery verified (' + res.code + ')!'
            : 'Result: ' + (res ? res.message : 'recorded');
        } catch (err) {
          statusText.textContent = 'Mastery error: ' + err.message;
        }
      });

      function boot() {
        renderChart();
        renderEntries();
        if (window.HubSDK && window.HubSDK.lifecycle) {
          window.HubSDK.lifecycle.ready().then(function() {
            if (window.HubSDK.storage) {
              window.HubSDK.storage.get(STORAGE_KEY).then(function(raw) {
                if (raw) {
                  try {
                    var parsed = JSON.parse(raw);
                    if (Array.isArray(parsed)) {
                      entries = parsed;
                      renderChart();
                      renderEntries();
                    }
                  } catch (e) {}
                }
              }).catch(function() {});
            }
          }).catch(function() {});
        }
      }

      boot();
    })();
  </script>
</body>
</html>`;

export const ERROR_LEDGER_MANIFEST: CartridgeManifest = {
  id: 'devteam.error-ledger',
  version: '1.0.0',
  title: 'Error-Ledger: 2-Tap Mistake Tracker',
  hub: 'UtilHub',
  topicTag: 'math:algebra',
  permissions: ['lifecycle', 'storage', 'mastery'],
  maxBundleBytes: 51200,
  antiCheat: {
    minSolveMs: 1000,
  },
  entryHtml: ERROR_LEDGER_HTML,
};
