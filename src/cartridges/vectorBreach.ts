import type { CartridgeManifest } from '../types/tessyr';

export const VECTOR_BREACH_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Vector-Breach</title>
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
    .hdr h1 {
      margin: 0;
      font-size: 1.05rem;
      color: var(--cyan);
      letter-spacing: 0.02em;
    }
    .hdr .meta {
      font-size: 0.78rem;
      color: var(--muted);
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    }
    .pill {
      display: inline-block;
      padding: 3px 8px;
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
    .stage {
      position: relative;
      background: #040b1c;
      border: 1px solid var(--border);
      border-radius: 12px;
      overflow: hidden;
    }
    canvas {
      display: block;
      width: 100%;
      height: auto;
      aspect-ratio: 600 / 340;
      touch-action: manipulation;
    }
    .controls {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 12px;
      display: grid;
      grid-template-columns: 1fr;
      gap: 10px;
    }
    @media (min-width: 560px) {
      .controls { grid-template-columns: 1fr 1fr; }
    }
    .ctrl-group {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .ctrl-label {
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 0.84rem;
      font-weight: 600;
    }
    .ctrl-label span { color: var(--muted); }
    .ctrl-row {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    input[type="range"] {
      flex: 1;
      accent-color: var(--cyan);
      height: 28px;
      cursor: pointer;
    }
    input[type="number"] {
      width: 72px;
      background: #020617;
      color: var(--text);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 6px 8px;
      font-size: 0.86rem;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      text-align: right;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    button {
      appearance: none;
      border: 1px solid var(--border);
      background: #131f38;
      color: var(--text);
      border-radius: 10px;
      padding: 10px 14px;
      font-size: 0.88rem;
      font-weight: 600;
      cursor: pointer;
      min-height: 42px;
      transition: border-color 0.15s, background 0.15s, transform 0.1s;
    }
    button:active { transform: scale(0.98); }
    button:hover { border-color: var(--cyan); }
    button.fire {
      flex: 1 1 160px;
      background: rgba(56, 189, 248, 0.16);
      border-color: var(--cyan);
      color: var(--cyan);
    }
    button.hint {
      background: rgba(245, 158, 11, 0.12);
      border-color: rgba(245, 158, 11, 0.45);
      color: var(--amber);
    }
    .status {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 9px 12px;
      font-size: 0.83rem;
      color: var(--muted);
      display: flex;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 6px;
    }
    .status.ok {
      border-color: rgba(16, 185, 129, 0.45);
      background: rgba(16, 185, 129, 0.08);
      color: #6ee7b7;
    }
    .status.warn {
      border-color: rgba(245, 158, 11, 0.45);
      background: rgba(245, 158, 11, 0.08);
      color: #fcd34d;
    }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="hdr">
      <div>
        <h1>Vector-Breach</h1>
        <div class="meta">2D Kinematics &amp; Deflector Ricochet · g = 9.81 m/s&sup2;</div>
      </div>
      <div style="display:flex;gap:6px;align-items:center;">
        <span class="pill" id="seed-pill">seed: default</span>
        <span class="pill amber" id="hits-pill">Hits: 0</span>
      </div>
    </div>

    <div class="stage">
      <canvas id="arena" width="600" height="340"></canvas>
    </div>

    <div class="controls">
      <div class="ctrl-group">
        <div class="ctrl-label"><span>Launch Velocity (v)</span><strong id="v-read">34.0 m/s</strong></div>
        <div class="ctrl-row">
          <input id="v-range" type="range" min="12" max="68" step="0.5" value="34" />
          <input id="v-num" type="number" min="12" max="68" step="0.5" value="34" />
        </div>
      </div>
      <div class="ctrl-group">
        <div class="ctrl-label"><span>Launch Angle (&theta;)</span><strong id="a-read">45.0&deg;</strong></div>
        <div class="ctrl-row">
          <input id="a-range" type="range" min="8" max="84" step="0.5" value="45" />
          <input id="a-num" type="number" min="8" max="84" step="0.5" value="45" />
        </div>
      </div>
    </div>

    <div class="actions">
      <button id="btn-fire" class="fire">Fire Vector</button>
      <button id="btn-hint" class="hint">Quick Aim Hint</button>
      <button id="btn-next">Next Seed</button>
    </div>

    <div class="status" id="status-bar">
      <span id="status-text">Adjust velocity &amp; angle, then fire to breach the target orb.</span>
      <span id="telem-text">Keyframes: 0</span>
    </div>
  </div>

  <script>
    (function() {
      var W_M = 120;
      var H_M = 68;
      var G = 9.81;
      var CANNON = { x: 8, y: 7 };

      var canvas = document.getElementById('arena');
      var ctx = canvas.getContext('2d');
      var vRange = document.getElementById('v-range');
      var vNum = document.getElementById('v-num');
      var aRange = document.getElementById('a-range');
      var aNum = document.getElementById('a-num');
      var vRead = document.getElementById('v-read');
      var aRead = document.getElementById('a-read');
      var seedPill = document.getElementById('seed-pill');
      var hitsPill = document.getElementById('hits-pill');
      var statusBar = document.getElementById('status-bar');
      var statusText = document.getElementById('status-text');
      var telemText = document.getElementById('telem-text');

      var currentSeed = 'default';
      var seedIdx = 0;
      var hits = 0;
      var attemptStart = Date.now();
      var target = { x: 88, y: 28, r: 4.0 };
      var shield = { x1: 52, y1: 18, x2: 52, y2: 38 };
      var animId = null;
      var trail = [];
      var sparks = [];
      var proj = null;
      var keyframeCount = 0;
      var lastTelemAt = 0;
      var hitRegistered = false;

      function hashSeed(str) {
        var h = 2166136261;
        for (var i = 0; i < str.length; i++) {
          h ^= str.charCodeAt(i);
          h = Math.imul(h, 16777619);
        }
        return h >>> 0;
      }

      function mulberry32(a) {
        return function() {
          a |= 0;
          a = (a + 0x6d2b79f5) | 0;
          var t = Math.imul(a ^ (a >>> 15), 1 | a);
          t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
          return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
      }

      function setupLevel(seedStr) {
        currentSeed = seedStr || 'default';
        seedPill.textContent = 'seed: ' + currentSeed;
        var rng = mulberry32(hashSeed(currentSeed));
        target = {
          x: 68 + rng() * 38,
          y: 14 + rng() * 36,
          r: 4.0
        };
        var sx = 40 + rng() * 20;
        var sy = 16 + rng() * 24;
        var len = 14 + rng() * 8;
        var tilt = (rng() - 0.5) * 0.7;
        shield = {
          x1: sx - Math.sin(tilt) * (len / 2),
          y1: sy - Math.cos(tilt) * (len / 2),
          x2: sx + Math.sin(tilt) * (len / 2),
          y2: sy + Math.cos(tilt) * (len / 2)
        };
        trail = [];
        sparks = [];
        proj = null;
        hitRegistered = false;
        attemptStart = Date.now();
        keyframeCount = 0;
        telemText.textContent = 'Keyframes: 0';
        setStatus('Target locked. Adjust v and theta, then Fire Vector.', '');
        drawScene();
      }

      function setStatus(msg, cls) {
        statusText.textContent = msg;
        statusBar.className = 'status' + (cls ? ' ' + cls : '');
      }

      function toPx(mx, my) {
        var cw = canvas.width;
        var ch = canvas.height;
        return {
          x: (mx / W_M) * cw,
          y: ch - (my / H_M) * ch
        };
      }

      function segDist(px, py, x1, y1, x2, y2) {
        var dx = x2 - x1;
        var dy = y2 - y1;
        var l2 = dx * dx + dy * dy;
        if (l2 === 0) return { dist: Math.hypot(px - x1, py - y1), nx: 0, ny: 1 };
        var t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / l2));
        var cx = x1 + t * dx;
        var cy = y1 + t * dy;
        var dist = Math.hypot(px - cx, py - cy);
        var len = Math.sqrt(l2);
        var nx = -dy / len;
        var ny = dx / len;
        if ((px - cx) * nx + (py - cy) * ny < 0) {
          nx = -nx;
          ny = -ny;
        }
        return { dist: dist, nx: nx, ny: ny, cx: cx, cy: cy };
      }

      function drawScene() {
        var cw = canvas.width;
        var ch = canvas.height;
        ctx.clearRect(0, 0, cw, ch);

        ctx.strokeStyle = 'rgba(30, 41, 59, 0.55)';
        ctx.lineWidth = 1;
        for (var gx = 10; gx < W_M; gx += 10) {
          var p = toPx(gx, 0);
          ctx.beginPath();
          ctx.moveTo(p.x, 0);
          ctx.lineTo(p.x, ch);
          ctx.stroke();
        }
        for (var gy = 10; gy < H_M; gy += 10) {
          var q = toPx(0, gy);
          ctx.beginPath();
          ctx.moveTo(0, q.y);
          ctx.lineTo(cw, q.y);
          ctx.stroke();
        }

        // Ground
        var gP = toPx(0, 2);
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, gP.y, cw, ch - gP.y);
        ctx.strokeStyle = '#334155';
        ctx.beginPath();
        ctx.moveTo(0, gP.y);
        ctx.lineTo(cw, gP.y);
        ctx.stroke();

        // Deflector shield
        var s1 = toPx(shield.x1, shield.y1);
        var s2 = toPx(shield.x2, shield.y2);
        ctx.save();
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 5;
        ctx.lineCap = 'round';
        ctx.shadowColor = '#f59e0b';
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.moveTo(s1.x, s1.y);
        ctx.lineTo(s2.x, s2.y);
        ctx.stroke();
        ctx.restore();

        // Target orb
        var tp = toPx(target.x, target.y);
        var tr = (target.r / W_M) * cw;
        ctx.save();
        ctx.fillStyle = hitRegistered ? 'rgba(16, 185, 129, 0.25)' : 'rgba(56, 189, 248, 0.16)';
        ctx.strokeStyle = hitRegistered ? '#10b981' : '#38bdf8';
        ctx.lineWidth = 2.5;
        ctx.shadowColor = hitRegistered ? '#10b981' : '#38bdf8';
        ctx.shadowBlur = 14;
        ctx.beginPath();
        ctx.arc(tp.x, tp.y, tr, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(tp.x, tp.y, tr * 0.42, 0, Math.PI * 2);
        ctx.fillStyle = hitRegistered ? '#10b981' : '#38bdf8';
        ctx.fill();
        ctx.restore();

        // Cannon & aim vector
        var cp = toPx(CANNON.x, CANNON.y);
        var rad = (parseFloat(aRange.value) * Math.PI) / 180;
        var vVal = parseFloat(vRange.value);
        var aimLen = 18 + (vVal / 68) * 32;
        ctx.save();
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.75)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(cp.x, cp.y);
        ctx.lineTo(cp.x + Math.cos(rad) * aimLen, cp.y - Math.sin(rad) * aimLen);
        ctx.stroke();
        ctx.fillStyle = '#e2e8f0';
        ctx.beginPath();
        ctx.arc(cp.x, cp.y, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // Trail
        if (trail.length > 1) {
          ctx.save();
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          for (var i = 0; i < trail.length; i++) {
            var pt = toPx(trail[i].x, trail[i].y);
            if (i === 0) ctx.moveTo(pt.x, pt.y);
            else ctx.lineTo(pt.x, pt.y);
          }
          ctx.stroke();
          ctx.restore();
        }

        // Projectile
        if (proj) {
          var pp = toPx(proj.x, proj.y);
          ctx.save();
          ctx.fillStyle = '#f8fafc';
          ctx.shadowColor = '#38bdf8';
          ctx.shadowBlur = 12;
          ctx.beginPath();
          ctx.arc(pp.x, pp.y, 5, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // Sparks
        for (var j = sparks.length - 1; j >= 0; j--) {
          var sp = sparks[j];
          var spp = toPx(sp.x, sp.y);
          ctx.fillStyle = sp.color;
          ctx.globalAlpha = Math.max(0, sp.life);
          ctx.fillRect(spp.x - 2, spp.y - 2, 4, 4);
          ctx.globalAlpha = 1;
          sp.x += sp.vx * 0.016;
          sp.y += sp.vy * 0.016;
          sp.life -= 0.04;
          if (sp.life <= 0) sparks.splice(j, 1);
        }
      }

      function spawnSparks(x, y, color, count) {
        for (var i = 0; i < count; i++) {
          var ang = Math.random() * Math.PI * 2;
          var spd = 6 + Math.random() * 18;
          sparks.push({ x: x, y: y, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd, color: color, life: 1 });
        }
      }

      function simulateShot(v, deg, recordOnly) {
        var rad = (deg * Math.PI) / 180;
        var x = CANNON.x;
        var y = CANNON.y;
        var vx = v * Math.cos(rad);
        var vy = v * Math.sin(rad);
        var dt = 0.02;
        var bounced = false;
        for (var step = 0; step < 320; step++) {
          x += vx * dt;
          y += vy * dt;
          vy -= G * dt;
          if (Math.hypot(x - target.x, y - target.y) <= target.r + 0.8) {
            return { hit: true, bounced: bounced };
          }
          var sd = segDist(x, y, shield.x1, shield.y1, shield.x2, shield.y2);
          if (sd.dist < 1.1) {
            var dot = vx * sd.nx + vy * sd.ny;
            if (dot < 0) {
              vx = (vx - 2 * dot * sd.nx) * 0.92;
              vy = (vy - 2 * dot * sd.ny) * 0.92;
              x += sd.nx * 1.1;
              y += sd.ny * 1.1;
              bounced = true;
            }
          }
          if (x < 0 || x > W_M || y < 2 || y > H_M + 20) break;
        }
        return { hit: false, bounced: bounced };
      }

      function fire() {
        if (animId) cancelAnimationFrame(animId);
        var v = parseFloat(vRange.value);
        var deg = parseFloat(aRange.value);
        var rad = (deg * Math.PI) / 180;
        proj = {
          x: CANNON.x,
          y: CANNON.y,
          vx: v * Math.cos(rad),
          vy: v * Math.sin(rad),
          t: 0,
          bounceCooldown: 0
        };
        trail = [{ x: proj.x, y: proj.y }];
        hitRegistered = false;
        lastTelemAt = 0;
        setStatus('Projectile in flight...', '');

        function tick() {
          var sub = 2;
          var dt = 0.015;
          for (var s = 0; s < sub; s++) {
            proj.t += dt;
            proj.x += proj.vx * dt;
            proj.y += proj.vy * dt;
            proj.vy -= G * dt;
            if (proj.bounceCooldown > 0) proj.bounceCooldown -= dt;

            var sd = segDist(proj.x, proj.y, shield.x1, shield.y1, shield.x2, shield.y2);
            if (sd.dist < 1.1 && proj.bounceCooldown <= 0) {
              var dot = proj.vx * sd.nx + proj.vy * sd.ny;
              if (dot < 0) {
                proj.vx = (proj.vx - 2 * dot * sd.nx) * 0.92;
                proj.vy = (proj.vy - 2 * dot * sd.ny) * 0.92;
                proj.x += sd.nx * 1.1;
                proj.y += sd.ny * 1.1;
                proj.bounceCooldown = 0.12;
                spawnSparks(proj.x, proj.y, '#f59e0b', 10);
              }
            }

            if (Math.hypot(proj.x - target.x, proj.y - target.y) <= target.r + 0.8) {
              hitRegistered = true;
              spawnSparks(target.x, target.y, '#10b981', 18);
              onTargetHit(v, deg);
              drawScene();
              animId = null;
              return;
            }
          }

          trail.push({ x: proj.x, y: proj.y });
          if (trail.length > 260) trail.shift();

          var now = Date.now();
          if (now - lastTelemAt >= 120) {
            lastTelemAt = now;
            keyframeCount++;
            telemText.textContent = 'Keyframes: ' + keyframeCount;
            if (window.HubSDK && window.HubSDK.telemetry) {
              window.HubSDK.telemetry.recordKeyframe({
                t: Math.round(proj.t * 1000),
                x: Number(proj.x.toFixed(2)),
                y: Number(proj.y.toFixed(2)),
                v: v,
                theta: deg
              }).catch(function() {});
            }
          }

          drawScene();
          if (proj.x < 0 || proj.x > W_M || proj.y < 2 || proj.y > H_M + 25) {
            setStatus('Missed target. Adjust v or angle and fire again!', 'warn');
            proj = null;
            animId = null;
            drawScene();
            return;
          }
          animId = requestAnimationFrame(tick);
        }

        animId = requestAnimationFrame(tick);
      }

      async function onTargetHit(v, deg) {
        hits++;
        hitsPill.textContent = 'Hits: ' + hits;
        var elapsed = Date.now() - attemptStart;
        setStatus('TARGET BREACHED! Submitting mastery...', 'ok');
        try {
          if (window.HubSDK && window.HubSDK.storage) {
            await window.HubSDK.storage.set('vb_stats', JSON.stringify({ hits: hits, lastSeed: currentSeed }));
          }
          if (window.HubSDK && window.HubSDK.mastery) {
            var res = await window.HubSDK.mastery.submitAttempt({
              promptHash: 'vb_' + currentSeed + '_' + hits + '_' + Math.round(v * 10) + '_' + Math.round(deg * 10),
              elapsedMs: elapsed,
              difficulty: 2,
              score: 1.0
            });
            setStatus(res && res.accepted ? 'TARGET BREACHED! Mastery verified (' + res.code + ').' : 'Hit! (' + (res ? res.message : 'recorded') + ')', res && res.accepted ? 'ok' : 'warn');
          }
        } catch (err) {
          setStatus('Hit! Mastery note: ' + err.message, 'warn');
        }
      }

      function syncInputs(fromNum) {
        if (fromNum) {
          vRange.value = vNum.value;
          aRange.value = aNum.value;
        } else {
          vNum.value = vRange.value;
          aNum.value = aRange.value;
        }
        vRead.textContent = parseFloat(vRange.value).toFixed(1) + ' m/s';
        aRead.textContent = parseFloat(aRange.value).toFixed(1) + ' deg';
        drawScene();
      }

      vRange.addEventListener('input', function() { syncInputs(false); });
      aRange.addEventListener('input', function() { syncInputs(false); });
      vNum.addEventListener('change', function() { syncInputs(true); });
      aNum.addEventListener('change', function() { syncInputs(true); });
      document.getElementById('btn-fire').addEventListener('click', fire);

      document.getElementById('btn-hint').addEventListener('click', function() {
        for (var v = 20; v <= 64; v += 2) {
          for (var deg = 14; deg <= 78; deg += 2) {
            var sim = simulateShot(v, deg, true);
            if (sim.hit) {
              setStatus('Aim Hint: try v ~ ' + v + ' m/s, theta ~ ' + deg + ' deg' + (sim.bounced ? ' (ricochet!)' : ''), 'warn');
              return;
            }
          }
        }
        setStatus('Aim Hint: try higher velocity (40-58 m/s) around 35-55 deg.', 'warn');
      });

      document.getElementById('btn-next').addEventListener('click', function() {
        seedIdx++;
        setupLevel(currentSeed.split('#')[0] + '#' + seedIdx);
      });

      if (window.HubSDK && window.HubSDK.lifecycle) {
        window.HubSDK.lifecycle.ready()
          .then(function(res) {
            var seed = (res && res.seed) || (window.HubSDK.context && window.HubSDK.context.seed) || 'default';
            if (window.HubSDK.storage) {
              window.HubSDK.storage.get('vb_stats').then(function(raw) {
                if (raw) {
                  try {
                    var parsed = JSON.parse(raw);
                    if (typeof parsed.hits === 'number') {
                      hits = parsed.hits;
                      hitsPill.textContent = 'Hits: ' + hits;
                    }
                  } catch (e) {}
                }
              }).catch(function() {});
            }
            setupLevel(seed);
          })
          .catch(function() {
            setupLevel('default');
          });
      } else {
        setupLevel('default');
      }
    })();
  </script>
</body>
</html>`;

export const VECTOR_BREACH_MANIFEST: CartridgeManifest = {
  id: 'devteam.vector-breach',
  version: '1.0.0',
  title: 'Vector-Breach: Kinematics & Ricochet',
  hub: 'GameHub',
  subMode: 'study-game',
  topicTag: 'physics:kinematics',
  permissions: ['lifecycle', 'storage', 'mastery', 'telemetry'],
  maxBundleBytes: 51200,
  antiCheat: {
    minSolveMs: 1500,
  },
  entryHtml: VECTOR_BREACH_HTML,
};
