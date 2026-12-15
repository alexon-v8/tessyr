import type { CartridgeManifest } from '../types/tessyr';

export const TRAP_PACK_01_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Trap-Pack 01</title>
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
      max-width: 720px;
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
      padding: 14px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .prompt {
      font-size: 1.02rem;
      font-weight: 600;
      padding: 12px;
      background: #060d1f;
      border: 1px solid var(--border);
      border-radius: 10px;
    }
    .choices {
      display: grid;
      grid-template-columns: 1fr;
      gap: 8px;
    }
    @media (min-width: 500px) {
      .choices { grid-template-columns: 1fr 1fr; }
    }
    button.opt {
      appearance: none;
      border: 1px solid var(--border);
      background: #131f38;
      color: var(--text);
      border-radius: 9px;
      padding: 11px 13px;
      font-size: 0.9rem;
      font-weight: 600;
      cursor: pointer;
      text-align: left;
    }
    button.opt:hover { border-color: var(--cyan); }
    button.opt.ok { border-color: var(--emerald); background: rgba(16, 185, 129, 0.16); color: #6ee7b7; }
    button.opt.bad { border-color: var(--danger); background: rgba(239, 68, 68, 0.16); color: #fca5a5; }
    button.primary {
      appearance: none;
      border: 1px solid var(--cyan);
      background: rgba(56, 189, 248, 0.16);
      color: var(--cyan);
      border-radius: 9px;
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
  </style>
</head>
<body>
  <div class="wrap">
    <div class="hdr">
      <div>
        <h1>Trap-Pack 01</h1>
        <div class="sub">Procedural Recall Drill · Pipe-Aware Verification</div>
      </div>
      <span class="pill" id="pipe-pill">Mode: Standard</span>
    </div>

    <div class="card">
      <div class="prompt" id="prompt-box">Loading recall drill...</div>
      <div class="choices" id="choices-box"></div>
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
        <button id="btn-next" class="primary">Next Procedural Question</button>
        <span id="score-txt" style="font-size:0.82rem;color:var(--muted);">Streak: 0</span>
      </div>
    </div>

    <div class="status" id="status-box">Select the correct answer (watch out for sign-flip traps!).</div>
  </div>

  <script>
    (function() {
      var promptBox = document.getElementById('prompt-box');
      var choicesBox = document.getElementById('choices-box');
      var pipePill = document.getElementById('pipe-pill');
      var scoreTxt = document.getElementById('score-txt');
      var statusBox = document.getElementById('status-box');

      var streak = 0;
      var answered = false;
      var startMs = Date.now();
      var pipeData = null;

      function makeQuestion() {
        answered = false;
        startMs = Date.now();
        if (pipeData && pipeData.formula === '1/f = 1/u + 1/v' && typeof pipeData.f === 'number' && typeof pipeData.u === 'number') {
          var f = pipeData.f;
          var u = pipeData.u;
          var v = Math.abs(u - f) < 0.5 ? 9999 : Number(((f * u) / (u - f)).toFixed(1));
          return {
            q: '[Pipe: Optics-Bench] For a thin lens with f = ' + f + ' mm and u = ' + u + ' mm, what is image distance v?',
            ans: v + ' mm',
            opts: [v + ' mm', (-v).toFixed(1) + ' mm', Number((f + u).toFixed(1)) + ' mm', Number((f * u / (u + f)).toFixed(1)) + ' mm']
          };
        }
        if (pipeData && pipeData.formula) {
          return {
            q: '[Pipe: Formula-Web] Given ' + pipeData.formula + ', which solved value matches ' + (pipeData.target || 'result') + '?',
            ans: String(pipeData.result !== undefined ? pipeData.result : 'Verified'),
            opts: [
              String(pipeData.result !== undefined ? pipeData.result : 'Verified'),
              String(typeof pipeData.result === 'number' ? Number((-pipeData.result).toFixed(3)) : 'Sign-Flipped'),
              String(typeof pipeData.result === 'number' ? Number((pipeData.result * 2).toFixed(3)) : '2x Scaled'),
              '0'
            ]
          };
        }
        var a = 2 + Math.floor(Math.random() * 4);
        var r1 = 1 + Math.floor(Math.random() * 5);
        var r2 = -(1 + Math.floor(Math.random() * 4));
        var b = -a * (r1 + r2);
        var c = a * r1 * r2;
        var signB = b >= 0 ? '+ ' + b : '- ' + Math.abs(b);
        var signC = c >= 0 ? '+ ' + c : '- ' + Math.abs(c);
        return {
          q: 'Trap Check: What is the sum of roots (r1 + r2) for ' + a + 'x^2 ' + signB + 'x ' + signC + ' = 0?',
          ans: String(r1 + r2),
          opts: [String(r1 + r2), String(-(r1 + r2)), String(b / a), String(c / a)]
        };
      }

      function shuffle(arr) {
        var copy = arr.slice();
        for (var i = copy.length - 1; i > 0; i--) {
          var j = Math.floor(Math.random() * (i + 1));
          var tmp = copy[i];
          copy[i] = copy[j];
          copy[j] = tmp;
        }
        return copy;
      }

      function renderQuestion() {
        var qObj = makeQuestion();
        promptBox.textContent = qObj.q;
        choicesBox.innerHTML = '';
        var opts = shuffle(Array.from(new Set(qObj.opts)));
        opts.forEach(function(opt) {
          var btn = document.createElement('button');
          btn.className = 'opt';
          btn.textContent = opt;
          btn.addEventListener('click', async function() {
            if (answered) return;
            answered = true;
            var ok = opt === qObj.ans;
            btn.classList.add(ok ? 'ok' : 'bad');
            if (ok) streak++; else streak = 0;
            scoreTxt.textContent = 'Streak: ' + streak;
            statusBox.textContent = ok ? 'Correct! Submitting mastery & emitting summary...' : 'Trap triggered! Correct answer: ' + qObj.ans;
            try {
              if (window.HubSDK && window.HubSDK.mastery) {
                var res = await window.HubSDK.mastery.submitAttempt({
                  promptHash: 'tp01_' + Date.now(),
                  elapsedMs: Date.now() - startMs,
                  difficulty: 2,
                  score: ok ? 1.0 : 0.4
                });
                if (res && res.accepted) {
                  statusBox.textContent = (ok ? 'Verified! ' : 'Recorded: ') + res.code;
                }
              }
              if (window.HubSDK && window.HubSDK.pipe) {
                await window.HubSDK.pipe.emit('application/vnd.tessyr.mastery-summary+json', {
                  correct: ok,
                  streak: streak,
                  source: pipeData ? pipeData.formula : 'procedural-algebra'
                });
              }
            } catch (err) {
              statusBox.textContent = 'Done (' + err.message + ')';
            }
          });
          choicesBox.appendChild(btn);
        });
      }

      document.getElementById('btn-next').addEventListener('click', function() {
        pipeData = null;
        pipePill.textContent = 'Mode: Standard';
        renderQuestion();
      });

      if (window.HubSDK && window.HubSDK.lifecycle) {
        window.HubSDK.lifecycle.ready().then(function(res) {
          if (res && res.pipeInput && res.pipeInput.data) {
            pipeData = res.pipeInput.data;
            pipePill.textContent = 'Mode: Pipe Chained';
          }
          renderQuestion();
        }).catch(function() {
          renderQuestion();
        });
      } else {
        renderQuestion();
      }
    })();
  </script>
</body>
</html>`;

export const TRAP_PACK_01_MANIFEST: CartridgeManifest = {
  id: 'devteam.trap-pack-01',
  version: '1.0.0',
  title: 'Trap-Pack 01: Recall Drill',
  hub: 'DrillHub',
  subMode: 'study-game',
  topicTag: 'math:algebra',
  permissions: ['lifecycle', 'storage', 'mastery', 'pipe'],
  pipe: {
    accepts: ['application/vnd.tessyr.formula-params+json'],
    emits: ['application/vnd.tessyr.mastery-summary+json'],
  },
  maxBundleBytes: 51200,
  antiCheat: {
    minSolveMs: 1000,
  },
  entryHtml: TRAP_PACK_01_HTML,
};
