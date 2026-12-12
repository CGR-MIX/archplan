<div align="center">

# Archplan

### 三维轴测工程架构蓝图生成与可视化工作台
**3D Axonometric Codebase Blueprint & City Visualizer**

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=flat-square)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-%E2%89%A518.0-339933?style=flat-square&logo=node.js&logoColor=white)](https://nodejs.org/)
[![Renderer](https://img.shields.io/badge/Renderer-Zero--Dep%20HTML5%20Canvas%203D-B84A39?style=flat-square)](#✨-核心特性-key-features)
[![SVG Export](https://img.shields.io/badge/Export-A1%20Vector%20SVG-FF6F00?style=flat-square)](promo/ddzhilian-arch-a1.svg)
[![Procedural Media](https://img.shields.io/badge/Media-100%25%20Code--Driven%201080p-8A2BE2?style=flat-square)](#🔊-纯代码音视频合成管线-zero-model-procedural-video--audio-pipeline)

将任意代码仓库的 **AST 抽象语法树、模块依赖图与 Git 演进历史**，实时转化为可交互的 **三维轴测建筑群（Axonometric City）** 与 **A1 级矢量工程蓝图（A1 Vector Blueprint）**。

[🎬 观看宣传片](#-宣传片-promotional-film--100-code-driven) · [📖 视频使用教程](#-视频使用教程-step-by-step-video-tutorial) · [📐 A1 蓝图预览](#-a1-矢量工程图纸预览-a1-vector-blueprint-svg) · [🚀 快速开始](#-快速开始-cli-commands-scan-serve-export)

</div>

---

## 🎬 宣传片 (Promotional Film — 100% Code-Driven)

> 本宣传片完全由代码程序化生成（Zero-Model / 100% Code-Driven），无任何外部视频素材或 AI 抽卡：通过 headless Chromium 逐帧渲染 1080p 画面，并由 Node.js 合成 44.1kHz 立体声配乐与音效。

<div align="center">

[![Archplan Promotional Video](promo/archplan-promo-preview.gif)](promo/archplan-promo-1080p.mp4)

- [▶️ 播放 / 下载 1080p 有声高清宣传片 (MP4, 1920×1080 @ 30fps)](promo/archplan-promo-1080p.mp4)
- [🎭 打开交互式 HTML5 展映舱 (含实时 WebAudio 合成器)](promo/archplan-promo-theatre.html)

</div>

### 宣传片关键帧画廊 (Keyframes)

| 02 // AST 扫描与三维拔起 | 03 // 依赖高架桥与模块溯源锁定 |
| :---: | :---: |
| ![02 // AST 扫描与三维拔起](promo/keyframes/promo_scene2.png) | ![03 // 依赖高架桥与模块溯源锁定](promo/keyframes/promo_scene3.png) |
| **05 // X-Ray 线框透视与水彩分屏对比** | **06 // A1 工程蓝图签章与双仓库基准** |
| ![05 // X-Ray 线框透视与水彩分屏对比](promo/keyframes/promo_scene5.png) | ![06 // A1 工程蓝图签章与双仓库基准](promo/keyframes/promo_scene6.png) |

---

## 📖 视频使用教程 (Step-by-Step Video Tutorial)

> 3 分钟掌握从 `archplan scan` 扫描仓库、三维视口交互、依赖链路溯源，到一键导出 A1 矢量蓝图与独立 HTML 网页的完整工作流。

<div align="center">

[![Archplan Tutorial Video](promo/archplan-tutorial-preview.gif)](promo/archplan-tutorial-1080p.mp4)

- [▶️ 播放 / 下载 1080p 有声高清教程视频 (MP4, 1920×1080 @ 30fps)](promo/archplan-tutorial-1080p.mp4)
- [🎓 打开交互式 HTML5 教程展映舱 (支持 6 步章节跳转)](promo/archplan-tutorial-theatre.html)

</div>

### 教程六步拆解 (6-Step Walkthrough)

| STEP 01 · CLI 扫描仓库生成拓扑 | STEP 02 · 启动服务与三维视口操控 |
| :---: | :---: |
| ![STEP 01 · CLI 扫描仓库生成拓扑](promo/keyframes/tutorial_step1.png) | ![STEP 02 · 启动服务与三维视口操控](promo/keyframes/tutorial_step2.png) |
| **STEP 03 · 读懂三维工程蓝图** | **STEP 04 · 模块搜索、点击锁定与上下游溯源** |
| ![STEP 03 · 读懂三维工程蓝图](promo/keyframes/tutorial_step3.png) | ![STEP 04 · 模块搜索、点击锁定与上下游溯源](promo/keyframes/tutorial_step4.png) |
| **STEP 05 · Git 历史时间轴与 X-Ray 线框透视** | **STEP 06 · 一键导出 A1 矢量蓝图与独立网页** |
| ![STEP 05 · Git 历史时间轴与 X-Ray 线框透视](promo/keyframes/tutorial_step5.png) | ![STEP 06 · 一键导出 A1 矢量蓝图与独立网页](promo/keyframes/tutorial_step6.png) |

---

## 📐 A1 矢量工程图纸预览 (A1 Vector Blueprint SVG)

Archplan 可将任意代码仓库直接导出为符合建筑制图规范的 **A1 幅面矢量工程图纸（SVG）**，包含轴测建筑群投影、图例分区、指北针、比例尺与工程签章栏（Title Block），支持无限缩放与专业排版印刷。

![A1 Blueprint SVG](promo/ddzhilian-arch-a1.svg)

---

## ✨ 核心特性 (Key Features)

- **AST 驱动的三维城市隐喻 (AST-Driven 3D City Metaphor)**
  - 自动解析 JavaScript / TypeScript / ESM / CommonJS 等模块依赖图，将目录映射为城市街区（Districts），将文件映射为建筑体量（Buildings）。
  - 建筑高度、占地面积与立面纹理直观反映代码行数（LOC）、导出复杂度与模块耦合度。
- **依赖高架桥与上下游溯源 (Dependency Viaducts & Lineage Tracing)**
  - 以三维高架连廊（Viaducts）可视化跨模块调用关系，支持点击锁定任意模块，高亮其上游调用方（Upstream）与下游依赖（Downstream），快速定位循环依赖与架构瓶颈。
- **双模视觉渲染与 X-Ray 透视 (Dual-Mode Rendering & X-Ray)**
  - 支持 **工程蓝图模式（Blueprint）**、**水彩手绘模式（Watercolor）** 与 **X-Ray 线框透视模式** 一键切换，兼顾工程审阅的严谨性与架构汇报的视觉表现力。
- **Git 历史时间轴演进 (Git History Timeline)**
  - 内置 Git 提交历史回放滑块，动态观察代码城市随时间推移的生长、重构与膨胀过程。
- **A1 矢量图纸与独立网页导出 (A1 SVG & Standalone HTML Export)**
  - 一键导出可印刷的 A1 矢量工程蓝图（`.svg`）或零依赖的独立交互式网页（`.html`），方便嵌入技术文档、RFC 评审或离线归档。

---

## 🚀 快速开始 (CLI Commands: `scan`, `serve`, `export`)

### 环境要求 (Prerequisites)
- **Node.js** `>= 18.0`
- **Git**（用于历史时间轴分析，可选）

### 安装 (Installation)

```bash
git clone https://github.com/CGR-MIX/archplan.git
cd archplan
npm install
```

### 1. `scan` — 扫描代码仓库并生成架构拓扑

```bash
node bin/archplan.mjs scan /path/to/your/repo -o ./arch-topology.json --max-buildings 220
```

- 解析目标仓库的目录结构、AST 模块导入导出关系及 Git 提交元数据，输出标准化的拓扑描述文件。

### 2. `serve` — 启动三维交互式工作台

```bash
node bin/archplan.mjs serve --input ./arch-topology.json --port 4173
```

- 启动本地 HTTP 服务并在浏览器中打开三维轴测工作台，支持实时搜索、模块锁定、X-Ray 透视与时间轴回放。

### 3. `export` — 导出 A1 矢量蓝图或独立 HTML

```bash
# 导出 A1 矢量工程蓝图 (SVG)
node bin/archplan.mjs export -i ./arch-topology.json -f svg -o ./blueprint-a1.svg

# 导出零依赖独立交互式网页 (Standalone HTML)
node bin/archplan.mjs export -i ./arch-topology.json -f html -o ./archplan-report.html
```

---

## ⌨️ 交互快捷键速查 (Viewport & Hotkeys Table)

| 快捷键 / 操作 | 功能描述 (Action) |
| :--- | :--- |
| **左键拖拽 / `Q` `E` 键** | 围绕轴测中心 360° 旋转视角 (Orbit Camera) |
| **`Shift` + 左键拖拽** | 平移画布视口 (Pan Viewport) |
| **滚轮缩放 / `+` `-` 键** | 无级缩放视角远近 (Zoom In / Out) |
| **左键单击建筑 (Click Building)** | 锁定目标模块并高亮上下游依赖高架桥 (Lock & Trace Dependencies) |
| **`Esc`** | 取消模块锁定，恢复全局视角 (Clear Selection) |
| **顶部搜索框 (`SEARCH`)** | 实时按文件名/模块名过滤并高亮定位建筑 (Quick Search) |
| **`W` 键** | 切换 **X-Ray 线框透视 / 水彩渲染** 模式 (Toggle Wireframe / Wash) |
| **`V` 键** | 显示 / 隐藏跨模块抛物线高架桥 (Toggle Dependency Viaducts) |
| **`Space` / `R` 键** | 一键复位至标准工程轴测视角 (Reset Axonometric Camera) |

---

## 🏗️ 目录结构 (Project Structure)

```text
archplan/
├── bin/
│   └── archplan.mjs            # CLI 主入口 (scan / serve / export)
├── src/
│   ├── cli/                    # AST 扫描器、SVG 矢量导出器、独立 HTML 打包器与 HTTP 服务
│   ├── layout.js               # Squarified 矩形树图街区与建筑体块三维布局算法
│   ├── renderer.js             # 零依赖 HTML5 Canvas 3D 轴测投影、画家算法排序与抛物线高架桥渲染器
│   ├── exportA1.js             # 浏览器端 300DPI A1 PNG & 矢量 SVG 工程图纸排版引擎
│   └── app.js                  # 交互式工作台前端控制器、Inspector 面板与 Git 时间轴驱动
├── data/
│   └── t3code-arch.json        # 内置基准架构拓扑数据
├── promo/                      # 100% 代码驱动的宣传片、使用教程与工程蓝图产物
│   ├── keyframes/              # 宣传片与教程高清关键帧截图
│   ├── archplan-promo-1080p.mp4
│   ├── archplan-promo-preview.gif
│   ├── archplan-promo-theatre.html
│   ├── archplan-tutorial-1080p.mp4
│   ├── archplan-tutorial-preview.gif
│   ├── archplan-tutorial-theatre.html
│   ├── ddzhilian-arch-a1.svg   # A1 矢量工程蓝图示例
│   ├── generate_promo_audio.mjs
│   ├── promo_director.js
│   ├── generate_tutorial_audio.mjs
│   └── tutorial_director.js
├── index.html                  # Web Studio 入口
├── standalone.html             # 单文件零依赖可分发预览版
└── package.json
```

---

## 🔊 纯代码音视频合成管线 (Zero-Model Procedural Video & Audio Pipeline)

Archplan 的宣传片与使用教程均采用 **Zero-Model Procedural Pipeline** 打造——不依赖任何外部视频剪辑软件、录音棚或生成式 AI 视频模型，完全通过代码实现 **1080p @ 30fps 视频** 与 **44.1kHz 立体声 WAV 音频** 的端到端合成：

1. **程序化音频合成 (`generate_promo_audio.mjs` & `generate_tutorial_audio.mjs`)**
   - 纯 Node.js 数学波形合成器（Sine / Triangle / Sawtooth / Filtered Noise），生成 44.1kHz 16-bit 立体声 WAV。
   - 包含环境铺底音色（Ambient Pad）、节拍脉冲（Pulse）、UI 交互反馈音（Clicks / Whooshes）以及与分镜严格对齐的转场音效。
2. **自动化导演与帧渲染 (`promo_director.js` & `tutorial_director.js`)**
   - 通过 Headless Chromium 驱动 Archplan 真实前端页面，按时间轴脚本精确控制相机运镜、模块点击锁定、X-Ray 切换与字幕叠加，逐帧捕获 `1920×1080` PNG 序列。
3. **音画合流与多格式分发**
   - 使用 `ffmpeg` 将 PNG 帧序列与程序化生成的立体声 WAV 精准对齐合流，输出 `1080p MP4`、用于 GitHub README 内嵌的轻量化 `GIF` 预览，以及支持实时 WebAudio 合成的交互式 `HTML5 Theatre`。

---

<div align="center">

**Archplan** · 让每一行代码在三维空间中拥有建筑的秩序与美感。

</div>
