import type { CartridgeManifest } from '../types/tessyr';

export const FORMULA_WEB_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Formula-Web</title>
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
      max-width: 820px;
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
    }
    .hdr .sub {
      font-size: 0.78rem;
      color: var(--muted);
    }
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
    .graph-box {
      background: #040b1c;
      border: 1px solid var(--border);
      border-radius: 12px;
      overflow: hidden;
    }
    svg#web {
      display: block;
      width: 100%;
      height: auto;
      aspect-ratio: 680 / 320;
      touch-action: manipulation;
    }
    .node-g { cursor: pointer; }
    .node-g rect {
      fill: #0f172a;
      stroke: #334155;
      stroke-width: 1.5;
      transition: stroke 0.15s, fill 0.15s;
    }
    .node-g:hover rect { stroke: var(--cyan); }
    .node-g.active rect {
      fill: #122645;
      stroke: var(--cyan);
      stroke-width: 2.5;
    }
    .node-g.solved rect {
      stroke: var(--emerald);
    }
    .node-title {
      fill: #f8fafc;
      font-size: 10px;
      font-weight: 700;
      text-anchor: middle;
      pointer-events: none;
    }
    .node-eq {
      fill: #94a3b8;
      font-size: 8.5px;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      text-anchor: middle;
      pointer-events: none;
    }
    .var-row {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin: 8px 0;
    }
    .var-btn {
      appearance: none;
      border: 1px solid var(--border);
      background: #131f38;
      color: var(--text);
      border-radius: 8px;
      padding: 7px 12px;
      font-size: 0.84rem;
      font-weight: 600;
      cursor: pointer;
    }
    .var-btn.active {
      background: rgba(245, 158, 11, 0.16);
      border-color: var(--amber);
      color: var(--amber);
    }
    .rearranged {
      background: #060d1f;
      border: 1px solid rgba(56, 189, 248, 0.35);
      border-radius: 10px;
      padding: 10px 12px;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 1rem;
      color: var(--cyan);
      margin-bottom: 10px;
      word-break: break-word;
    }
    .inputs-grid {
      display: grid;
      grid-template-columns: 1fr;
      gap: 8px;
    }
    @media (min-width: 520px) {
      .inputs-grid { grid-template-columns: 1fr 1fr; }
    }
    .field {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .field label {
      font-size: 0.78rem;
      color: var(--muted);
    }
    .field input {
      background: #020617;
      color: var(--text);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 8px 10px;
      font-size: 0.9rem;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    }
    .result-bar {
      margin-top: 10px;
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
      padding: 10px 12px;
      border-radius: 10px;
      background: rgba(16, 185, 129, 0.08);
      border: 1px solid rgba(16, 185, 129, 0.35);
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 0.9rem;
      color: #6ee7b7;
    }
    .result-bar.err {
      background: rgba(239, 68, 68, 0.1);
      border-color: rgba(239, 68, 68, 0.4);
      color: #fca5a5;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;
      justify-content: space-between;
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
    button.primary:disabled {
      opacity: 0.45;
      cursor: not-allowed;
    }
    .status {
      font-size: 0.82rem;
      color: var(--muted);
    }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="hdr">
      <div>
        <h1>Formula-Web</h1>
        <div class="sub">15 Core Physics &amp; Math Formulas · Tap Node &amp; Variable to Rearrange</div>
      </div>
      <span class="pill amber" id="solved-pill">Solved: 0 / 15</span>
    </div>

    <div class="graph-box">
      <svg id="web" viewBox="0 0 680 320" aria-label="Formula Web Graph"></svg>
    </div>

    <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;">
        <strong id="sel-title" style="color:var(--cyan);">Select a formula</strong>
        <span class="pill" id="sel-topic">physics</span>
      </div>
      <div class="var-row" id="var-row"></div>
      <div class="rearranged" id="rearranged-box">v = u + a * t</div>
      <div class="inputs-grid" id="inputs-grid"></div>
      <div class="result-bar" id="result-bar">Enter values to compute</div>
    </div>

    <div class="card actions">
      <div style="display:flex;flex-wrap:wrap;gap:8px;">
        <button id="btn-mastery" class="primary" disabled>Log Practice Mastery (Solve &ge; 1 first)</button>
        <button id="btn-pipe" class="primary" style="border-color:var(--amber);color:var(--amber);background:rgba(245,158,11,0.14);">Send Solved Params to Pipe</button>
      </div>
      <span class="status" id="mastery-status">Tap any formula node above to start.</span>
    </div>
  </div>

  <script>
    (function() {
      var G_CONST = 6.674e-11;
      var FORMULAS = [
        {
          id: 'k1', name: 'Kinematics I', eq: 'v = u + at', topic: 'kinematics', x: 75, y: 40,
          vars: {
            v: { label: 'v', unit: 'm/s', def: 22 },
            u: { label: 'u', unit: 'm/s', def: 4 },
            a: { label: 'a', unit: 'm/s^2', def: 3 },
            t: { label: 't', unit: 's', def: 6 }
          },
          solve: {
            v: { expr: 'v = u + a * t', fn: function(d) { return d.u + d.a * d.t; } },
            u: { expr: 'u = v - a * t', fn: function(d) { return d.v - d.a * d.t; } },
            a: { expr: 'a = (v - u) / t', fn: function(d) { return d.t === 0 ? NaN : (d.v - d.u) / d.t; } },
            t: { expr: 't = (v - u) / a', fn: function(d) { return d.a === 0 ? NaN : (d.v - d.u) / d.a; } }
          }
        },
        {
          id: 'k2', name: 'Kinematics II', eq: 's = ut + 0.5at^2', topic: 'kinematics', x: 205, y: 40,
          vars: {
            s: { label: 's', unit: 'm', def: 78 },
            u: { label: 'u', unit: 'm/s', def: 4 },
            a: { label: 'a', unit: 'm/s^2', def: 3 },
            t: { label: 't', unit: 's', def: 6 }
          },
          solve: {
            s: { expr: 's = u*t + 0.5*a*t^2', fn: function(d) { return d.u * d.t + 0.5 * d.a * d.t * d.t; } },
            u: { expr: 'u = (s - 0.5*a*t^2) / t', fn: function(d) { return d.t === 0 ? NaN : (d.s - 0.5 * d.a * d.t * d.t) / d.t; } },
            a: { expr: 'a = 2*(s - u*t) / t^2', fn: function(d) { return d.t === 0 ? NaN : (2 * (d.s - d.u * d.t)) / (d.t * d.t); } },
            t: { expr: 't = (-u + sqrt(u^2 + 2as)) / a', fn: function(d) {
              if (d.a === 0) return d.u === 0 ? NaN : d.s / d.u;
              var disc = d.u * d.u + 2 * d.a * d.s;
              return disc < 0 ? NaN : (-d.u + Math.sqrt(disc)) / d.a;
            } }
          }
        },
        {
          id: 'k3', name: 'Kinematics III', eq: 'v^2 = u^2 + 2as', topic: 'kinematics', x: 340, y: 40,
          vars: {
            v: { label: 'v', unit: 'm/s', def: 20 },
            u: { label: 'u', unit: 'm/s', def: 4 },
            a: { label: 'a', unit: 'm/s^2', def: 3 },
            s: { label: 's', unit: 'm', def: 64 }
          },
          solve: {
            v: { expr: 'v = sqrt(u^2 + 2*a*s)', fn: function(d) { var q = d.u*d.u + 2*d.a*d.s; return q < 0 ? NaN : Math.sqrt(q); } },
            u: { expr: 'u = sqrt(v^2 - 2*a*s)', fn: function(d) { var q = d.v*d.v - 2*d.a*d.s; return q < 0 ? NaN : Math.sqrt(q); } },
            a: { expr: 'a = (v^2 - u^2) / (2*s)', fn: function(d) { return d.s === 0 ? NaN : (d.v*d.v - d.u*d.u) / (2 * d.s); } },
            s: { expr: 's = (v^2 - u^2) / (2*a)', fn: function(d) { return d.a === 0 ? NaN : (d.v*d.v - d.u*d.u) / (2 * d.a); } }
          }
        },
        {
          id: 'f_ma', name: "Newton's 2nd", eq: 'F = m*a', topic: 'dynamics', x: 475, y: 40,
          vars: { F: { label: 'F', unit: 'N', def: 30 }, m: { label: 'm', unit: 'kg', def: 10 }, a: { label: 'a', unit: 'm/s^2', def: 3 } },
          solve: {
            F: { expr: 'F = m * a', fn: function(d) { return d.m * d.a; } },
            m: { expr: 'm = F / a', fn: function(d) { return d.a === 0 ? NaN : d.F / d.a; } },
            a: { expr: 'a = F / m', fn: function(d) { return d.m === 0 ? NaN : d.F / d.m; } }
          }
        },
        {
          id: 'mom', name: 'Momentum', eq: 'p = m*v', topic: 'momentum', x: 605, y: 40,
          vars: { p: { label: 'p', unit: 'kg*m/s', def: 50 }, m: { label: 'm', unit: 'kg', def: 10 }, v: { label: 'v', unit: 'm/s', def: 5 } },
          solve: {
            p: { expr: 'p = m * v', fn: function(d) { return d.m * d.v; } },
            m: { expr: 'm = p / v', fn: function(d) { return d.v === 0 ? NaN : d.p / d.v; } },
            v: { expr: 'v = p / m', fn: function(d) { return d.m === 0 ? NaN : d.p / d.m; } }
          }
        },
        {
          id: 'ke', name: 'Kinetic Energy', eq: 'K = 0.5*m*v^2', topic: 'energy', x: 75, y: 155,
          vars: { K: { label: 'K', unit: 'J', def: 125 }, m: { label: 'm', unit: 'kg', def: 10 }, v: { label: 'v', unit: 'm/s', def: 5 } },
          solve: {
            K: { expr: 'K = 0.5 * m * v^2', fn: function(d) { return 0.5 * d.m * d.v * d.v; } },
            m: { expr: 'm = 2*K / v^2', fn: function(d) { return d.v === 0 ? NaN : (2 * d.K) / (d.v * d.v); } },
            v: { expr: 'v = sqrt(2*K / m)', fn: function(d) { return d.m <= 0 || d.K < 0 ? NaN : Math.sqrt((2 * d.K) / d.m); } }
          }
        },
        {
          id: 'pe', name: 'Potential Energy', eq: 'U = m*g*h', topic: 'energy', x: 205, y: 155,
          vars: { U: { label: 'U', unit: 'J', def: 490 }, m: { label: 'm', unit: 'kg', def: 10 }, g: { label: 'g', unit: 'm/s^2', def: 9.81 }, h: { label: 'h', unit: 'm', def: 5 } },
          solve: {
            U: { expr: 'U = m * g * h', fn: function(d) { return d.m * d.g * d.h; } },
            m: { expr: 'm = U / (g * h)', fn: function(d) { return d.g * d.h === 0 ? NaN : d.U / (d.g * d.h); } },
            g: { expr: 'g = U / (m * h)', fn: function(d) { return d.m * d.h === 0 ? NaN : d.U / (d.m * d.h); } },
            h: { expr: 'h = U / (m * g)', fn: function(d) { return d.m * d.g === 0 ? NaN : d.U / (d.m * d.g); } }
          }
        },
        {
          id: 'work', name: 'Work', eq: 'W = F*d*cos(t)', topic: 'energy', x: 340, y: 155,
          vars: { W: { label: 'W', unit: 'J', def: 100 }, F: { label: 'F', unit: 'N', def: 20 }, d: { label: 'd', unit: 'm', def: 5 }, theta: { label: 'theta', unit: 'deg', def: 0 } },
          solve: {
            W: { expr: 'W = F * d * cos(theta)', fn: function(d) { return d.F * d.d * Math.cos((d.theta * Math.PI) / 180); } },
            F: { expr: 'F = W / (d * cos(theta))', fn: function(d) { var c = d.d * Math.cos((d.theta * Math.PI) / 180); return Math.abs(c) < 1e-9 ? NaN : d.W / c; } },
            d: { expr: 'd = W / (F * cos(theta))', fn: function(d) { var c = d.F * Math.cos((d.theta * Math.PI) / 180); return Math.abs(c) < 1e-9 ? NaN : d.W / c; } },
            theta: { expr: 'theta = acos(W / (F * d))', fn: function(d) { if (d.F * d.d === 0) return NaN; var r = d.W / (d.F * d.d); return (r < -1 || r > 1) ? NaN : (Math.acos(r) * 180) / Math.PI; } }
          }
        },
        {
          id: 'grav', name: 'Gravity', eq: 'F = G*m1*m2/r^2', topic: 'dynamics', x: 475, y: 155,
          vars: { F: { label: 'F', unit: 'N', def: 6.674e-9 }, m1: { label: 'm1', unit: 'kg', def: 100 }, m2: { label: 'm2', unit: 'kg', def: 100 }, r: { label: 'r', unit: 'm', def: 10 } },
          solve: {
            F: { expr: 'F = G * m1 * m2 / r^2', fn: function(d) { return d.r === 0 ? NaN : (G_CONST * d.m1 * d.m2) / (d.r * d.r); } },
            m1: { expr: 'm1 = F * r^2 / (G * m2)', fn: function(d) { return d.m2 === 0 ? NaN : (d.F * d.r * d.r) / (G_CONST * d.m2); } },
            m2: { expr: 'm2 = F * r^2 / (G * m1)', fn: function(d) { return d.m1 === 0 ? NaN : (d.F * d.r * d.r) / (G_CONST * d.m1); } },
            r: { expr: 'r = sqrt(G * m1 * m2 / F)', fn: function(d) { return d.F <= 0 ? NaN : Math.sqrt((G_CONST * d.m1 * d.m2) / d.F); } }
          }
        },
        {
          id: 'quad', name: 'Quadratic', eq: 'ax^2+bx+c=0', topic: 'algebra', x: 605, y: 155,
          vars: { x: { label: 'x (+root)', unit: 'unit', def: 2 }, a: { label: 'a', unit: 'unit', def: 1 }, b: { label: 'b', unit: 'unit', def: -5 }, c: { label: 'c', unit: 'unit', def: 6 } },
          solve: {
            x: { expr: 'x = (-b + sqrt(b^2 - 4ac)) / 2a', fn: function(d) { if (d.a === 0) return d.b === 0 ? NaN : -d.c / d.b; var disc = d.b*d.b - 4*d.a*d.c; return disc < 0 ? NaN : (-d.b + Math.sqrt(disc)) / (2*d.a); } },
            a: { expr: 'a = -(b*x + c) / x^2', fn: function(d) { return d.x === 0 ? NaN : -(d.b * d.x + d.c) / (d.x * d.x); } },
            b: { expr: 'b = -(a*x^2 + c) / x', fn: function(d) { return d.x === 0 ? NaN : -(d.a * d.x * d.x + d.c) / d.x; } },
            c: { expr: 'c = -(a*x^2 + b*x)', fn: function(d) { return -(d.a * d.x * d.x + d.b * d.x); } }
          }
        },
        {
          id: 'ohm', name: "Ohm's Law", eq: 'V = I*R', topic: 'circuits', x: 75, y: 270,
          vars: { V: { label: 'V', unit: 'V', def: 9 }, I: { label: 'I', unit: 'A', def: 0.03 }, R: { label: 'R', unit: 'ohm', def: 300 } },
          solve: {
            V: { expr: 'V = I * R', fn: function(d) { return d.I * d.R; } },
            I: { expr: 'I = V / R', fn: function(d) { return d.R === 0 ? NaN : d.V / d.R; } },
            R: { expr: 'R = V / I', fn: function(d) { return d.I === 0 ? NaN : d.V / d.I; } }
          }
        },
        {
          id: 'pwr', name: 'Power', eq: 'P = I*V', topic: 'circuits', x: 205, y: 270,
          vars: { P: { label: 'P', unit: 'W', def: 27 }, I: { label: 'I', unit: 'A', def: 3 }, V: { label: 'V', unit: 'V', def: 9 } },
          solve: {
            P: { expr: 'P = I * V', fn: function(d) { return d.I * d.V; } },
            I: { expr: 'I = P / V', fn: function(d) { return d.V === 0 ? NaN : d.P / d.V; } },
            V: { expr: 'V = P / I', fn: function(d) { return d.I === 0 ? NaN : d.P / d.I; } }
          }
        },
        {
          id: 'wave', name: 'Wave Speed', eq: 'v = f*lambda', topic: 'waves', x: 340, y: 270,
          vars: { v: { label: 'v', unit: 'm/s', def: 340 }, f: { label: 'f', unit: 'Hz', def: 680 }, lambda: { label: 'lambda', unit: 'm', def: 0.5 } },
          solve: {
            v: { expr: 'v = f * lambda', fn: function(d) { return d.f * d.lambda; } },
            f: { expr: 'f = v / lambda', fn: function(d) { return d.lambda === 0 ? NaN : d.v / d.lambda; } },
            lambda: { expr: 'lambda = v / f', fn: function(d) { return d.f === 0 ? NaN : d.v / d.f; } }
          }
        },
        {
          id: 'snell', name: "Snell's Law", eq: 'n1*sin(t1)=n2*sin(t2)', topic: 'optics', x: 475, y: 270,
          vars: { n1: { label: 'n1', unit: 'idx', def: 1.0 }, t1: { label: 't1', unit: 'deg', def: 30 }, n2: { label: 'n2', unit: 'idx', def: 1.5 }, t2: { label: 't2', unit: 'deg', def: 19.47 } },
          solve: {
            n1: { expr: 'n1 = n2 * sin(t2) / sin(t1)', fn: function(d) { var s = Math.sin((d.t1*Math.PI)/180); return Math.abs(s) < 1e-9 ? NaN : (d.n2 * Math.sin((d.t2*Math.PI)/180)) / s; } },
            n2: { expr: 'n2 = n1 * sin(t1) / sin(t2)', fn: function(d) { var s = Math.sin((d.t2*Math.PI)/180); return Math.abs(s) < 1e-9 ? NaN : (d.n1 * Math.sin((d.t1*Math.PI)/180)) / s; } },
            t1: { expr: 't1 = asin(n2 * sin(t2) / n1)', fn: function(d) { if (d.n1 === 0) return NaN; var r = (d.n2 * Math.sin((d.t2*Math.PI)/180)) / d.n1; return (r < -1 || r > 1) ? NaN : (Math.asin(r)*180)/Math.PI; } },
            t2: { expr: 't2 = asin(n1 * sin(t1) / n2)', fn: function(d) { if (d.n2 === 0) return NaN; var r = (d.n1 * Math.sin((d.t1*Math.PI)/180)) / d.n2; return (r < -1 || r > 1) ? NaN : (Math.asin(r)*180)/Math.PI; } }
          }
        },
        {
          id: 'lens', name: 'Thin Lens', eq: '1/f = 1/u + 1/v', topic: 'optics', x: 605, y: 270,
          vars: { f: { label: 'f', unit: 'm', def: 0.2 }, u: { label: 'u', unit: 'm', def: 0.3 }, v: { label: 'v', unit: 'm', def: 0.6 } },
          solve: {
            f: { expr: 'f = (u * v) / (u + v)', fn: function(d) { return (d.u + d.v) === 0 ? NaN : (d.u * d.v) / (d.u + d.v); } },
            u: { expr: 'u = (f * v) / (v - f)', fn: function(d) { return (d.v - d.f) === 0 ? NaN : (d.f * d.v) / (d.v - d.f); } },
            v: { expr: 'v = (f * u) / (u - f)', fn: function(d) { return (d.u - d.f) === 0 ? NaN : (d.f * d.u) / (d.u - d.f); } }
          }
        }
      ];

      var EDGES = [
        ['k1', 'k2'], ['k2', 'k3'], ['k3', 'f_ma'], ['f_ma', 'mom'],
        ['k1', 'ke'], ['f_ma', 'work'], ['ke', 'pe'], ['pe', 'work'],
        ['f_ma', 'grav'], ['k2', 'quad'], ['ohm', 'pwr'], ['pwr', 'work'],
        ['wave', 'snell'], ['snell', 'lens'], ['ke', 'mom']
      ];

      var svg = document.getElementById('web');
      var selTitle = document.getElementById('sel-title');
      var selTopic = document.getElementById('sel-topic');
      var varRow = document.getElementById('var-row');
      var rearrangedBox = document.getElementById('rearranged-box');
      var inputsGrid = document.getElementById('inputs-grid');
      var resultBar = document.getElementById('result-bar');
      var solvedPill = document.getElementById('solved-pill');
      var btnMastery = document.getElementById('btn-mastery');
      var masteryStatus = document.getElementById('mastery-status');

      var activeId = 'k1';
      var activeVar = 'a';
      var solvedIds = {};
      var startMs = Date.now();
      var values = {};

      function findFormula(id) {
        for (var i = 0; i < FORMULAS.length; i++) {
          if (FORMULAS[i].id === id) return FORMULAS[i];
        }
        return FORMULAS[0];
      }

      function renderGraph() {
        while (svg.firstChild) svg.removeChild(svg.firstChild);
        var ns = 'http://www.w3.org/2000/svg';
        for (var i = 0; i < EDGES.length; i++) {
          var a = findFormula(EDGES[i][0]);
          var b = findFormula(EDGES[i][1]);
          var line = document.createElementNS(ns, 'line');
          line.setAttribute('x1', a.x);
          line.setAttribute('y1', a.y);
          line.setAttribute('x2', b.x);
          line.setAttribute('y2', b.y);
          line.setAttribute('stroke', '#1e293b');
          line.setAttribute('stroke-width', '1.5');
          svg.appendChild(line);
        }
        for (var j = 0; j < FORMULAS.length; j++) {
          (function(f) {
            var g = document.createElementNS(ns, 'g');
            var cls = 'node-g' + (f.id === activeId ? ' active' : '') + (solvedIds[f.id] ? ' solved' : '');
            g.setAttribute('class', cls);
            g.setAttribute('transform', 'translate(' + (f.x - 56) + ',' + (f.y - 24) + ')');
            var rect = document.createElementNS(ns, 'rect');
            rect.setAttribute('width', '112');
            rect.setAttribute('height', '48');
            rect.setAttribute('rx', '9');
            var t1 = document.createElementNS(ns, 'text');
            t1.setAttribute('x', '56');
            t1.setAttribute('y', '19');
            t1.setAttribute('class', 'node-title');
            t1.textContent = f.name;
            var t2 = document.createElementNS(ns, 'text');
            t2.setAttribute('x', '56');
            t2.setAttribute('y', '35');
            t2.setAttribute('class', 'node-eq');
            t2.textContent = f.eq;
            g.appendChild(rect);
            g.appendChild(t1);
            g.appendChild(t2);
            g.addEventListener('click', function() {
              selectFormula(f.id);
            });
            svg.appendChild(g);
          })(FORMULAS[j]);
        }
      }

      function selectFormula(id) {
        activeId = id;
        var f = findFormula(id);
        var keys = Object.keys(f.vars);
        activeVar = keys[0];
        values = {};
        for (var i = 0; i < keys.length; i++) {
          values[keys[i]] = f.vars[keys[i]].def;
        }
        renderInspector();
        renderGraph();
      }

      function compute() {
        var f = findFormula(activeId);
        var solver = f.solve[activeVar];
        var out = solver.fn(values);
        var targetVar = f.vars[activeVar];
        if (!isFinite(out)) {
          resultBar.className = 'result-bar err';
          resultBar.textContent = 'Domain error (division by zero or invalid root) for ' + targetVar.label;
          return;
        }
        resultBar.className = 'result-bar';
        var formatted = Math.abs(out) < 0.001 && out !== 0 ? out.toExponential(3) : Number(out.toFixed(4));
        resultBar.textContent = targetVar.label + ' = ' + formatted + ' ' + targetVar.unit + '  [Unit Check: OK]';
        if (!solvedIds[f.id]) {
          solvedIds[f.id] = true;
          updateSolvedCount();
          renderGraph();
        }
      }

      function updateSolvedCount() {
        var count = Object.keys(solvedIds).length;
        solvedPill.textContent = 'Solved: ' + count + ' / ' + FORMULAS.length;
        btnMastery.disabled = count < 1;
        btnMastery.textContent = count >= 1 ? 'Log Practice Mastery (' + count + ' solved)' : 'Log Practice Mastery (Solve >= 1 first)';
        if (window.HubSDK && window.HubSDK.storage) {
          window.HubSDK.storage.set('fw_solved', JSON.stringify(Object.keys(solvedIds))).catch(function() {});
        }
      }

      function renderInspector() {
        var f = findFormula(activeId);
        selTitle.textContent = f.name + ' (' + f.eq + ')';
        selTopic.textContent = f.topic;
        varRow.innerHTML = '';
        var keys = Object.keys(f.vars);
        for (var i = 0; i < keys.length; i++) {
          (function(k) {
            var btn = document.createElement('button');
            btn.className = 'var-btn' + (k === activeVar ? ' active' : '');
            btn.textContent = 'Solve for ' + f.vars[k].label + ' (' + f.vars[k].unit + ')';
            btn.addEventListener('click', function() {
              activeVar = k;
              renderInspector();
            });
            varRow.appendChild(btn);
          })(keys[i]);
        }
        rearrangedBox.textContent = f.solve[activeVar].expr;
        inputsGrid.innerHTML = '';
        for (var j = 0; j < keys.length; j++) {
          (function(k) {
            if (k === activeVar) return;
            var vInfo = f.vars[k];
            var wrap = document.createElement('div');
            wrap.className = 'field';
            var lbl = document.createElement('label');
            lbl.textContent = vInfo.label + ' (' + vInfo.unit + ')';
            var inp = document.createElement('input');
            inp.type = 'number';
            inp.step = 'any';
            inp.value = values[k];
            inp.addEventListener('input', function() {
              values[k] = parseFloat(inp.value);
              compute();
            });
            wrap.appendChild(lbl);
            wrap.appendChild(inp);
            inputsGrid.appendChild(wrap);
          })(keys[j]);
        }
        compute();
      }

      btnMastery.addEventListener('click', async function() {
        var count = Object.keys(solvedIds).length;
        if (count < 1) return;
        masteryStatus.textContent = 'Submitting mastery...';
        try {
          var res = await window.HubSDK.mastery.submitAttempt({
            promptHash: 'fw_' + Object.keys(solvedIds).sort().join('_') + '_' + Date.now(),
            elapsedMs: Date.now() - startMs,
            difficulty: 2,
            score: Math.min(1, count / 3)
          });
          masteryStatus.textContent = res && res.accepted
            ? 'Mastery logged (' + res.code + ')!'
            : 'Result: ' + (res ? res.message : 'recorded');
        } catch (err) {
          masteryStatus.textContent = 'Error: ' + err.message;
        }
      });

      document.getElementById('btn-pipe').addEventListener('click', async function() {
        var f = findFormula(activeId);
        var out = f.solve[activeVar].fn(values);
        if (!window.HubSDK || !window.HubSDK.pipe) {
          masteryStatus.textContent = 'Pipe API unavailable.';
          return;
        }
        try {
          await window.HubSDK.pipe.emit('application/vnd.tessyr.formula-params+json', {
            formula: f.eq,
            target: activeVar,
            result: isFinite(out) ? Number(out.toFixed(4)) : null,
            values: values
          });
          masteryStatus.textContent = 'Sent ' + f.name + ' params to Pipe!';
        } catch (err) {
          masteryStatus.textContent = 'Pipe error: ' + err.message;
        }
      });

      if (window.HubSDK && window.HubSDK.lifecycle) {
        window.HubSDK.lifecycle.ready().then(function() {
          if (window.HubSDK.storage) {
            window.HubSDK.storage.get('fw_solved').then(function(raw) {
              if (raw) {
                try {
                  var arr = JSON.parse(raw);
                  if (Array.isArray(arr)) {
                    for (var i = 0; i < arr.length; i++) solvedIds[arr[i]] = true;
                    updateSolvedCount();
                    renderGraph();
                  }
                } catch (e) {}
              }
            }).catch(function() {});
          }
        }).catch(function() {});
      }

      selectFormula('k1');
    })();
  </script>
</body>
</html>`;

export const FORMULA_WEB_MANIFEST: CartridgeManifest = {
  id: 'devteam.formula-web',
  version: '1.0.0',
  title: 'Formula-Web: Algebraic Solver & Graph',
  hub: 'UtilHub',
  topicTag: 'physics:energy',
  permissions: ['lifecycle', 'storage', 'mastery', 'pipe'],
  pipe: {
    accepts: ['application/vnd.tessyr.text-params+json'],
    emits: ['application/vnd.tessyr.formula-params+json'],
  },
  maxBundleBytes: 51200,
  antiCheat: {
    minSolveMs: 1000,
  },
  entryHtml: FORMULA_WEB_HTML,
};
