// Real-Chrome end-to-end check via CDP (no external dependencies).
// Usage: node tools/e2e-cdp.mjs [baseUrl] [debugPort]
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = process.env.AIB_SHOTS || path.join(os.tmpdir(), "aib-shots");
fs.mkdirSync(OUT, { recursive: true });
const URL_ = (process.argv[2] || "http://127.0.0.1:8777/").replace(/\/?$/, "/");
const PORT = process.argv[3] || "9333";

let ws, seq = 0; const pending = new Map(); const events = [];
function send(method, params = {}, sessionId) {
  return new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params, sessionId }));
  });
}
function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }
let failures = 0, passes = 0;
function check(name, cond, extra) {
  if (cond) { passes++; console.log("PASS", name); } else { failures++; console.log("FAIL", name, extra === undefined ? "" : JSON.stringify(extra)); }
}

async function main() {
  const ver = await (await fetch("http://127.0.0.1:" + PORT + "/json/version")).json();
  ws = new WebSocket(ver.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    if (msg.id && pending.has(msg.id)) { const p = pending.get(msg.id); pending.delete(msg.id); if (msg.error) p.reject(new Error(msg.error.message)); else p.resolve(msg.result); }
    else if (msg.method) events.push(msg);
  };
  console.log("browser:", ver.Browser);

  async function newPage(width, height, mobile, dpr) {
    const ctx = await send("Target.createBrowserContext", {});
    const { targetId } = await send("Target.createTarget", { url: "about:blank", browserContextId: ctx.browserContextId });
    const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
    await send("Page.enable", {}, sessionId);
    await send("Runtime.enable", {}, sessionId);
    await send("Log.enable", {}, sessionId);
    await send("Network.enable", {}, sessionId);
    await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: dpr || 1, mobile: !!mobile }, sessionId);
    if (mobile) await send("Emulation.setTouchEmulationEnabled", { enabled: true }, sessionId);
    const errors = [];
    events.length = 0;
    return {
      sessionId, targetId, ctxId: ctx.browserContextId, errors,
      async eval(expr) {
        const r = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true }, sessionId);
        if (r.exceptionDetails) throw new Error("eval error: " + JSON.stringify(r.exceptionDetails).slice(0, 600));
        return r.result.value;
      },
      async goto(url) {
        await send("Page.navigate", { url }, sessionId);
        for (let i = 0; i < 60; i++) { await sleep(150); try { const ok = await this.eval("document.readyState === 'complete' && !!window.__AIB_APP__"); if (ok) return; } catch (e) {} }
        throw new Error("page did not become ready");
      },
      async shot(name, full) {
        const r = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: !!full, fromSurface: true }, sessionId);
        fs.writeFileSync(path.join(OUT, name + ".png"), Buffer.from(r.data, "base64"));
        console.log("shot", name);
      },
      async metrics() {
        return await this.eval("({sw: document.documentElement.scrollWidth, iw: window.innerWidth, sh: document.documentElement.scrollHeight, ih: window.innerHeight})");
      },
      async click(sel) {
        const ok = await this.eval(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return false; el.click(); return true; })()`);
        if (!ok) throw new Error("click: missing " + sel);
        await sleep(120);
      },
      async clickText(sel, text) {
        const ok = await this.eval(`(() => { const els=[...document.querySelectorAll(${JSON.stringify(sel)})]; const el=els.find(e=>e.textContent.includes(${JSON.stringify(text)})); if(!el) return false; el.click(); return true; })()`);
        if (!ok) throw new Error("clickText: missing " + sel + " / " + text);
        await sleep(120);
      },
      async type(sel, value) {
        const ok = await this.eval(`(() => { const el=document.querySelector(${JSON.stringify(sel)}); if(!el) return false; el.focus(); el.value=${JSON.stringify(value)}; el.dispatchEvent(new Event('input',{bubbles:true})); return true; })()`);
        if (!ok) throw new Error("type: missing " + sel);
        await sleep(80);
      },
      async key(key, code, keyCode) {
        await send("Input.dispatchKeyEvent", { type: "keyDown", key, code, windowsVirtualKeyCode: keyCode || 0 }, sessionId);
        await send("Input.dispatchKeyEvent", { type: "keyUp", key, code, windowsVirtualKeyCode: keyCode || 0 }, sessionId);
        await sleep(120);
      },
      async close() { try { await send("Target.disposeBrowserContext", { browserContextId: ctx.browserContextId }); } catch (e) {} }
    };
  }

  // ================= desktop =================
  const d = await newPage(1280, 860, false, 1);
  await d.goto(URL_);
  await sleep(500);
  await d.shot("d01-home", true);
  let m = await d.metrics();
  check("desktop: no horizontal overflow", m.sw <= m.iw, m);
  check("desktop: 9 topic cards", (await d.eval("document.querySelectorAll('.topic').length")) === 9);
  check("desktop: stats show 236", (await d.eval("document.querySelector('.hstat b').textContent")) === "236");
  // theme toggle
  const themeBefore = await d.eval("document.documentElement.getAttribute('data-theme')");
  await d.click("#btnTheme");
  check("desktop: theme toggles", (await d.eval("document.documentElement.getAttribute('data-theme')")) !== themeBefore);
  await d.shot("d02-home-light", true);
  // back to dark
  await d.click("#btnTheme");
  check("desktop: theme toggles back", (await d.eval("document.documentElement.getAttribute('data-theme')")) === themeBefore);

  // topic 1
  await d.click(".topic");
  await sleep(200);
  await d.shot("d03-topic", true);
  check("desktop: topic header", (await d.eval("document.querySelector('.theader h2').textContent")) === "性能度量");
  check("desktop: keypoints rendered", (await d.eval("document.querySelectorAll('.kp').length")) >= 5);

  // practice: answer first single correctly by inspecting DATA via UI state
  await d.click('[data-act="practice-topic"]');
  await sleep(200);
  await d.shot("d04-practice-single", false);
  const q1 = await d.eval("(() => { const q=window.__AIB_DATA__.topics[0].questions[0]; return {answer:q.answer, stem:q.stem}; })()");
  await d.click('.opt[data-i="' + q1.answer + '"]');
  await sleep(200);
  check("desktop: verdict ok shown", await d.eval("document.getElementById('verdict').classList.contains('ok')"));
  check("desktop: explanation visible", await d.eval("document.getElementById('verdict').textContent.includes('全部判为正常')"));
  await d.shot("d05-practice-answered", false);
  // wrong answer next
  await d.click("#nextBtn");
  const q2 = await d.eval("(() => { const q=window.__AIB_DATA__.topics[0].questions[1]; return {answer:q.answer, type:q.type}; })()");
  await d.click('.opt[data-i="' + ((q2.answer + 1) % 4) + '"]');
  await sleep(150);
  check("desktop: wrong verdict bad", await d.eval("document.getElementById('verdict').classList.contains('bad')"));
  await d.shot("d06-practice-wrong", false);
  // wrong book has 1
  await d.click('[data-act="quit"]');
  await sleep(150);
  check("desktop: quit returns to topic", await d.eval("!!document.querySelector('.theader')"));
  await d.click("#btnBack");
  await sleep(150);
  check("desktop: home wrong count = 1", (await d.eval("document.querySelectorAll('.hstat b')[3].textContent")) === "1");

  // fill question via search
  await d.type("#searchBox", "TP = 10");
  await d.click('[data-act="search"]');
  await sleep(150);
  for (let i = 0; i < 12; i++) { if (await d.eval("!!document.getElementById('fillIn')")) break; await d.click("#nextBtn"); }
  check("desktop: fill question reached via search", await d.eval("!!document.getElementById('fillIn')"));
  await d.type("#fillIn", "0.77");
  await d.click("#fillBtn");
  await sleep(150);
  check("desktop: fill 0.77 accepted", await d.eval("document.getElementById('verdict').classList.contains('ok')"));
  await d.shot("d07-practice-fill", false);
  await d.click('[data-act="quit"]');

  // short question
  await d.click("#btnBack"); // back to home from practice
  await sleep(120);
  await d.type("#searchBox", "猫分类器的混淆矩阵为 TP");
  await d.click('[data-act="search"]');
  await sleep(150);
  check("desktop: short question rendered", await d.eval("!!document.getElementById('shortIn')"));
  await d.type("#shortIn", "准确率 0.83，精确率 0.77，召回率 0.56，F1 0.65；癌症筛查更关注召回率。");
  await d.click("#refBtn");
  await sleep(150);
  check("desktop: reference revealed", await d.eval("!!document.querySelector('.ref')"));
  await d.shot("d08-practice-short", false);
  await d.click('[data-act="self-ok"]');
  await sleep(150);
  check("desktop: self grade ok", await d.eval("document.getElementById('verdict').classList.contains('ok')"));
  await d.click('[data-act="quit"]');
  await d.click("#btnBack");
  await sleep(120);

  // flashcard
  await d.click('[data-act="flash"]');
  await sleep(200);
  await d.shot("d09-flash-front", false);
  check("desktop: flash front", await d.eval("!!document.getElementById('flashCard') && !document.getElementById('flashCard').classList.contains('flipped')"));
  await d.click("#flashCard");
  await sleep(650);
  check("desktop: flash flipped", await d.eval("document.getElementById('flashCard').classList.contains('flipped')"));
  await d.shot("d10-flash-back", false);
  await d.click('[data-act="f-know"]');
  check("desktop: flash advanced", await d.eval("document.querySelector('.qmeta b').textContent.startsWith('2 /')"));
  await d.click("#btnBack");
  await sleep(120);

  // pitfalls
  await d.click('[data-act="pit"]');
  await sleep(200);
  check("desktop: pitfalls 9 cards", (await d.eval("document.querySelectorAll('.pitcard').length")) === 9);
  await d.shot("d11-pitfalls", true);
  await d.click("#btnBack");
  await sleep(120);

  // cheat sheet
  await d.click('[data-act="cheat"]');
  await sleep(200);
  check("desktop: cheatsheet formulas", (await d.eval("document.querySelectorAll('.formula').length")) === 5);
  await d.shot("d12-cheat", true);
  m = await d.metrics();
  check("desktop cheat: no horizontal overflow", m.sw <= m.iw, m);
  await d.click("#btnBack");
  await sleep(120);

  // lab CM
  await d.click('[data-act="lab"]');
  await sleep(200);
  await d.shot("d13-lab-cm", true);
  check("desktop: lab 4 metrics", (await d.eval("document.querySelectorAll('.metric').length")) === 4);
  check("desktop: lab F1 = 0.65", (await d.eval("document.querySelectorAll('.metric .mv')[3].textContent")) === "0.65");
  await d.type('[data-cm="tp"]', "0");
  check("desktop: lab recall becomes 0.00", (await d.eval("document.querySelectorAll('.metric .mv')[2].textContent")) === "0.00");
  check("desktop: lab warning about recall", await d.eval("document.getElementById('cmNote').textContent.includes('召回率为 0')"));
  await d.shot("d14-lab-cm-zero", false);
  await d.click('[data-act="cm-preset"][data-preset="cancer"]');
  check("desktop: cancer preset recall 0.90", (await d.eval("document.querySelectorAll('.metric .mv')[2].textContent")) === "0.90");
  // lab pool
  await d.click('[data-act="lab-tab"][data-tab="pool"]');
  await sleep(150);
  await d.shot("d15-lab-pool", true);
  check("desktop: max pool output", (await d.eval("[...document.querySelectorAll('#poolOut div')].map(d=>d.textContent).join(',')")) === "8,6,9,9");
  await d.click('[data-act="pool-mode"][data-mode="avg"]');
  check("desktop: mean pool output", (await d.eval("[...document.querySelectorAll('#poolOut div')].map(d=>d.textContent).join(',')")) === "6.25,3.5,5.25,5.25");
  await d.click("#btnBack");
  await sleep(120);

  // wrong book
  await d.click('[data-act="wrong"]');
  await sleep(150);
  check("desktop: wrong book opens", (await d.eval("document.getElementById('topTitle').textContent")).includes("错题本"));
  await d.shot("d16-wrongbook", false);
  await d.click('[data-act="quit"]');
  await sleep(120);

  // mock exam
  await d.click('[data-act="mock"]');
  await sleep(150);
  check("desktop: mock exam 20 q", (await d.eval("document.querySelector('.qmeta b').textContent")).includes("/ 20"));
  await d.click('[data-act="quit"]');
  await sleep(120);

  // PWA manifest reachable
  const man = await d.eval("fetch('./manifest.webmanifest').then(r=>r.json()).then(j=>j.name)");
  check("desktop: manifest loads", typeof man === "string" && man.includes("深度学习"), man);

  // console errors?
  const errs = events.filter((e) => (e.method === "Runtime.exceptionThrown") || (e.method === "Log.entryAdded" && e.params.entry.level === "error"));
  check("desktop: no runtime errors", errs.length === 0, errs.slice(0, 3).map((e) => JSON.stringify(e.params).slice(0, 200)));
  await d.close();

  // ================= mobile =================
  const mob = await newPage(390, 844, true, 2);
  await mob.goto(URL_);
  await sleep(500);
  await mob.shot("m01-home", true);
  m = await mob.metrics();
  check("mobile: no horizontal overflow on home", m.sw <= m.iw, m);
  const tapTargets = await mob.eval("Math.min(...[...document.querySelectorAll('.btn, .iconbtn, .navbtn, .q, .topic')].filter(e=>e.offsetParent!==null).map(e=>Math.min(e.getBoundingClientRect().height, e.getBoundingClientRect().width)))");
  check("mobile: tap targets >= 36px", tapTargets >= 36, tapTargets);
  await mob.click(".topic");
  await sleep(200);
  await mob.shot("m02-topic", true);
  m = await mob.metrics();
  check("mobile: no horizontal overflow on topic", m.sw <= m.iw, m);
  await mob.click('[data-act="practice-topic"]');
  await sleep(200);
  await mob.shot("m03-practice", false);
  m = await mob.metrics();
  check("mobile: no horizontal overflow on practice", m.sw <= m.iw, m);
  await mob.click('.opt[data-i="1"]');
  await sleep(200);
  await mob.shot("m04-practice-answered", false);
  await mob.click('[data-act="quit"]');
  await mob.click("#btnBack");
  await sleep(120);
  // mobile flash
  await mob.click('[data-act="flash"]');
  await sleep(200);
  await mob.click("#flashCard");
  await sleep(650);
  await mob.shot("m05-flash-back", false);
  m = await mob.metrics();
  check("mobile: no horizontal overflow on flash", m.sw <= m.iw, m);
  // check flash face overflow (text fits inside card)
  const face = await mob.eval("(() => { const f=document.querySelector('.flash-face.back'); return {sh:f.scrollHeight, ch:f.clientHeight}; })()");
  check("mobile: flash back fits without clipping", face.sh <= face.ch + 2, face);
  await mob.click("#btnBack");
  await sleep(120);
  // mobile cheat
  await mob.click('[data-act="cheat"]');
  await sleep(200);
  await mob.shot("m06-cheat", true);
  m = await mob.metrics();
  check("mobile: no horizontal overflow on cheatsheet", m.sw <= m.iw, m);
  await mob.click("#btnBack");
  await sleep(120);
  // mobile lab
  await mob.click('[data-act="lab"]');
  await sleep(200);
  await mob.shot("m07-lab", true);
  m = await mob.metrics();
  check("mobile: no horizontal overflow on lab", m.sw <= m.iw, m);
  const merr = events.filter((e) => (e.method === "Runtime.exceptionThrown") || (e.method === "Log.entryAdded" && e.params.entry.level === "error"));
  check("mobile: no runtime errors", merr.length === 0, merr.slice(0, 2).map((e) => JSON.stringify(e.params).slice(0, 200)));
  await mob.close();

  console.log("\nRESULT passes=" + passes + " failures=" + failures);
  ws.close();
  process.exit(failures ? 1 : 0);
}
main().catch((e) => { console.error("FATAL", e && e.stack || e); process.exit(2); });
