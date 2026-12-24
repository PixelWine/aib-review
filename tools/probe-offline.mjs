// Probe: service-worker + offline reload on the deployed origin (run against https URL).
import fs from "node:fs"; import path from "node:path"; import os from "node:os";
const PORT = process.argv[2] || "9333"; const URL_ = (process.argv[3] || "https://pixelwine.github.io/aib-review/").replace(/\/?$/, "/");
const OUT = process.env.AIB_SHOTS || path.join(os.tmpdir(), "aib-shots"); fs.mkdirSync(OUT, { recursive: true });
const ver = await (await fetch("http://127.0.0.1:" + PORT + "/json/version")).json();
const ws = new WebSocket(ver.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
let seq = 0; const pending = new Map();
ws.onmessage = (m) => { const x = JSON.parse(m.data); if (x.id && pending.has(x.id)) { const p = pending.get(x.id); pending.delete(x.id); x.error ? p.reject(new Error(x.error.message)) : p.resolve(x.result); } };
const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => { const id = ++seq; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params, sessionId })); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fail = 0; const ck = (n, c, x) => { console.log((c ? "PASS " : "FAIL ") + n + (c ? "" : " :: " + JSON.stringify(x))); if (!c) fail++; };
const { browserContextId } = await send("Target.createBrowserContext", {});
const { targetId } = await send("Target.createTarget", { url: "about:blank", browserContextId });
const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
await send("Page.enable", {}, sessionId); await send("Runtime.enable", {}, sessionId); await send("Network.enable", {}, sessionId);
await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true }, sessionId);
const ev = async (expression) => { const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }, sessionId); if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 500)); return r.result.value; };
await send("Page.navigate", { url: URL_ }, sessionId);
for (let i = 0; i < 80; i++) { await sleep(200); try { if (await ev("document.readyState==='complete' && !!window.__AIB_APP__")) break; } catch (e) {} }
ck("online: page loaded from GitHub Pages", await ev("!!window.__AIB_APP__ && document.querySelectorAll('.topic').length===9"));
const swState = await ev("(async()=>{ if(!('serviceWorker' in navigator)) return 'no-sw'; const reg=await Promise.race([navigator.serviceWorker.ready,new Promise(r=>setTimeout(()=>r(null),12000))]); if(!reg) return 'timeout'; for(let i=0;i<40;i++){ if(reg.active && reg.active.state==='activated') return 'activated'; await new Promise(r=>setTimeout(r,250)); } return (reg.active&&reg.active.state)||'installing'; })()");
ck("service worker active", swState === "activated", swState);
const caches1 = await ev("caches.keys()");
ck("cache created", Array.isArray(caches1) && caches1.some(k=>k.includes('aib-review')), caches1);
const cached = await ev("(async()=>{const keys=await caches.keys();const c=await caches.open(keys.find(k=>k.includes('aib-review')));const ks=await c.keys();return ks.map(r=>r.url)})()");
console.log("cached urls:", cached);
ck("index cached", cached.some(u => u.endsWith('/aib-review/') || u.endsWith('/aib-review/index.html')));
// simulate offline and reload
await send("Network.emulateNetworkConditions", { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 }, sessionId);
await send("Page.reload", { ignoreCache: false }, sessionId);
await sleep(1600);
let offOk = false, title = "";
for (let i = 0; i < 30; i++) { try { offOk = await ev("document.readyState==='complete' && !!window.__AIB_APP__ && document.querySelectorAll('.topic').length===9"); title = await ev("document.title"); if (offOk) break; } catch (e) {} await sleep(250); }
ck("offline reload works from cache", offOk, title);
ck("offline bar visible", await ev("document.body.classList.contains('offline') && getComputedStyle(document.getElementById('offlineBar')).display !== 'none'"));
// offline interaction still works
await ev("document.querySelector('.topic').click()"); await sleep(250);
ck("offline: topic opens", await ev("!!document.querySelector('.theader')"));
const r = await send("Page.captureScreenshot", { format: "png", fromSurface: true }, sessionId);
fs.writeFileSync(path.join(OUT, "online-offline.png"), Buffer.from(r.data, "base64"));
await send("Network.emulateNetworkConditions", { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 }, sessionId);
await send("Target.disposeBrowserContext", { browserContextId }); ws.close();
console.log(fail ? "RESULT failures=" + fail : "RESULT all passed"); process.exit(fail ? 1 : 0);
