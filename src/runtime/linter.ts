import type {
  CartridgeManifest,
  HubType,
  LintDiagnostic,
  LintReport,
} from '../types/tessyr';
import { buildHubSdkShim } from './hubSdkGuest';

const VALID_HUBS: ReadonlySet<HubType> = new Set([
  'GameHub',
  'UtilHub',
  'LabHub',
  'DrillHub',
  'PackHub',
  'BossHub',
  'SkinHub',
]);

const MAX_BUNDLE_BYTES = 153600;
const DYNAMIC_TIMEOUT_MS = 3000;
const CSP_META_TAG =
  '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\' \'wasm-unsafe-eval\'; style-src \'unsafe-inline\'; img-src data: blob:; connect-src \'none\';">';

function buildLintProbeScript(): string {
  return `(function(){
  'use strict';
  window.addEventListener('error', function(ev) {
    window.parent.postMessage({
      __tessyrLintProbe: 'ERROR',
      message: ev.message || 'Uncaught script error',
      line: typeof ev.lineno === 'number' ? ev.lineno : undefined
    }, '*');
  });
  window.addEventListener('unhandledrejection', function(ev) {
    var reason = ev.reason;
    var msg = reason && reason.message ? reason.message : String(reason || 'Unhandled promise rejection');
    window.parent.postMessage({
      __tessyrLintProbe: 'ERROR',
      message: msg
    }, '*');
  });
  function sendMetrics() {
    var sw = document.documentElement ? document.documentElement.scrollWidth : 0;
    var bw = document.body ? document.body.scrollWidth : 0;
    window.parent.postMessage({
      __tessyrLintProbe: 'METRICS',
      scrollWidth: Math.max(sw, bw)
    }, '*');
  }
  window.addEventListener('load', function() {
    setTimeout(sendMetrics, 80);
  });
})();`;
}

function injectHead(entryHtml: string, payload: string): string {
  const m = /<head([^>]*)>/i.exec(entryHtml);
  if (m) {
    const idx = m.index + m[0].length;
    return entryHtml.slice(0, idx) + '\n' + payload + '\n' + entryHtml.slice(idx);
  }
  return `<head>\n${payload}\n</head>\n${entryHtml}`;
}

function runStaticChecks(manifest: CartridgeManifest): {
  byteLength: number;
  diagnostics: LintDiagnostic[];
} {
  const diagnostics: LintDiagnostic[] = [];
  const html = typeof manifest.entryHtml === 'string' ? manifest.entryHtml : '';
  const byteLength = new TextEncoder().encode(html).length;

  if (!manifest.id || !manifest.id.trim()) {
    diagnostics.push({
      rule: 'ERR_INVALID_MANIFEST',
      severity: 'error',
      message: 'Manifest id is required.',
    });
  }
  if (!manifest.version || !manifest.version.trim()) {
    diagnostics.push({
      rule: 'ERR_INVALID_MANIFEST',
      severity: 'error',
      message: 'Manifest version is required.',
    });
  }
  if (!manifest.title || !manifest.title.trim()) {
    diagnostics.push({
      rule: 'ERR_INVALID_MANIFEST',
      severity: 'error',
      message: 'Manifest title is required.',
    });
  }
  if (!VALID_HUBS.has(manifest.hub)) {
    diagnostics.push({
      rule: 'ERR_INVALID_MANIFEST',
      severity: 'error',
      message: `Invalid hub "${String(manifest.hub)}".`,
    });
  }
  if (!Array.isArray(manifest.permissions)) {
    diagnostics.push({
      rule: 'ERR_INVALID_MANIFEST',
      severity: 'error',
      message: 'Manifest permissions must be an array.',
    });
  }
  if (
    typeof manifest.maxBundleBytes !== 'number' ||
    manifest.maxBundleBytes <= 0 ||
    manifest.maxBundleBytes > MAX_BUNDLE_BYTES
  ) {
    diagnostics.push({
      rule: 'ERR_INVALID_MANIFEST',
      severity: 'error',
      message: `maxBundleBytes must be between 1 and ${MAX_BUNDLE_BYTES}.`,
    });
  }
  if (
    !manifest.antiCheat ||
    typeof manifest.antiCheat.minSolveMs !== 'number' ||
    manifest.antiCheat.minSolveMs < 0
  ) {
    diagnostics.push({
      rule: 'ERR_INVALID_MANIFEST',
      severity: 'error',
      message: 'antiCheat.minSolveMs must be >= 0.',
    });
  }
  if (byteLength > MAX_BUNDLE_BYTES) {
    diagnostics.push({
      rule: 'ERR_BUNDLE_TOO_LARGE',
      severity: 'error',
      message: `Bundle is ${byteLength} bytes (max ${MAX_BUNDLE_BYTES} bytes).`,
    });
  }

  const lines = html.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const lineNum = i + 1;
    const line = lines[i];

    // Check external URLs (exempt standard W3C SVG/XHTML XML namespace URIs)
    const sanitizedForXmlns = line
      .replace(/["']http:\/\/www\.w3\.org\/2000\/svg["']/gi, '""')
      .replace(/["']http:\/\/www\.w3\.org\/1999\/xhtml["']/gi, '""');
    if (/https?:\/\//i.test(sanitizedForXmlns)) {
      diagnostics.push({
        rule: 'ERR_EXTERNAL_URL',
        severity: 'error',
        message: 'External HTTP/HTTPS URLs are forbidden in offline cartridges.',
        line: lineNum,
      });
    }

    if (/\beval\s*\(/.test(line) || /\bnew\s+Function\s*\(/.test(line)) {
      diagnostics.push({
        rule: 'ERR_UNSAFE_EVAL',
        severity: 'error',
        message: 'Dynamic code execution (eval / new Function) is forbidden.',
        line: lineNum,
      });
    }
  }

  if (manifest.subMode === 'study-game' && !/mastery\.submitAttempt/.test(html)) {
    diagnostics.push({
      rule: 'ERR_MISSING_MASTERY_HOOK',
      severity: 'error',
      message:
        'study-game cartridges must call HubSDK.mastery.submitAttempt(...).',
    });
  }

  return { byteLength, diagnostics };
}

async function runDynamicProbe(manifest: CartridgeManifest): Promise<{
  readyFired: boolean;
  errorCount: number;
  responsiveFit: boolean;
  diagnostics: LintDiagnostic[];
}> {
  if (typeof document === 'undefined') {
    return {
      readyFired: false,
      errorCount: 0,
      responsiveFit: true,
      diagnostics: [],
    };
  }

  return new Promise((resolve) => {
    let readyFired = false;
    let errorCount = 0;
    let responsiveFit = true;
    let metricsReceived = false;
    let settled = false;
    const diagnostics: LintDiagnostic[] = [];

    const iframe = document.createElement('iframe');
    iframe.setAttribute('sandbox', 'allow-scripts');
    iframe.style.position = 'fixed';
    iframe.style.left = '-9999px';
    iframe.style.top = '0';
    iframe.style.width = '360px';
    iframe.style.height = '640px';
    iframe.style.border = '0';
    iframe.style.visibility = 'hidden';
    iframe.style.pointerEvents = 'none';

    const finish = () => {
      if (settled) return;
      settled = true;
      window.removeEventListener('message', onMessage);
      window.clearTimeout(timeoutId);
      if (settleTimer !== null) window.clearTimeout(settleTimer);
      iframe.remove();

      if (!readyFired) {
        diagnostics.push({
          rule: 'ERR_READY_TIMEOUT',
          severity: 'error',
          message: 'Cartridge did not call HubSDK.lifecycle.ready() within 3000ms.',
        });
      }
      if (!responsiveFit) {
        diagnostics.push({
          rule: 'ERR_RESPONSIVE_OVERFLOW',
          severity: 'error',
          message: 'Cartridge overflows 360px mobile viewport (scrollWidth > 365).',
        });
      }

      resolve({
        readyFired,
        errorCount,
        responsiveFit,
        diagnostics,
      });
    };

    let settleTimer: number | null = null;
    const maybeFinishEarly = () => {
      if (readyFired && metricsReceived && !settled) {
        if (settleTimer === null) {
          settleTimer = window.setTimeout(finish, 80);
        }
      }
    };

    const onMessage = (event: MessageEvent) => {
      if (event.source !== iframe.contentWindow) return;
      const data = event.data;
      if (!data || typeof data !== 'object') return;

      if (data.__tessyrWatchdog === 'PING') {
        iframe.contentWindow?.postMessage(
          { __tessyrWatchdog: 'PONG', nonce: data.nonce },
          '*',
        );
        return;
      }

      if (data.__tessyrLintProbe === 'ERROR') {
        errorCount += 1;
        diagnostics.push({
          rule: 'ERR_RUNTIME_EXCEPTION',
          severity: 'error',
          message: String(data.message || 'Uncaught runtime exception'),
          line: typeof data.line === 'number' ? data.line : undefined,
        });
        return;
      }

      if (data.__tessyrLintProbe === 'METRICS') {
        metricsReceived = true;
        const sw = Number(data.scrollWidth ?? 0);
        responsiveFit = sw <= 365;
        maybeFinishEarly();
        return;
      }

      if (data.__tessyrRpc === true && data.method === 'lifecycle.ready') {
        readyFired = true;
        iframe.contentWindow?.postMessage(
          {
            __tessyrRpcReply: true,
            id: data.id,
            result: {
              ok: true,
              sessionId: 'lint_probe',
              nodeId: 'lint_probe',
              cartridgeId: manifest.id,
              topicTag: manifest.topicTag,
              seed: 'default',
              subMode: manifest.subMode ?? 'study-game',
            },
          },
          '*',
        );
        maybeFinishEarly();
      } else if (data.__tessyrRpc === true) {
        iframe.contentWindow?.postMessage(
          {
            __tessyrRpcReply: true,
            id: data.id,
            result: null,
          },
          '*',
        );
      }
    };

    window.addEventListener('message', onMessage);
    const timeoutId = window.setTimeout(finish, DYNAMIC_TIMEOUT_MS);

    const shim = buildHubSdkShim({
      sessionId: 'lint_probe',
      cartridgeId: manifest.id || 'lint.draft',
      nodeId: 'lint_probe',
      topicTag: manifest.topicTag || 'general',
      hub: manifest.hub || 'GameHub',
      seed: 'default',
      subMode: manifest.subMode ?? 'study-game',
    });

    const headPayload = `${CSP_META_TAG}\n<script>\n${shim}\n</script>\n<script>\n${buildLintProbeScript()}\n</script>`;
    iframe.srcdoc = injectHead(manifest.entryHtml || '', headPayload);
    document.body.appendChild(iframe);
  });
}

export async function runSandboxLinter(
  manifest: CartridgeManifest,
): Promise<LintReport> {
  const startedAt = performance.now();
  const { byteLength, diagnostics: staticDiags } = runStaticChecks(manifest);
  const staticPassed = staticDiags.every((d) => d.severity !== 'error');

  const dynamic = await runDynamicProbe(manifest);
  const dynamicPassed =
    dynamic.readyFired && dynamic.errorCount === 0 && dynamic.responsiveFit;

  const diagnostics = [...staticDiags, ...dynamic.diagnostics];
  const durationMs = Math.round(performance.now() - startedAt);

  return {
    passed: staticPassed && dynamicPassed,
    durationMs,
    byteLength,
    staticPassed,
    dynamicPassed,
    readyFired: dynamic.readyFired,
    errorCount: dynamic.errorCount,
    responsiveFit: dynamic.responsiveFit,
    diagnostics,
  };
}
