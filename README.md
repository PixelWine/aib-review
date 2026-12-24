# AIB310003 深度学习基础 · 互动复习

单文件互动复习网页，依据《261221_深度学习基础_复习课.pptx》（124 页）整理，沿用细胞生物学、Python 两门课复习网页的形式：刷题、闪卡、错题本、进度导出导入、可离线使用。

**在线使用：** https://pixelwine.github.io/aib-review/

## 内容

- **9 个专题**，与复习课课件逐段对应：

  | # | 专题 | 课件页 | 题数 |
  |---|---|---|---|
  | 01 | 性能度量（混淆矩阵、P / R、PR 曲线、BEP、F1 / Fβ） | 3–12 | 19 |
  | 02 | 泛化：欠拟合与过拟合（偏差方差、早停、更多数据） | 13–17 | 24 |
  | 03 | 聚类与 K 近邻（K-Means、DBSCAN、AGNES / DIANA、kNN） | 18–27 | 28 |
  | 04 | 神经网络基础（感知机、FNN、MLP、图像输入、参数量） | 28–34 | 24 |
  | 05 | 卷积神经网络 CNN（感受野、参数共享、池化、AlphaGo） | 34–52 | 27 |
  | 06 | 自然语言处理与词向量（分词、Word Embedding、RNN、Self-attention） | 53–75 | 27 |
  | 07 | 大模型训练三阶段（Pre-train、Instruction Fine-tuning、RLHF） | 76–101 | 29 |
  | 08 | AI Agent 与 RAG | 102–107 | 23 |
  | 09 | 大模型安全与伦理（Deepfake、投毒、对抗样本、隐私、公平、越狱） | 108–124 | 35 |

- **236 道题**：单选 130、判断 43、填空 46、简答（自评）17，全部带解析或参考答案与给分要点。
- **38 张术语闪卡**：正面术语、背面释义，可标记「记住了 / 还没记住」，支持只复习没记住的。
- **9 个专题的易错提醒**。
- **公式速查**：准确率 / 精确率 / 召回率 / F1 / Fβ 公式，三阶段、欠拟合 vs 过拟合、聚类方法、分词粒度与 CNN 的对比表，以及全部核心要点。
- **指标实验室**：混淆矩阵计算器（改 TP / FP / FN / TN 实时算出四个指标并给出解读）、最大 / 平均池化演示（4×4 → 2×2，可改数字）。

## 功能

- 按专题练习、随机刷题、今日冲刺 20 题（优先错题和未做题）、模拟小测 20 题（10 单选 + 5 判断 + 3 填空 + 2 简答）
- 即时判分与解析；填空答案做了大小写、空白、全半角与等价数值归一化
- 简答题先自己写、再看参考答案与给分要点，自评「答出来了 / 还需要再练」
- 错题本：答错自动收录、答对自动移出
- 进度保存在本机 `localStorage`（键 `aib-review.v1`），支持导出 / 导入 JSON 合并
- 深浅色主题，手机 / 平板 / 电脑响应式
- 可安装 PWA + Service Worker 离线缓存（首次打开后断网仍可刷题）
- 键盘快捷键：单选题按 `1–4`、判断题按 `1 / 2`；空格翻转闪卡

## 本地预览

```powershell
# 任选其一
python -m http.server 8777 --bind 127.0.0.1 --directory .
npx serve .
```

打开 `http://127.0.0.1:8777/`。

## 目录结构

```
index.html                 构建产物：单文件页面（= app/template.html + 注入 banks/*.json）
app/template.html          页面模板：样式 + 交互逻辑 + 内容视图
banks/01-metrics.json …    9 个专题的数据：keypoints / questions / flashcards / pitfalls
tools/build.py             校验题库并构建 index.html
tools/smoke-test.js        jsdom 冒烟测试（68 项）
tools/e2e-cdp.mjs          真实 Chrome 的桌面 + 手机端到端测试（CDP，无额外依赖）
tools/probe-offline.mjs    线上 Service Worker / 断网刷新验证
tools/extract_source.py    从复习课 PPT 抽取逐页文字（人工核对用）
tools/make_icons.py        用 Pillow 生成 PWA 图标
sw.js                      离线缓存（网络优先，断网回退缓存）
manifest.webmanifest       PWA 清单
icons/                     PWA / apple-touch 图标
source_slides.json         课件 124 页文字 + 备注的抽取结果（核对来源用，不被页面加载）
```

## 修改与重新发布

题库在 `banks/*.json` 中，每道题字段：

- `type`: `single`（4 个选项 + `answer` 为 0–3 的索引）/ `judge`（`answer` 为 true/false）/ `fill`（`answer` 字符串 + `alts` 可接受别名）/ `short`（`reference` 参考答案 + `points` 给分要点）
- 公共字段：`stem`、`difficulty`（1 基础 / 2 理解 / 3 综合）、`tags`、`explain`（客观题）

改完后：

```powershell
python tools/build.py          # 校验 + 生成 index.html；数据不合法会直接报错退出
node tools/smoke-test.js       # 需要 jsdom（见下）
git add -A && git commit -m "update study content" && git push
```

推送到 `main` 后 GitHub Pages 会自动重新发布（1–2 分钟）。改了页面需要立刻刷新缓存时，把 `sw.js` 里的 `CACHE` 从 `aib-review-v1` 递增为 `aib-review-v2`。

测试说明：`tools/smoke-test.js` 默认从 `AIB_JSDOM` 环境变量读取 jsdom 模块路径，例如：

```powershell
$env:AIB_JSDOM = "<path-to-node_modules>\jsdom"
node tools/smoke-test.js
```

`tools/e2e-cdp.mjs` 需要一个开启远程调试的 Chrome：`chrome --headless=new --remote-debugging-port=9333 ...`，然后 `node tools/e2e-cdp.mjs http://127.0.0.1:8777/ 9333`。截图输出到 `AIB_SHOTS` 或系统临时目录。

## 发布方式

公开仓库 `PixelWine/aib-review`，通过 **GitHub Pages** 从 `main` 分支根目录直接发布，不需要构建 Action 或服务器。

## 数据来源与说明

- 课件来源：`T:\SR\AIB310003 深度学习基础\261221_深度学习基础_复习课.pptx`（任课教师：洪赓，124 页）。各专题标注了对应的课件页码，`source_slides.json` 保留了逐页文字与备注。
- 题目、解析、闪卡为按课件内容原创整理，供个人复习使用；版权归课程原作者所有。若与老师课件或考试口径不一致，以课件为准。
- 页面无任何外部脚本、字体或统计，断网可用。
