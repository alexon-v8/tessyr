export interface HubSdkSessionContext {
  sessionId: string;
  cartridgeId: string;
  nodeId: string;
  topicTag: string;
  hub: string;
  seed: string;
  subMode: 'study-game' | 'break-room';
  pipeInput?: {
    mimeType: string;
    data: unknown;
  };
}

export function buildHubSdkShim(sessionContext: HubSdkSessionContext): string {
  const safeContextJson = JSON.stringify(sessionContext).replace(/<\//g, '<\\/');

  return `(function() {
  'use strict';
  var CONTEXT = ${safeContextJson};
  var pending = Object.create(null);
  var lanListeners = [];
  var nextId = 1;

  window.addEventListener('message', function(event) {
    var data = event && event.data;
    if (!data || typeof data !== 'object') return;

    if (data.__tessyrWatchdog === 'PING') {
      window.parent.postMessage({
        __tessyrWatchdog: 'PONG',
        nonce: data.nonce
      }, '*');
      return;
    }

    if (data.__tessyrLanEvent === true) {
      for (var i = 0; i < lanListeners.length; i++) {
        try { lanListeners[i](data.payload); } catch (e) {}
      }
      return;
    }

    if (data.__tessyrRpcReply === true && data.id !== undefined) {
      var entry = pending[data.id];
      if (!entry) return;
      delete pending[data.id];
      if (data.error) {
        var err = new Error(typeof data.error === 'string' ? data.error : (data.error.message || 'RPC Error'));
        if (data.error && typeof data.error === 'object' && data.error.code) {
          err.code = data.error.code;
        }
        entry.reject(err);
      } else {
        entry.resolve(data.result);
      }
    }
  });

  function callRpc(method, params) {
    return new Promise(function(resolve, reject) {
      var id = nextId++;
      pending[id] = { resolve: resolve, reject: reject };
      try {
        window.parent.postMessage({
          __tessyrRpc: true,
          id: id,
          method: method,
          params: params === undefined ? {} : params
        }, '*');
      } catch (err) {
        delete pending[id];
        reject(err);
      }
    });
  }

  var HubSDK = Object.freeze({
    context: Object.freeze(CONTEXT),
    lifecycle: Object.freeze({
      ready: function() {
        return callRpc('lifecycle.ready', {});
      }
    }),
    storage: Object.freeze({
      get: function(key) {
        return callRpc('storage.get', { key: String(key) });
      },
      set: function(key, val) {
        return callRpc('storage.set', { key: String(key), value: String(val) });
      },
      remove: function(key) {
        return callRpc('storage.remove', { key: String(key) });
      },
      keys: function() {
        return callRpc('storage.keys', {});
      }
    }),
    mastery: Object.freeze({
      submitAttempt: function(attempt) {
        return callRpc('mastery.submitAttempt', attempt || {});
      }
    }),
    telemetry: Object.freeze({
      recordKeyframe: function(data) {
        return callRpc('telemetry.recordKeyframe', { data: data });
      }
    }),
    ai: Object.freeze({
      reason: function(prompt) {
        return callRpc('ai.reason', { prompt: String(prompt) });
      },
      searchReferences: function(query) {
        return callRpc('ai.searchReferences', { query: String(query) });
      }
    }),
    lan: Object.freeze({
      getPeers: function() {
        return callRpc('lan.getPeers', {});
      },
      broadcast: function(payload) {
        return callRpc('lan.broadcast', { payload: String(payload) });
      },
      sendTo: function(peerId, payload) {
        return callRpc('lan.sendTo', { peerId: String(peerId), payload: String(payload) });
      },
      onMessage: function(cb) {
        if (typeof cb === 'function') {
          lanListeners.push(cb);
        }
        return function() {
          var idx = lanListeners.indexOf(cb);
          if (idx >= 0) lanListeners.splice(idx, 1);
        };
      }
    }),
    pipe: Object.freeze({
      emit: function(mimeType, data) {
        return callRpc('pipe.emit', { mimeType: String(mimeType), data: data });
      }
    })
  });

  Object.defineProperty(window, 'HubSDK', {
    value: HubSDK,
    writable: false,
    configurable: false
  });
})();`;
}
