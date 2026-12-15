import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import backend from '../bridge/backend';
import type {
  CartridgeManifest,
  HubType,
  MasteryResult,
  SessionContext,
  WatchdogStatus,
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

const MAX_MANIFEST_BUNDLE_BYTES = 153600;
const MAX_RPC_PAYLOAD_BYTES = 64 * 1024;
const WATCHDOG_INTERVAL_MS = 2000;
const WATCHDOG_TIMEOUT_MS = 2500;

const CSP_META_TAG =
  '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\' \'wasm-unsafe-eval\'; style-src \'unsafe-inline\'; img-src data: blob:; connect-src \'none\';">';

export interface CartridgeRunnerOptions {
  container: HTMLElement;
  manifest: CartridgeManifest;
  nodeId: string;
  seed?: string;
  pipeInput?: { mimeType: string; data: unknown };
  onMasteryUpdate?: (result: MasteryResult) => void;
  onMasteryAttempt?: (result: MasteryResult) => void;
  onPipeEmit?: (payload: { mimeType: string; data: unknown }) => void;
  onWatchdogHalt?: (message: string) => void;
  onWatchdogStatus?: (status: WatchdogStatus) => void;
  onReady?: () => void;
  onError?: (error: Error) => void;
}

function utf8ByteLength(value: string): number {
  return new TextEncoder().encode(value).length;
}

function generateSessionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `sess_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function validateCartridgeManifest(manifest: CartridgeManifest): void {
  if (!manifest || typeof manifest !== 'object') {
    throw new Error('Invalid CartridgeManifest: expected object');
  }
  if (!manifest.id || typeof manifest.id !== 'string') {
    throw new Error('Invalid CartridgeManifest: missing id');
  }
  if (!VALID_HUBS.has(manifest.hub)) {
    throw new Error(`Invalid CartridgeManifest: unsupported hub "${String(manifest.hub)}"`);
  }
  if (!Array.isArray(manifest.permissions)) {
    throw new Error('Invalid CartridgeManifest: permissions must be an array');
  }
  if (
    typeof manifest.maxBundleBytes !== 'number' ||
    manifest.maxBundleBytes <= 0 ||
    manifest.maxBundleBytes > MAX_MANIFEST_BUNDLE_BYTES
  ) {
    throw new Error(
      `Invalid CartridgeManifest: maxBundleBytes must be between 1 and ${MAX_MANIFEST_BUNDLE_BYTES}`,
    );
  }
  if (
    !manifest.antiCheat ||
    typeof manifest.antiCheat.minSolveMs !== 'number' ||
    manifest.antiCheat.minSolveMs < 0
  ) {
    throw new Error('Invalid CartridgeManifest: antiCheat.minSolveMs must be >= 0');
  }
  const actualBytes = utf8ByteLength(manifest.entryHtml ?? '');
  if (actualBytes > manifest.maxBundleBytes) {
    throw new Error(
      `Invalid CartridgeManifest: bundle size (${actualBytes} bytes) exceeds maxBundleBytes (${manifest.maxBundleBytes})`,
    );
  }
}

function injectHeadPayload(entryHtml: string, headPayload: string): string {
  const headOpenMatch = /<head([^>]*)>/i.exec(entryHtml);
  if (headOpenMatch) {
    const insertAt = headOpenMatch.index + headOpenMatch[0].length;
    return (
      entryHtml.slice(0, insertAt) +
      '\n' +
      headPayload +
      '\n' +
      entryHtml.slice(insertAt)
    );
  }
  return `<head>\n${headPayload}\n</head>\n${entryHtml}`;
}

export class CartridgeRunner {
  private readonly options: CartridgeRunnerOptions;
  private readonly sessionId: string;
  private readonly sessionContext: SessionContext;
  private readonly keyframes: unknown[] = [];
  private iframe: HTMLIFrameElement | null = null;
  private status: WatchdogStatus = 'starting';
  private pingIntervalId: number | null = null;
  private pongTimeoutId: number | null = null;
  private pendingNonce: string | null = null;
  private destroyed = false;
  private mountStarted = false;
  private tauriLanUnlisten: UnlistenFn | null = null;

  private readonly boundMessageHandler: (event: MessageEvent) => void;
  private readonly boundLanEventHandler: (event: Event) => void;

  constructor(options: CartridgeRunnerOptions) {
    validateCartridgeManifest(options.manifest);
    this.options = options;
    this.sessionId = generateSessionId();
    this.sessionContext = {
      nodeId: options.nodeId,
      cartridgeId: options.manifest.id,
      topicTag: options.manifest.topicTag,
      seed: options.seed ?? 'default',
      subMode: options.manifest.subMode ?? 'study-game',
      pipeInput: options.pipeInput,
    };
    this.boundMessageHandler = this.handleWindowMessage.bind(this);
    this.boundLanEventHandler = this.handleLocalLanEvent.bind(this);
    this.mount();
  }

  public getStatus(): WatchdogStatus {
    return this.status;
  }

  public mount(): void {
    if (this.destroyed || this.iframe || this.mountStarted) return;
    this.mountStarted = true;
    this.setStatus('starting');

    if (this.sessionContext.subMode === 'break-room') {
      backend
        .deductBreakRoomCredit(1)
        .then(() => {
          if (!this.destroyed) {
            this.mountIframe();
          }
        })
        .catch((err) => {
          if (this.destroyed) return;
          const error = err instanceof Error ? err : new Error(String(err));
          this.setStatus('halted');
          this.options.onError?.(error);
          this.options.onWatchdogHalt?.(error.message || 'INSUFFICIENT_BREAK_CREDITS');
        });
      return;
    }

    this.mountIframe();
  }

  private mountIframe(): void {
    if (this.destroyed || this.iframe) return;

    const shim = buildHubSdkShim({
      sessionId: this.sessionId,
      cartridgeId: this.sessionContext.cartridgeId,
      nodeId: this.sessionContext.nodeId,
      topicTag: this.sessionContext.topicTag,
      hub: this.options.manifest.hub,
      seed: this.sessionContext.seed,
      subMode: this.sessionContext.subMode,
      pipeInput: this.sessionContext.pipeInput,
    });

    const headPayload = `${CSP_META_TAG}\n<script>\n${shim}\n</script>`;
    const srcdoc = injectHeadPayload(this.options.manifest.entryHtml, headPayload);

    const iframe = document.createElement('iframe');
    iframe.setAttribute('sandbox', 'allow-scripts');
    iframe.style.width = '100%';
    iframe.style.height = '100%';
    iframe.style.border = '0';
    iframe.style.display = 'block';
    iframe.srcdoc = srcdoc;

    this.iframe = iframe;
    window.addEventListener('message', this.boundMessageHandler);
    window.addEventListener('tessyr:lan-message', this.boundLanEventHandler);
    if (typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window) {
      listen<unknown>('lan:message', (ev) => {
        this.forwardLanPayload(ev.payload);
      })
        .then((unlisten) => {
          if (this.destroyed) {
            unlisten();
          } else {
            this.tauriLanUnlisten = unlisten;
          }
        })
        .catch(() => {
          // Ignore if event plugin is unavailable
        });
    }
    this.options.container.appendChild(iframe);

    this.pingIntervalId = window.setInterval(() => {
      this.sendWatchdogPing();
    }, WATCHDOG_INTERVAL_MS);
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.cleanupRuntime();
    if (this.status !== 'halted') {
      this.setStatus('stopped');
    }
  }

  private setStatus(next: WatchdogStatus): void {
    this.status = next;
    this.options.onWatchdogStatus?.(next);
  }

  private cleanupRuntime(): void {
    window.removeEventListener('message', this.boundMessageHandler);
    window.removeEventListener('tessyr:lan-message', this.boundLanEventHandler);
    if (this.tauriLanUnlisten) {
      this.tauriLanUnlisten();
      this.tauriLanUnlisten = null;
    }
    if (this.pingIntervalId !== null) {
      window.clearInterval(this.pingIntervalId);
      this.pingIntervalId = null;
    }
    if (this.pongTimeoutId !== null) {
      window.clearTimeout(this.pongTimeoutId);
      this.pongTimeoutId = null;
    }
    this.pendingNonce = null;
    if (this.iframe) {
      this.iframe.remove();
      this.iframe = null;
    }
  }

  private sendWatchdogPing(): void {
    if (this.destroyed || !this.iframe?.contentWindow) return;
    if (this.pendingNonce !== null) return;

    const nonce = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    this.pendingNonce = nonce;

    try {
      this.iframe.contentWindow.postMessage(
        { __tessyrWatchdog: 'PING', nonce },
        '*',
      );
    } catch {
      this.haltWatchdog();
      return;
    }

    this.pongTimeoutId = window.setTimeout(() => {
      if (this.pendingNonce === nonce && !this.destroyed) {
        this.haltWatchdog();
      }
    }, WATCHDOG_TIMEOUT_MS);
  }

  private haltWatchdog(): void {
    this.cleanupRuntime();
    this.setStatus('halted');
    this.options.onWatchdogHalt?.('Cartridge Halted (Infinite Loop Detected)');
  }

  private handleLocalLanEvent(event: Event): void {
    const custom = event as CustomEvent<unknown>;
    this.forwardLanPayload(custom.detail);
  }

  private forwardLanPayload(payload: unknown): void {
    if (this.destroyed || !this.iframe?.contentWindow) return;
    this.iframe.contentWindow.postMessage(
      { __tessyrLanEvent: true, payload },
      '*',
    );
  }

  private requiredPermissionFor(method: string): string | null {
    if (method === 'lifecycle.ready') return 'lifecycle';
    if (method.startsWith('storage.')) return 'storage';
    if (method.startsWith('mastery.')) return 'mastery';
    if (method.startsWith('telemetry.')) return 'telemetry';
    if (method === 'ai.reason') return 'ai.reason';
    if (method === 'ai.searchReferences') {
      const perms = this.options.manifest.permissions;
      if (perms.includes('ai.search')) return 'ai.search';
      if (perms.includes('ai')) return 'ai';
      return 'lifecycle';
    }
    if (method.startsWith('lan.')) {
      const perms = this.options.manifest.permissions;
      if (perms.includes('lan')) return 'lan';
      return 'lifecycle';
    }
    if (method === 'pipe.emit') {
      const perms = this.options.manifest.permissions;
      if (perms.includes('pipe')) return 'pipe';
      if (
        this.options.manifest.pipe?.emits &&
        this.options.manifest.pipe.emits.length > 0
      ) {
        return 'lifecycle';
      }
      return 'pipe';
    }
    return null;
  }

  private postRpcReply(
    id: unknown,
    result: unknown,
    error?: { code: string; message: string },
  ): void {
    if (this.destroyed || !this.iframe?.contentWindow) return;
    this.iframe.contentWindow.postMessage(
      error
        ? { __tessyrRpcReply: true, id, error }
        : { __tessyrRpcReply: true, id, result },
      '*',
    );
  }

  private async handleWindowMessage(event: MessageEvent): Promise<void> {
    if (this.destroyed || !this.iframe || event.source !== this.iframe.contentWindow) {
      return;
    }

    const data = event.data;
    if (!data || typeof data !== 'object') return;

    if (data.__tessyrWatchdog === 'PONG') {
      if (this.pendingNonce !== null && data.nonce === this.pendingNonce) {
        this.pendingNonce = null;
        if (this.pongTimeoutId !== null) {
          window.clearTimeout(this.pongTimeoutId);
          this.pongTimeoutId = null;
        }
        if (this.status !== 'alive') {
          this.setStatus('alive');
        }
      }
      return;
    }

    if (data.__tessyrRpc !== true) return;

    const id = data.id;
    const method = typeof data.method === 'string' ? data.method : '';
    const params =
      data.params && typeof data.params === 'object'
        ? (data.params as Record<string, unknown>)
        : {};

    let payloadBytes = 0;
    try {
      payloadBytes = utf8ByteLength(JSON.stringify(data));
    } catch {
      this.postRpcReply(id, undefined, {
        code: 'ERR_INVALID_PAYLOAD',
        message: 'Failed to serialize RPC payload',
      });
      return;
    }

    if (payloadBytes > MAX_RPC_PAYLOAD_BYTES) {
      this.postRpcReply(id, undefined, {
        code: 'ERR_PAYLOAD_TOO_LARGE',
        message: `Payload size ${payloadBytes} exceeds 64 KB limit`,
      });
      return;
    }

    const requiredPerm = this.requiredPermissionFor(method);
    if (!requiredPerm) {
      this.postRpcReply(id, undefined, {
        code: 'ERR_METHOD_NOT_FOUND',
        message: `Unknown RPC method "${method}"`,
      });
      return;
    }

    if (!this.options.manifest.permissions.includes(requiredPerm)) {
      this.postRpcReply(id, undefined, {
        code: 'ERR_PERMISSION_DENIED',
        message: `ERR_PERMISSION_DENIED: missing "${requiredPerm}" permission for ${method}`,
      });
      return;
    }

    try {
      const result = await this.dispatchRpc(method, params);
      this.postRpcReply(id, result);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.postRpcReply(id, undefined, {
        code: 'ERR_BACKEND',
        message,
      });
    }
  }

  private async dispatchRpc(
    method: string,
    params: Record<string, unknown>,
  ): Promise<unknown> {
    const cartridgeId = this.options.manifest.id;

    switch (method) {
      case 'lifecycle.ready':
        if (this.status === 'starting') {
          this.setStatus('alive');
        }
        this.options.onReady?.();
        return {
          ok: true,
          sessionId: this.sessionId,
          ...this.sessionContext,
        };

      case 'storage.get':
        return backend.kvGet(cartridgeId, String(params.key ?? ''));

      case 'storage.set':
        await backend.kvSet(
          cartridgeId,
          String(params.key ?? ''),
          String(params.value ?? ''),
        );
        return { ok: true };

      case 'storage.remove':
        await backend.kvRemove(cartridgeId, String(params.key ?? ''));
        return { ok: true };

      case 'storage.keys':
        return backend.kvKeys(cartridgeId);

      case 'mastery.submitAttempt': {
        const elapsedMs = Number(params.elapsedMs ?? 0);
        const result = await backend.submitMasteryAttempt({
          nodeId: this.options.nodeId,
          cartridgeId,
          promptHash: String(params.promptHash ?? ''),
          elapsedMs,
          difficulty: Number(params.difficulty ?? 1),
          score: Number(params.score ?? 1),
          sessionId: this.sessionId,
        });
        this.options.onMasteryAttempt?.(result);
        if (result.accepted) {
          if (this.keyframes.length > 0) {
            try {
              await backend.saveGhostTrace(
                cartridgeId,
                this.sessionContext.seed,
                elapsedMs,
                JSON.stringify(this.keyframes),
              );
            } catch {
              // Ghost trace persistence is best-effort
            }
          }
          this.options.onMasteryUpdate?.(result);
        }
        return result;
      }

      case 'telemetry.recordKeyframe':
        if (params.data !== undefined) {
          this.keyframes.push(params.data);
        }
        return { recorded: true, count: this.keyframes.length };

      case 'ai.reason':
        return backend.llmReason(
          String(params.prompt ?? ''),
          this.options.manifest.topicTag,
          'socratic',
        );

      case 'ai.searchReferences':
        return backend.searchReferences(String(params.query ?? ''));

      case 'lan.getPeers':
        return backend.lanGetPeers();

      case 'lan.broadcast':
        await backend.lanBroadcast(String(params.payload ?? ''));
        return { ok: true };

      case 'lan.sendTo':
        await backend.lanSendTo(
          String(params.peerId ?? ''),
          String(params.payload ?? ''),
        );
        return { ok: true };

      case 'pipe.emit':
        this.options.onPipeEmit?.({
          mimeType: String(params.mimeType ?? ''),
          data: params.data,
        });
        return { emitted: true };

      default:
        throw new Error(`Unsupported RPC method: ${method}`);
    }
  }
}

export default CartridgeRunner;
