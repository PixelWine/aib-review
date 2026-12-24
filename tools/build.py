# -*- coding: utf-8 -*-
"""Build the AIB310003 深度学习基础 single-file review page.

Reads banks/*.json, validates the data, injects it into app/template.html,
and writes index.html (deployed root of GitHub Pages).
"""
import glob
import io
import json
import os
import re
import sys
from datetime import datetime, timezone, timedelta

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BANKS = os.path.join(ROOT, "banks")
TEMPLATE = os.path.join(ROOT, "app", "template.html")
DIST = os.path.join(ROOT, "index.html")

errors = []
warnings = []

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

TYPES = ("single", "judge", "fill", "short")


def check_topic(t, path):
    tag = os.path.basename(path)
    tid = t.get("id")
    if not isinstance(tid, int) or tid < 1:
        errors.append(f"{tag}: bad id {tid!r}")
    for k in ("title", "subtitle", "slides"):
        if not isinstance(t.get(k), str) or not t[k].strip():
            errors.append(f"{tag}: missing {k}")
    kps = t.get("keypoints")
    if not isinstance(kps, list) or len(kps) < 2:
        errors.append(f"{tag}: need at least 2 keypoints")
    else:
        for i, k in enumerate(kps):
            if not isinstance(k, dict) or not k.get("h") or not k.get("d"):
                errors.append(f"{tag}: keypoint {i} needs h and d")
            elif set(k) - {"h", "d"}:
                warnings.append(f"{tag}: keypoint {i} has unexpected keys {set(k) - {'h', 'd'}}")

    qs = t.get("questions")
    if not isinstance(qs, list) or len(qs) < 8:
        errors.append(f"{tag}: need at least 8 questions")
        qs = qs or []
    seen_stems = {}
    for i, q in enumerate(qs):
        qtag = f"{tag} #{i + 1}"
        if not isinstance(q, dict):
            errors.append(f"{qtag}: not an object")
            continue
        typ = q.get("type")
        if typ not in TYPES:
            errors.append(f"{qtag}: bad type {typ!r}")
            continue
        stem = q.get("stem")
        if not isinstance(stem, str) or not stem.strip():
            errors.append(f"{qtag}: missing stem")
            continue
        key = re.sub(r"\s+", "", stem)
        if key in seen_stems:
            errors.append(f"{qtag}: duplicate stem with #{seen_stems[key]}")
        seen_stems[key] = i + 1
        if typ != "short" and (not isinstance(q.get("explain"), str) or not q["explain"].strip()):
            errors.append(f"{qtag}: missing explain")
        if q.get("difficulty") not in (1, 2, 3):
            errors.append(f"{qtag}: difficulty must be 1/2/3")
        tags = q.get("tags")
        if not isinstance(tags, list) or not tags or not all(isinstance(x, str) and x.strip() for x in tags):
            errors.append(f"{qtag}: tags must be non-empty list[str]")
        if typ == "single":
            opts = q.get("options")
            if not isinstance(opts, list) or len(opts) != 4 or not all(isinstance(o, str) and o.strip() for o in opts):
                errors.append(f"{qtag}: single needs 4 non-empty options")
            ans = q.get("answer")
            if not isinstance(ans, int) or isinstance(ans, bool) or not (0 <= ans <= 3):
                errors.append(f"{qtag}: single answer must be int 0..3, got {ans!r}")
            if isinstance(opts, list) and len(set(opts)) != len(opts):
                errors.append(f"{qtag}: duplicate options")
        elif typ == "judge":
            if not isinstance(q.get("answer"), bool):
                errors.append(f"{qtag}: judge answer must be bool")
        elif typ == "fill":
            ans = q.get("answer")
            if not isinstance(ans, str) or not ans.strip():
                errors.append(f"{qtag}: fill answer must be non-empty string")
            alts = q.get("alts", [])
            if not isinstance(alts, list) or not all(isinstance(a, str) and a.strip() for a in alts):
                errors.append(f"{qtag}: alts must be list[str]")
        elif typ == "short":
            if not isinstance(q.get("reference"), str) or len(q["reference"]) < 20:
                errors.append(f"{qtag}: short needs reference")
            pts = q.get("points")
            if not isinstance(pts, list) or len(pts) < 2 or not all(isinstance(p, str) and p.strip() for p in pts):
                errors.append(f"{qtag}: short needs at least 2 points")
    fcs = t.get("flashcards")
    if not isinstance(fcs, list) or len(fcs) < 2:
        errors.append(f"{tag}: need at least 2 flashcards")
    else:
        for i, c in enumerate(fcs):
            if not isinstance(c, dict) or not c.get("term") or not c.get("def"):
                errors.append(f"{tag}: flashcard {i} needs term and def")
    pits = t.get("pitfalls")
    if not isinstance(pits, list) or not pits:
        errors.append(f"{tag}: pitfalls required")
    if not t.get("icon"):
        warnings.append(f"{tag}: no icon")


def main():
    topics = []
    for path in sorted(glob.glob(os.path.join(BANKS, "*.json"))):
        with io.open(path, encoding="utf-8") as f:
            try:
                t = json.load(f)
            except Exception as e:
                errors.append(f"{os.path.basename(path)}: JSON parse error: {e}")
                continue
        check_topic(t, path)
        topics.append(t)

    ids = [t.get("id") for t in topics]
    if sorted(ids) != list(range(1, len(topics) + 1)):
        errors.append(f"topic ids must be 1..N contiguous, got {ids}")

    counts = {"single": 0, "judge": 0, "fill": 0, "short": 0, "flashcards": 0}
    for t in topics:
        for q in t.get("questions", []):
            if q.get("type") in counts:
                counts[q["type"]] += 1
        counts["flashcards"] += len(t.get("flashcards", []))

    if errors:
        print("VALIDATION FAILED:")
        for e in errors:
            print("  ERROR", e)
        for w in warnings:
            print("  warn ", w)
        sys.exit(1)

    tz = timezone(timedelta(hours=8))
    data = {
        "meta": {
            "course": "AIB310003 深度学习基础",
            "title": "深度学习基础 · 互动复习",
            "source": "261221_深度学习基础_复习课.pptx（124 页）",
            "built": datetime.now(tz).strftime("%Y-%m-%d %H:%M"),
            "counts": counts,
        },
        "topics": topics,
    }

    with io.open(TEMPLATE, encoding="utf-8") as f:
        tpl = f.read()
    if "/*__DATA__*/" not in tpl:
        print("template is missing /*__DATA__*/ placeholder")
        sys.exit(1)
    payload = json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
    html = tpl.replace("/*__DATA__*/", "window.__AIB_DATA__ = " + payload + ";")
    with io.open(DIST, "w", encoding="utf-8", newline="\n") as f:
        f.write(html)

    total_q = sum(counts[k] for k in ("single", "judge", "fill", "short"))
    print(f"OK  topics={len(topics)}  questions={total_q} "
          f"(single {counts['single']} / judge {counts['judge']} / fill {counts['fill']} / short {counts['short']})  "
          f"flashcards={counts['flashcards']}")
    print(f"wrote {DIST}  ({len(html.encode('utf-8')) / 1024:.1f} KB)")
    for w in warnings:
        print("  warn ", w)


if __name__ == "__main__":
    main()
