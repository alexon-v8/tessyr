import type { CartridgeManifest } from '../types/tessyr';

export interface ExportedCartridge {
  filename: string;
  html: string;
  byteLength: number;
}

function buildStandaloneHubSdkScript(manifest: CartridgeManifest): string {
  const compactManifest = {
    id: manifest.id,
    version: manifest.version,
    title: manifest.title,
    hub: manifest.hub,
    subMode: manifest.subMode ?? 'study-game',
    topicTag: manifest.topicTag,
    permissions: manifest.permissions,
    antiCheat: manifest.antiCheat,
  };
  const safeManifestJson = JSON.stringify(compactManifest).replace(/<\//g, '<\\/');

  return `(function(){
'use strict';
var M=${safeManifestJson};
window.__TESSYR_EMBEDDED_MANIFEST__=M;
var KV_KEY='tessyr_export_kv_'+M.id;
var ATT_KEY='tessyr_export_att_'+M.id;
function loadKv(){try{return JSON.parse(localStorage.getItem(KV_KEY)||'{}')||{};}catch(e){return {};}}
function saveKv(o){try{localStorage.setItem(KV_KEY,JSON.stringify(o));}catch(e){}}
function loadAtt(){try{var a=JSON.parse(localStorage.getItem(ATT_KEY)||'[]');return Array.isArray(a)?a:[];}catch(e){return [];}}
function saveAtt(a){try{localStorage.setItem(ATT_KEY,JSON.stringify(a));}catch(e){}}
var ctx={ok:true,sessionId:'standalone_'+Date.now(),nodeId:'standalone',cartridgeId:M.id,topicTag:M.topicTag,seed:'default',subMode:M.subMode};
window.HubSDK=Object.freeze({
  context:Object.freeze(ctx),
  lifecycle:Object.freeze({ready:function(){return Promise.resolve(ctx);}}),
  storage:Object.freeze({
    get:function(k){var kv=loadKv();var s=String(k);return Promise.resolve(s in kv?kv[s]:null);},
    set:function(k,v){var kv=loadKv();kv[String(k)]=String(v);saveKv(kv);return Promise.resolve({ok:true});},
    remove:function(k){var kv=loadKv();delete kv[String(k)];saveKv(kv);return Promise.resolve({ok:true});},
    keys:function(){return Promise.resolve(Object.keys(loadKv()));}
  }),
  mastery:Object.freeze({
    submitAttempt:function(a){
      a=a||{};
      var minMs=(M.antiCheat&&M.antiCheat.minSolveMs)||0;
      var elapsed=Number(a.elapsedMs||0);
      if(elapsed<minMs){return Promise.resolve({accepted:false,code:'TOO_FAST',message:'Below minSolveMs '+minMs,unlockedNodes:[],nodeState:'frontier',masteryLevel:0});}
      var list=loadAtt();
      var hash=String(a.promptHash||'');
      if(list.some(function(x){return x===hash;})){return Promise.resolve({accepted:false,code:'DUPLICATE_HASH',message:'Duplicate hash',unlockedNodes:[],nodeState:'cleared',masteryLevel:1});}
      list.push(hash);saveAtt(list);
      return Promise.resolve({accepted:true,code:'ACCEPTED',message:'Standalone mastery saved locally',unlockedNodes:[],nodeState:'cleared',masteryLevel:Math.min(5,list.length)});
    }
  }),
  telemetry:Object.freeze({recordKeyframe:function(){return Promise.resolve({recorded:true});}}),
  ai:Object.freeze({
    reason:function(){return Promise.reject(new Error('ERR_OFFLINE_STANDALONE'));},
    searchReferences:function(){return Promise.resolve([]);}
  }),
  lan:Object.freeze({
    getPeers:function(){return Promise.resolve([]);},
    broadcast:function(){return Promise.resolve({ok:true});},
    sendTo:function(){return Promise.resolve({ok:true});},
    onMessage:function(){return function(){};}
  })
});
})();`;
}

export function exportCartridgeHtml(manifest: CartridgeManifest): ExportedCartridge {
  const sdkScript = `<script>\n${buildStandaloneHubSdkScript(manifest)}\n</script>`;
  const headMatch = /<head([^>]*)>/i.exec(manifest.entryHtml);
  let html: string;
  if (headMatch) {
    const insertAt = headMatch.index + headMatch[0].length;
    html =
      manifest.entryHtml.slice(0, insertAt) +
      '\n' +
      sdkScript +
      '\n' +
      manifest.entryHtml.slice(insertAt);
  } else {
    html = `<head>\n${sdkScript}\n</head>\n${manifest.entryHtml}`;
  }

  const byteLength = new TextEncoder().encode(html).length;
  const safeId = manifest.id.replace(/[^a-zA-Z0-9._-]+/g, '_');
  return {
    filename: `${safeId}.cart.html`,
    html,
    byteLength,
  };
}
