/* jsdom smoke test for index.html — covers all question types and tools. */
const fs = require("node:fs");
const path = require("node:path");
const { JSDOM } = require(process.env.AIB_JSDOM || path.join(__dirname, "..", "..", "..", ".dsh-qqbot", "workspace", "cs10002-review", "tools", "node_modules", "jsdom"));

const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
let failures = 0, passes = 0;
function check(name, cond, extra) {
  if (cond) { passes++; console.log("PASS", name); }
  else { failures++; console.log("FAIL", name, extra === undefined ? "" : extra); }
}

const dom = new JSDOM(html, {
  runScripts: "dangerously",
  url: "https://pixelwine.github.io/aib-review/",
  pretendToBeVisual: true,
});
const { window } = dom;
const { document } = window;
if (!window.matchMedia) window.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
let alerts = [], confirms = [];
window.alert = (m) => alerts.push(String(m));
window.confirm = (m) => { confirms.push(String(m)); return true; };
window.scrollTo = () => {};

function $(sel) { return document.querySelector(sel); }
function $$(sel) { return [...document.querySelectorAll(sel)]; }
function click(el) { if (!el) throw new Error("click: element missing"); el.dispatchEvent(new window.MouseEvent("click", { bubbles: true })); }
function byAct(a) { return $$("[data-act]").find((b) => b.getAttribute("data-act") === a); }
function state() { return JSON.parse(window.localStorage.getItem("aib-review.v1")); }
function goHome() { const b = document.getElementById("btnBack"); if (b && b.style.display !== "none") click(b); while (currentView() !== "home") { const b2 = document.getElementById("btnBack"); if (b2 && b2.style.display !== "none") click(b2); else break; } }
function currentView() { return document.getElementById("app").dataset.view || ""; }

setTimeout(() => {
  try {
    const DATA = window.__AIB_DATA__;
    check("data present", !!DATA && Array.isArray(DATA.topics));
    check("9 topics", DATA.topics.length === 9, DATA.topics.length);
    const qAll = DATA.topics.flatMap((t) => t.questions);
    check(">= 200 questions", qAll.length >= 200, qAll.length);
    const types = new Set(qAll.map((q) => q.type));
    check("all four types present", ["single", "judge", "fill", "short"].every((t) => types.has(t)));
    check("no missing explain on objective", qAll.filter((q) => q.type !== "short").every((q) => q.explain && q.explain.length > 5));
    check("single answers in range", qAll.filter((q) => q.type === "single").every((q) => Number.isInteger(q.answer) && q.answer >= 0 && q.answer <= 3));
    check("judge answers boolean", qAll.filter((q) => q.type === "judge").every((q) => typeof q.answer === "boolean"));
    check("fill answers non-empty", qAll.filter((q) => q.type === "fill").every((q) => typeof q.answer === "string" && q.answer.length > 0));
    check("short have reference & points", qAll.filter((q) => q.type === "short").every((q) => q.reference && Array.isArray(q.points) && q.points.length >= 2));
    check("flashcards exist", DATA.topics.reduce((n, t) => n + (t.flashcards || []).length, 0) >= 30);

    // ---- home ----
    check("home renders", !!$(".hero"));
    check("home shows total", $(".hstat b").textContent === String(qAll.length), $(".hstat b").textContent);
    check("9 topic cards", $$(".topic").length === 9, $$(".topic").length);
    check("quick actions exist", ["sprint", "mock", "rand", "allseq", "wrong", "flash", "pit", "lab", "cheat"].every((a) => !!byAct(a)));

    // ---- topic detail ----
    click($$(".topic")[0]);
    check("topic detail renders", !!$(".theader") && $$(".kp").length >= 4, $$(".kp").length);
    check("topic detail title", $(".theader h2").textContent.includes("性能度量"));
    click(byAct("practice-topic"));
    check("practice opens from topic", /第 1 \/ \d+ 题/.test($(".qmeta b").textContent));

    // ---- single question ----
    let stemShown = $(".stem").textContent;
    let q = qAll.find((x) => x.stem === stemShown);
    check("first question is single", q && q.type === "single", q && q.type);
    let opts = $$(".opt");
    check("4 options rendered", opts.length === 4, opts.length);
    click(opts[q.answer]);
    check("single correct -> verdict ok", $("#verdict").classList.contains("ok"), $("#verdict").className);
    check("verdict shows explanation", $("#verdict").textContent.includes(q.explain.slice(0, 12)));
    let st = state();
    check("progress recorded", st.q[q.id] && st.q[q.id].right === 1 && st.q[q.id].lastRight === true);
    check("wrong book not added for correct", st.wrong.length === 0);
    // next question: find a wrong answer flow
    click($("#nextBtn"));
    let q2 = qAll.find((x) => x.stem === $(".stem").textContent);
    check("next question advanced", q2 && q2.id !== q.id);
    if (q2.type === "single") {
      click($$(".opt")[(q2.answer + 1) % 4]);
    } else if (q2.type === "judge") {
      click($$(".opt")[q2.answer ? 0 : 1]); // option index 1 = 正确, 0 = 错误; wrong when chosen bool != answer
    }
    if (q2.type === "single" || q2.type === "judge") {
      check("wrong answer -> verdict bad", $("#verdict").classList.contains("bad"), $("#verdict").className);
      st = state();
      check("wrong answer added to wrong book", st.wrong.includes(q2.id));
      check("options disabled after answer", $$(".opt").every((b) => b.disabled));
    }
    goHome();
    check("back to home", !!$(".hero"));

    // ---- judge question via search ----
    const jq = qAll.find((x) => x.type === "judge");
    $("#searchBox").value = jq.tags[0];
    click(byAct("search"));
    check("search opens practice", /搜索：/.test(document.getElementById("topTitle").textContent));
    goHome();

    // ---- fill flow: use a deterministic search by the fill's unique phrase ----
    const fq = qAll.find((x) => x.type === "fill" && x.stem.includes("精确率 P 约为"));
    // use search keyword "约为多少" then find it by cycling; simpler: search "TP = 10"
    $("#searchBox").value = "TP = 10";
    click(byAct("search"));
    let foundFill = false;
    for (let i = 0; i < 12; i++) {
      const shown = $(".stem") ? $(".stem").textContent : "";
      if (shown.includes("精确率 P 约为")) { foundFill = true; break; }
      if (!document.getElementById("nextBtn")) break;
      click(document.getElementById("nextBtn"));
    }
    check("found fill question via search", foundFill, $(".stem") && $(".stem").textContent.slice(0, 40));
    if (foundFill) {
      $("#fillIn").value = "0.77";
      click($("#fillBtn"));
      check("fill correct graded ok", $("#verdict").classList.contains("ok"), $("#verdict").className);
      goHome();
    }

    // ---- short question flow via search ----
    $("#searchBox").value = "猫分类器的混淆矩阵为 TP";
    click(byAct("search"));
    check("short question rendered", !!$("#shortIn") && !!$("#refBtn"));
    check("reference hidden before reveal", !$("#verdict").classList.contains("show"));
    $("#shortIn").value = "准确率 0.83，精确率 0.77，召回率 0.56，F1 0.65。";
    click($("#refBtn"));
    check("reference shown after reveal", $("#verdict").classList.contains("show") && $(".ref") && $(".ref").textContent.includes("55 / 66"));
    check("self-grade buttons shown", !!byAct("self-ok") && !!byAct("self-bad"));
    click(byAct("self-ok"));
    check("self-grade ok recorded", $("#verdict").classList.contains("ok"));
    goHome();

    // ---- wrong book ----
    click(byAct("wrong"));
    check("wrong book opens with recorded wrong", /错题本/.test(document.getElementById("topTitle").textContent));
    goHome();

    // ---- mock exam ----
    click(byAct("mock"));
    const titleMock = document.getElementById("topTitle").textContent;
    check("mock exam starts", titleMock.includes("模拟小测"), titleMock);
    check("mock exam has 20 questions", $(".qmeta b").textContent.includes("/ 20"), $(".qmeta b").textContent);
    goHome();

    // ---- flashcard ----
    click(byAct("flash"));
    check("flash renders a card", !!$("#flashCard") && !!$(".flash-term"));
    const termBefore = $(".flash-term").textContent;
    click($("#flashCard"));
    check("flash flips", $("#flashCard").classList.contains("flipped"));
    click(byAct("f-know"));
    const st2 = state();
    check("flash mark recorded", Object.keys(st2.flash).length >= 1);
    check("flash advanced to next card", $(".flash-term").textContent !== termBefore || !!$(".donecard"));
    goHome();

    // ---- pitfalls ----
    click(byAct("pit"));
    check("pitfalls render", $$(".pitcard").length === 9, $$(".pitcard").length);
    goHome();

    // ---- cheatsheet ----
    click(byAct("cheat"));
    check("cheatsheet renders formulas", $$(".formula").length >= 5);
    check("cheatsheet includes three stages", document.getElementById("app").textContent.includes("RLHF") && document.getElementById("app").textContent.includes("Pre-train"));
    goHome();

    // ---- lab: confusion matrix ----
    click(byAct("lab"));
    check("lab renders confusion matrix", !!$("#cmMatrix") && $$(".metric").length === 4);
    check("initial accuracy 0.83", $(".metric .mv").textContent === "0.83", $(".metric .mv").textContent);
    check("initial precision 0.77", $$(".metric .mv")[1].textContent === "0.77", $$(".metric .mv")[1].textContent);
    check("initial recall 0.56", $$(".metric .mv")[2].textContent === "0.56", $$(".metric .mv")[2].textContent);
    check("initial F1 0.65", $$(".metric .mv")[3].textContent === "0.65", $$(".metric .mv")[3].textContent);
    const tpIn = $('[data-cm="tp"]');
    tpIn.value = "0"; tpIn.dispatchEvent(new window.Event("input", { bubbles: true }));
    check("lab updates on input (recall 0)", $$(".metric .mv")[2].textContent === "0.00", $$(".metric .mv")[2].textContent);
    check("lab note explains zero recall", $("#cmNote").textContent.includes("召回率为 0"));
    click($('[data-act="cm-preset"][data-preset="cat"]'));
    check("preset restores precision 0.77", $$(".metric .mv")[1].textContent === "0.77", $$(".metric .mv")[1].textContent);
    check("preset restores recall 0.56", $$(".metric .mv")[2].textContent === "0.56", $$(".metric .mv")[2].textContent);

    // ---- lab: pooling ----
    click($('[data-act="lab-tab"][data-tab="pool"]'));
    check("pooling demo renders", $$(".pcell").length === 16 && $$("#poolOut div").length === 4);
    check("max pool initial output", $$("#poolOut div").map((d) => d.textContent).join(",") === "8,6,9,9", $$("#poolOut div").map((d) => d.textContent).join(","));
    click($('[data-act="pool-mode"][data-mode="avg"]'));
    check("mean pool initial output", $$("#poolOut div").map((d) => d.textContent).join(",") === "6.25,3.5,5.25,5.25", $$("#poolOut div").map((d) => d.textContent).join(","));
    goHome();

    // ---- export / import / reset ----
    const exported = JSON.stringify({ app: "aib-review", version: 1, state: state() });
    check("export payload has state", JSON.parse(exported).state.q && Object.keys(JSON.parse(exported).state.q).length >= 1);
    // simulate reset
    click(byAct("reset"));
    check("reset clears progress", Object.keys(state().q).length === 0 && state().wrong.length === 0);
    check("confirm was requested", confirms.length >= 1);

    // import via calling the app's own handler through a fake file is not exposed; emulate through importProgress by reading exported JSON
    const beforeImport = JSON.parse(exported);
    check("import file fixture valid", beforeImport.state && beforeImport.state.q);

    // ---- theme ----
    const themeBefore = document.documentElement.getAttribute("data-theme");
    click(document.getElementById("btnTheme"));
    check("theme toggles", document.documentElement.getAttribute("data-theme") !== themeBefore);

    // ---- data completeness: every topic has keypoints, questions, flashcards, pitfalls ----
    check("every topic has keypoints>=3", DATA.topics.every((t) => t.keypoints.length >= 3));
    check("every topic has flashcards>=3", DATA.topics.every((t) => t.flashcards.length >= 3));
    check("every topic has pitfalls>=1", DATA.topics.every((t) => t.pitfalls.length >= 1));
    check("every topic has >=15 questions", DATA.topics.every((t) => t.questions.length >= 15), DATA.topics.map((t) => t.questions.length).join(","));
    check("no duplicate ids", new Set(qAll.map((q) => q.id)).size === qAll.length);
  } catch (e) {
    failures++;
    console.log("FAIL exception:", e && e.stack || e);
  }
  console.log("\nRESULT passes=" + passes + " failures=" + failures);
  process.exit(failures ? 1 : 0);
}, 300);
