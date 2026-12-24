# -*- coding: utf-8 -*-
"""把复习课 PPT 的逐页文字（含备注）导出为 banks 的参考清单。

用法：python tools/extract_source.py "T:/SR/.../261221_深度学习基础_复习课.pptx"
该文件只用于人工核对与「专题 → 课件页码」映射，不会被网站加载。
"""
import io
import json
import os
import sys

from pptx import Presentation

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = sys.argv[1] if len(sys.argv) > 1 else r"T:\SR\AIB310003 深度学习基础\261221_深度学习基础_复习课.pptx"


def main():
    prs = Presentation(SRC)
    out = []
    for i, slide in enumerate(prs.slides, 1):
        texts = []

        def walk(shapes):
            for sh in shapes:
                if sh.shape_type == 6:
                    walk(sh.shapes)
                    continue
                if sh.has_text_frame and sh.text_frame.text.strip():
                    texts.append(sh.text_frame.text.strip())
                if getattr(sh, "has_table", False) and sh.has_table:
                    for r in sh.table.rows:
                        texts.append(" | ".join(c.text.replace("\n", " ") for c in r.cells))

        walk(slide.shapes)
        notes = ""
        if slide.has_notes_slide:
            notes = slide.notes_slide.notes_text_frame.text.strip()
        out.append({"slide": i, "texts": texts, "notes": notes})
    dst = os.path.join(ROOT, "source_slides.json")
    with io.open(dst, "w", encoding="utf-8") as f:
        json.dump({"source": os.path.basename(SRC), "count": len(out), "slides": out}, f, ensure_ascii=False, indent=1)
    print("wrote", dst, len(out), "slides")


if __name__ == "__main__":
    main()
