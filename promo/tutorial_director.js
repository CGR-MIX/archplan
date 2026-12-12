(function () {
  'use strict';

  const DURATION = 24.0;
  const FPS = 30;
  const TOTAL_FRAMES = 720;

  window.DURATION = DURATION;
  window.FPS = FPS;
  window.TOTAL_FRAMES = TOTAL_FRAMES;

  const WIDTH = 1920;
  const HEIGHT = 1080;

  const STEPS = [
    { start: 0.0, end: 4.0, id: '01', title: 'STEP 01 // CLI 扫描仓库生成拓扑 (archplan scan)' },
    { start: 4.0, end: 8.0, id: '02', title: 'STEP 02 // 启动服务与三维视口操控 (Viewport Controls)' },
    { start: 8.0, end: 12.0, id: '03', title: 'STEP 03 // 读懂三维工程蓝图 (Reading the 3D Blueprint)' },
    { start: 12.0, end: 16.0, id: '04', title: 'STEP 04 // 模块搜索、点击锁定与上下游溯源 (Search & Inspector)' },
    { start: 16.0, end: 20.0, id: '05', title: 'STEP 05 // Git 历史时间轴与 X-Ray 线框透视 (Timeline & X-Ray)' },
    { start: 20.0, end: 24.0, id: '06', title: 'STEP 06 // 一键导出 A1 矢量蓝图与独立网页 (Export A1 & HTML)' }
  ];

  let canvas = null;
  let ctx = null;
  let renderer = null;
  let layout = null;
  let initialized = false;

  // Interactive playback state
  let isPlaying = false;
  let currentTime = 0;
  let lastRafTime = null;
  let rafId = null;

  // WebAudio synth state
  let audioCtx = null;
  let audioEnabled = false;
  let lastStepIndex = -1;
  let lastClickTriggered = false;

  function clamp(v, min, max) {
    return v < min ? min : v > max ? max : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * clamp(t, 0, 1);
  }

  function easeOutCubic(t) {
    const x = clamp(t, 0, 1);
    return 1 - Math.pow(1 - x, 3);
  }

  function easeInOutCubic(t) {
    const x = clamp(t, 0, 1);
    return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  }

  function ensureInitialized() {
    if (initialized) return true;
    canvas = document.getElementById('promo-canvas');
    if (!canvas) return false;

    ctx = canvas.getContext('2d');
    const data = window.DDZ_DATA || window.T3_DATA;
    if (!data || typeof window.computeCityLayout !== 'function' || typeof window.BlueprintRenderer !== 'function') {
      return false;
    }

    layout = window.computeCityLayout(data);
    renderer = new window.BlueprintRenderer(canvas, layout);

    // Force exact 1920x1080 deterministic buffer
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    renderer.width = WIDTH;
    renderer.height = HEIGHT;
    renderer.dpr = 1;

    initialized = true;
    return true;
  }

  function findTargetBuilding() {
    if (!layout || !layout.buildings || layout.buildings.length === 0) return null;
    const buildings = layout.buildings;
    let target = buildings.find(b => ((b.id || b.path || '').toLowerCase().includes('p2pprivacysession')));
    if (!target) target = buildings.find(b => ((b.id || b.path || '').toLowerCase().includes('messageitem')));
    if (!target) {
      target = buildings.slice().sort((a, b) => (b.sloc || b.h || 0) - (a.sloc || a.h || 0))[0];
    }
    return target;
  }

  function drawRoundedRect(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  function drawKeycap(ctx, text, x, y, active) {
    ctx.save();
    ctx.font = 'bold 15px "JetBrains Mono", "SF Mono", Menlo, monospace';
    const padX = 12;
    const w = ctx.measureText(text).width + padX * 2;
    const h = 30;

    drawRoundedRect(ctx, x, y, w, h, 5);
    ctx.fillStyle = active ? '#D4483B' : '#24292F';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = active ? '#FF8B7E' : '#57606A';
    ctx.stroke();

    // Bottom 3D keycap bevel
    ctx.fillStyle = active ? '#9E2A20' : '#111417';
    ctx.fillRect(x + 2, y + h - 3, w - 4, 3);

    ctx.fillStyle = '#F5F2EB';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.fillText(text, x + w / 2, y + h / 2 - 1);
    ctx.restore();
    return w;
  }

  function drawCursor(ctx, x, y, clicking) {
    ctx.save();
    ctx.translate(x, y);

    if (clicking) {
      ctx.beginPath();
      ctx.arc(0, 0, 20, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(212, 72, 59, 0.85)';
      ctx.lineWidth = 3;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(0, 0, 10, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(212, 72, 59, 0.25)';
      ctx.fill();
    }

    const scale = clicking ? 0.88 : 1.0;
    ctx.scale(scale, scale);

    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, 24);
    ctx.lineTo(6, 18);
    ctx.lineTo(12, 29);
    ctx.lineTo(16, 27);
    ctx.lineTo(10, 16);
    ctx.lineTo(18, 16);
    ctx.closePath();

    ctx.shadowColor = 'rgba(0, 0, 0, 0.35)';
    ctx.shadowBlur = 6;
    ctx.shadowOffsetX = 2;
    ctx.shadowOffsetY = 3;
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();

    ctx.shadowColor = 'transparent';
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#1B2026';
    ctx.stroke();
    ctx.restore();
  }

  function drawArchivalChrome(ctx, t, step) {
    ctx.save();

    // Outer A1 Blueprint Border
    ctx.strokeStyle = '#2B3A4A';
    ctx.lineWidth = 2;
    ctx.strokeRect(24, 24, WIDTH - 48, HEIGHT - 48);
    ctx.lineWidth = 0.75;
    ctx.strokeRect(30, 30, WIDTH - 60, HEIGHT - 60);

    // Left Scale Ruler
    ctx.fillStyle = '#2B3A4A';
    ctx.font = '11px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    for (let y = 100; y <= HEIGHT - 120; y += 40) {
      const isMajor = (y - 100) % 160 === 0;
      ctx.beginPath();
      ctx.moveTo(30, y);
      ctx.lineTo(isMajor ? 46 : 38, y);
      ctx.strokeStyle = 'rgba(43, 58, 74, 0.65)';
      ctx.lineWidth = isMajor ? 1.5 : 1;
      ctx.stroke();
      if (isMajor) {
        ctx.fillText(`${(y - 100) / 10}m`, 50, y);
      }
    }

    // Top Title Bar & Step Pill
    drawRoundedRect(ctx, 48, 42, 760, 44, 6);
    ctx.fillStyle = 'rgba(245, 242, 235, 0.92)';
    ctx.fill();
    ctx.strokeStyle = '#2B3A4A';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Red Step Badge
    drawRoundedRect(ctx, 56, 49, 100, 30, 4);
    ctx.fillStyle = '#D4483B';
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 14px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`STEP ${step.id}/06`, 106, 64);

    // Step Title
    ctx.fillStyle = '#1B2026';
    ctx.font = 'bold 18px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(step.title.replace(/^STEP \d+ \/\/ /, ''), 170, 64);

    // Top-right ARCHPLAN badge
    drawRoundedRect(ctx, WIDTH - 320, 42, 272, 44, 6);
    ctx.fillStyle = 'rgba(27, 32, 38, 0.9)';
    ctx.fill();
    ctx.fillStyle = '#F5F2EB';
    ctx.font = 'bold 14px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('ARCHPLAN // A1 TUTORIAL', WIDTH - 184, 64);

    // Bottom Engineering Title Block
    const tbW = 640;
    const tbH = 56;
    const tbX = WIDTH - 30 - tbW;
    const tbY = HEIGHT - 30 - tbH;

    ctx.fillStyle = 'rgba(245, 242, 235, 0.94)';
    ctx.fillRect(tbX, tbY, tbW, tbH);
    ctx.strokeStyle = '#2B3A4A';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(tbX, tbY, tbW, tbH);

    // Dividers
    ctx.beginPath();
    ctx.moveTo(tbX + 260, tbY);
    ctx.lineTo(tbX + 260, tbY + tbH);
    ctx.moveTo(tbX + 430, tbY);
    ctx.lineTo(tbX + 430, tbY + tbH);
    ctx.stroke();

    ctx.fillStyle = '#2B3A4A';
    ctx.font = 'bold 13px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText('PROJECT: cgr-mix/ddzhilian', tbX + 14, tbY + 20);
    ctx.font = '12px "JetBrains Mono", monospace';
    ctx.fillStyle = '#57606A';
    ctx.fillText('SCALE: 1:100 AXONOMETRIC', tbX + 14, tbY + 40);

    ctx.fillStyle = '#2B3A4A';
    ctx.font = 'bold 13px "JetBrains Mono", monospace';
    ctx.fillText('SHEET: A1-TUTORIAL', tbX + 274, tbY + 20);
    ctx.font = '12px "JetBrains Mono", monospace';
    ctx.fillStyle = '#57606A';
    ctx.fillText('REV: v1.0 // 30FPS', tbX + 274, tbY + 40);

    const frame = Math.min(TOTAL_FRAMES, Math.floor(t * FPS));
    const sec = Math.floor(t);
    const ff = Math.floor((t - sec) * FPS);
    const tc = `TC 00:00:${String(sec).padStart(2, '0')}:${String(ff).padStart(2, '0')} // ${String(frame).padStart(3, '0')}/${TOTAL_FRAMES}`;
    ctx.fillStyle = '#D4483B';
    ctx.font = 'bold 13px "JetBrains Mono", monospace';
    ctx.fillText(tc, tbX + 444, tbY + 30);

    ctx.restore();
  }

  function renderStep1(ctx, t) {
    const localT = t - 0.0;
    const cardX = 64;
    const cardY = 120;
    const cardW = 680;
    const cardH = 380;

    ctx.save();
    drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 10);
    ctx.fillStyle = 'rgba(22, 27, 34, 0.92)';
    ctx.fill();
    ctx.strokeStyle = '#30363D';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Terminal header dots
    ['#FF5F56', '#FFBD2E', '#27C93F'].forEach((c, i) => {
      ctx.beginPath();
      ctx.arc(cardX + 24 + i * 20, cardY + 22, 6, 0, Math.PI * 2);
      ctx.fillStyle = c;
      ctx.fill();
    });

    ctx.fillStyle = '#8B949E';
    ctx.font = '13px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText('zsh — archplan-cli', cardX + 95, cardY + 26);

    const cmd1 = '$ node bin/archplan.js scan ./repo -o arch.json';
    const cmd2 = '$ archplan scan cgr-mix/ddzhilian --max-buildings 200';

    const chars1 = Math.floor(clamp(localT / 1.1, 0, 1) * cmd1.length);
    const chars2 = localT > 1.3 ? Math.floor(clamp((localT - 1.3) / 1.3, 0, 1) * cmd2.length) : 0;

    ctx.font = '16px "JetBrains Mono", monospace';
    ctx.fillStyle = '#58A6FF';
    ctx.fillText(cmd1.slice(0, chars1), cardX + 26, cardY + 74);

    if (chars2 > 0) {
      ctx.fillStyle = '#7EE787';
      ctx.fillText(cmd2.slice(0, chars2), cardX + 26, cardY + 110);
    }

    // Blinking cursor
    if (Math.floor(localT * 3) % 2 === 0) {
      const activeText = chars2 > 0 ? cmd2.slice(0, chars2) : cmd1.slice(0, chars1);
      const cursorY = chars2 > 0 ? cardY + 96 : cardY + 60;
      const cursorX = cardX + 26 + ctx.measureText(activeText).width + 4;
      ctx.fillStyle = '#F5F2EB';
      ctx.fillRect(cursorX, cursorY, 9, 18);
    }

    // Divider
    ctx.strokeStyle = '#30363D';
    ctx.beginPath();
    ctx.moveTo(cardX + 24, cardY + 145);
    ctx.lineTo(cardX + cardW - 24, cardY + 145);
    ctx.stroke();

    // Chinese bullet points
    const bullets = [
      '• 自动解析 TS/JS/Go/Py 语法树与 import 依赖图',
      '• 结合 Git 提交历史计算模块演进时间轴',
      '• 支持本地目录或 GitHub 私有仓库只读扫描'
    ];
    ctx.font = '18px "PingFang SC", "Microsoft YaHei", sans-serif';
    bullets.forEach((b, idx) => {
      const alpha = clamp((localT - (0.6 + idx * 0.5)) / 0.4, 0, 1);
      ctx.fillStyle = `rgba(245, 242, 235, ${alpha})`;
      ctx.fillText(b, cardX + 28, cardY + 195 + idx * 48);
    });

    ctx.restore();
  }

  function renderStep2(ctx, t) {
    const localT = t - 4.0;
    const cardX = 64;
    const cardY = 120;
    const cardW = 540;
    const cardH = 260;

    ctx.save();
    drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 10);
    ctx.fillStyle = 'rgba(245, 242, 235, 0.94)';
    ctx.fill();
    ctx.strokeStyle = '#2B3A4A';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#1B2026';
    ctx.font = 'bold 19px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('三维视口交互指南 (Viewport Controls)', cardX + 24, cardY + 38);

    const lines = [
      '[鼠标左键拖拽] / [Q][E] : 360° 旋转轴测视角',
      '[鼠标滚轮] / [+][-] : 无级缩放城市与街区细节',
      '[按住 Shift + 拖拽] : 平移画布视口',
      '[Space 空格] / [R] : 一键复位标准工程视角'
    ];
    ctx.font = '16px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillStyle = '#2B3A4A';
    lines.forEach((line, i) => {
      ctx.fillText(line, cardX + 24, cardY + 86 + i * 42);
    });

    // Keycap pills at bottom-left
    const ky = HEIGHT - 96;
    let kx = 64;
    kx += drawKeycap(ctx, 'Q', kx, ky, localT > 0.5 && localT < 2.0) + 10;
    kx += drawKeycap(ctx, 'E', kx, ky, localT >= 2.0 && localT < 3.2) + 18;
    kx += drawKeycap(ctx, 'Shift + Drag', kx, ky, false) + 18;
    kx += drawKeycap(ctx, 'Space / R', kx, ky, localT >= 3.2) + 10;

    // Animated virtual mouse cursor dragging across viewport
    const dragP = easeInOutCubic(clamp(localT / 3.0, 0, 1));
    const cx = lerp(880, 1280, dragP);
    const cy = lerp(520, 440, Math.sin(dragP * Math.PI));
    drawCursor(ctx, cx, cy, localT > 0.3 && localT < 3.0);

    ctx.restore();
  }

  function renderStep3(ctx, t) {
    const localT = t - 8.0;
    if (!layout || !layout.buildings || layout.buildings.length === 0) return;

    const b1 = layout.buildings[Math.floor(layout.buildings.length * 0.15)] || layout.buildings[0];
    const b2 = layout.buildings.slice().sort((a, b) => (b.h || b.sloc || 0) - (a.h || a.sloc || 0))[0] || layout.buildings[0];
    const b3 = layout.buildings[Math.floor(layout.buildings.length * 0.65)] || layout.buildings[0];

    const p1 = renderer.project(b1.x || 0, 2, b1.z || 0);
    const p2 = renderer.project(b2.x || 0, b2.h || b2.height || 60, b2.z || 0);
    const p3 = renderer.project(b3.x || 0, (b3.h || b3.height || 40) * 0.9, b3.z || 0);

    const callouts = [
      {
        num: '1',
        pt: { x: p1.sx, y: p1.sy },
        box: { x: 80, y: 140, w: 540, h: 92 },
        title: '街区基座 (District Plinths)',
        desc: '按顶层目录 (components / lib / store / server) 自动 Squarified 矩形树图分区',
        delay: 0.2
      },
      {
        num: '2',
        pt: { x: p2.sx, y: p2.sy },
        box: { x: 1280, y: 140, w: 560, h: 92 },
        title: '建筑高度与体块 (Building Typology)',
        desc: '高度映射代码行数 (SLOC)，颜色区分架构层 (UI青 / SYS蓝 / DAT金 / CFG橙 / INF红)',
        delay: 0.8
      },
      {
        num: '3',
        pt: { x: p3.sx, y: p3.sy },
        box: { x: 1280, y: 780, w: 560, h: 92 },
        title: '抛物线高架桥 (Dependency Viaducts)',
        desc: '跨模块 import 引用链路，脉冲粒子代表调用与数据流向',
        delay: 1.4
      }
    ];

    ctx.save();
    callouts.forEach(c => {
      const alpha = easeOutCubic(clamp((localT - c.delay) / 0.5, 0, 1));
      if (alpha <= 0.01) return;
      ctx.globalAlpha = alpha;

      const anchorX = c.box.x < WIDTH / 2 ? c.box.x + c.box.w : c.box.x;
      const anchorY = c.box.y + c.box.h / 2;

      // Leader line
      ctx.beginPath();
      ctx.moveTo(c.pt.x, c.pt.y);
      ctx.lineTo(anchorX, anchorY);
      ctx.strokeStyle = '#D4483B';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      // Target dot
      ctx.beginPath();
      ctx.arc(c.pt.x, c.pt.y, 6, 0, Math.PI * 2);
      ctx.fillStyle = '#D4483B';
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Callout Card
      drawRoundedRect(ctx, c.box.x, c.box.y, c.box.w, c.box.h, 8);
      ctx.fillStyle = 'rgba(245, 242, 235, 0.95)';
      ctx.fill();
      ctx.strokeStyle = '#2B3A4A';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Number badge
      ctx.beginPath();
      ctx.arc(c.box.x + 28, c.box.y + 30, 15, 0, Math.PI * 2);
      ctx.fillStyle = '#D4483B';
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 15px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(c.num, c.box.x + 28, c.box.y + 30);

      ctx.textAlign = 'left';
      ctx.fillStyle = '#1B2026';
      ctx.font = 'bold 17px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillText(c.title, c.box.x + 54, c.box.y + 30);

      ctx.fillStyle = '#3D4852';
      ctx.font = '14px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillText(c.desc, c.box.x + 20, c.box.y + 66);
    });
    ctx.restore();
  }

  function renderStep4(ctx, t, targetBuilding) {
    const localT = t - 12.0;

    ctx.save();
    // Simulated top Search Bar
    const sbW = 520;
    const sbH = 48;
    const sbX = (WIDTH - sbW) / 2;
    const sbY = 104;

    drawRoundedRect(ctx, sbX, sbY, sbW, sbH, 8);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
    ctx.fill();
    ctx.strokeStyle = '#2B3A4A';
    ctx.lineWidth = 2;
    ctx.stroke();

    const query = 'p2pPrivacySession';
    const typedLen = Math.floor(clamp(localT / 1.3, 0, 1) * query.length);
    ctx.fillStyle = '#57606A';
    ctx.font = '16px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('🔍', sbX + 16, sbY + sbH / 2);
    ctx.fillStyle = '#1B2026';
    ctx.fillText(query.slice(0, typedLen), sbX + 48, sbY + sbH / 2);

    // Virtual cursor moving to click target building at t=13.5 (localT=1.5)
    if (targetBuilding) {
      const proj = renderer.project(targetBuilding.x || 0, targetBuilding.h || targetBuilding.height || 40, targetBuilding.z || 0);
      const moveP = easeInOutCubic(clamp((localT - 0.8) / 0.7, 0, 1));
      const cx = lerp(sbX + 260, proj.sx, moveP);
      const cy = lerp(sbY + 24, proj.sy, moveP);
      const clicking = localT >= 1.45 && localT <= 1.75;

      if (localT >= 1.45) {
        const pulse = 1 + 0.2 * Math.sin(localT * 8);
        ctx.beginPath();
        ctx.arc(proj.sx, proj.sy, 18 * pulse, 0, Math.PI * 2);
        ctx.strokeStyle = '#D4483B';
        ctx.lineWidth = 2.5;
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(proj.sx, proj.sy);
        ctx.lineTo(WIDTH - 570, 175);
        ctx.lineTo(WIDTH - 540, 175);
        ctx.strokeStyle = '#D4483B';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      drawCursor(ctx, cx, cy, clicking);
    }

    // Right-side Architectural Inspector Card (appears after click at localT >= 1.5)
    if (localT >= 1.45 && targetBuilding) {
      const alpha = easeOutCubic(clamp((localT - 1.45) / 0.35, 0, 1));
      ctx.globalAlpha = alpha;
      const icX = WIDTH - 540;
      const icY = 130;
      const icW = 480;
      const icH = 340;

      drawRoundedRect(ctx, icX, icY, icW, icH, 10);
      ctx.fillStyle = 'rgba(245, 242, 235, 0.96)';
      ctx.fill();
      ctx.strokeStyle = '#D4483B';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = '#D4483B';
      ctx.font = 'bold 13px "JetBrains Mono", monospace';
      ctx.fillText('ARCHITECTURAL INSPECTOR // LOCKED', icX + 24, icY + 28);

      ctx.fillStyle = '#1B2026';
      ctx.font = 'bold 18px "JetBrains Mono", monospace';
      ctx.fillText(targetBuilding.id || targetBuilding.path || 'lib/p2pPrivacySession.ts', icX + 24, icY + 64);

      const sloc = targetBuilding.sloc || targetBuilding.lines || 720;
      const elev = Math.round(targetBuilding.h || targetBuilding.height || 84);
      ctx.fillStyle = '#2B3A4A';
      ctx.font = '15px "JetBrains Mono", monospace';
      ctx.fillText(`SLOC: ${sloc} lines   |   ELEVATION: ${elev}m`, icX + 24, icY + 105);
      ctx.fillText('VIADUCTS: 8 upstream · 5 downstream', icX + 24, icY + 135);

      // Dependency tags
      drawRoundedRect(ctx, icX + 24, icY + 162, 130, 28, 4);
      ctx.fillStyle = '#E1E7ED';
      ctx.fill();
      ctx.fillStyle = '#1B2026';
      ctx.font = '13px "JetBrains Mono", monospace';
      ctx.fillText('← crypto.ts', icX + 34, icY + 176);

      drawRoundedRect(ctx, icX + 166, icY + 162, 150, 28, 4);
      ctx.fillStyle = '#FCE8E6';
      ctx.fill();
      ctx.fillStyle = '#B3261E';
      ctx.fillText('→ chatStore.ts', icX + 176, icY + 176);

      ctx.fillStyle = '#3D4852';
      ctx.font = '15px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillText('点击任意建筑或搜索文件名，即可高亮隔离', icX + 24, icY + 242);
      ctx.fillText('该模块的上下游依赖子图，按 [Esc] 取消锁定', icX + 24, icY + 270);
    }

    ctx.restore();
  }

  function renderStep5(ctx, t) {
    const localT = t - 16.0;
    ctx.save();

    if (localT < 2.0) {
      // Git Timeline Scrubber Overlay
      const ratio = lerp(0.08, 1.0, easeInOutCubic(localT / 2.0));
      const barW = 920;
      const barH = 76;
      const barX = (WIDTH - barW) / 2;
      const barY = HEIGHT - 140;

      drawRoundedRect(ctx, barX, barY, barW, barH, 10);
      ctx.fillStyle = 'rgba(22, 27, 34, 0.92)';
      ctx.fill();
      ctx.strokeStyle = '#30363D';
      ctx.lineWidth = 2;
      ctx.stroke();

      const commitNum = Math.max(1, Math.round(ratio * 329));
      ctx.fillStyle = '#F5F2EB';
      ctx.font = 'bold 15px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillText(`GIT TIMELINE: Commit #${commitNum} / #329 (cfd9137072)`, barX + 24, barY + 26);

      const trackX = barX + 24;
      const trackY = barY + 52;
      const trackW = barW - 48;
      ctx.fillStyle = '#30363D';
      ctx.fillRect(trackX, trackY - 3, trackW, 6);

      ctx.fillStyle = '#D4483B';
      ctx.fillRect(trackX, trackY - 3, trackW * ratio, 6);

      const handleX = trackX + trackW * ratio;
      ctx.beginPath();
      ctx.arc(handleX, trackY, 10, 0, Math.PI * 2);
      ctx.fillStyle = '#F5F2EB';
      ctx.fill();

      drawCursor(ctx, handleX, trackY + 4, true);
    } else {
      // Split-screen wipe indicator & keycap callouts
      const wipeP = easeInOutCubic((localT - 2.0) / 1.6);
      const wipeX = lerp(WIDTH * 0.8, WIDTH * 0.25, wipeP);

      ctx.beginPath();
      ctx.moveTo(wipeX, 96);
      ctx.lineTo(wipeX, HEIGHT - 96);
      ctx.strokeStyle = '#D4483B';
      ctx.lineWidth = 3;
      ctx.stroke();

      drawKeycap(ctx, '[W] 切换线框透视', wipeX - 210, 120, true);
      drawKeycap(ctx, '[V] 显隐高架桥', wipeX + 20, 120, false);
    }

    ctx.restore();
  }

  function renderStep6(ctx, t) {
    const localT = t - 20.0;
    const alpha = easeOutCubic(clamp(localT / 0.5, 0, 1));

    ctx.save();
    ctx.globalAlpha = alpha;

    const cardW = 860;
    const cardH = 440;
    const cardX = WIDTH - cardW - 90;
    const cardY = 200;

    drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 12);
    ctx.fillStyle = 'rgba(245, 242, 235, 0.94)';
    ctx.fill();
    ctx.strokeStyle = '#2B3A4A';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Red Stamp
    ctx.save();
    ctx.translate(cardX + cardW - 180, cardY + 64);
    ctx.rotate(-0.08);
    ctx.strokeStyle = '#D4483B';
    ctx.lineWidth = 3;
    ctx.strokeRect(-140, -20, 280, 40);
    ctx.fillStyle = '#D4483B';
    ctx.font = 'bold 14px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('TUTORIAL COMPLETE · ARCHPLAN v1.0', 0, 0);
    ctx.restore();

    ctx.fillStyle = '#1B2026';
    ctx.textAlign = 'left';
    ctx.font = 'bold 24px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('一键导出 A1 矢量蓝图与独立网页', cardX + 36, cardY + 56);

    ctx.font = 'bold 17px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillStyle = '#D4483B';
    ctx.fillText('1. Web 端一键出图：', cardX + 36, cardY + 115);
    ctx.fillStyle = '#2B3A4A';
    ctx.font = '16px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('点击右上角 [EXPORT A1] 导出 300DPI PNG 或 [A1 SVG] 导出无限缩放矢量蓝图', cardX + 56, cardY + 148);

    ctx.font = 'bold 17px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillStyle = '#D4483B';
    ctx.fillText('2. CLI 批量导出命令：', cardX + 36, cardY + 198);
    ctx.fillStyle = '#1B2026';
    ctx.font = '16px "JetBrains Mono", monospace';
    ctx.fillText('• archplan export -i arch.json -f svg -o blueprint-a1.svg', cardX + 56, cardY + 232);
    ctx.fillText('• archplan export -i arch.json -f html -o standalone.html', cardX + 56, cardY + 264);

    ctx.font = 'bold 17px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillStyle = '#D4483B';
    ctx.fillText('3. 常用快捷键速查：', cardX + 36, cardY + 320);
    ctx.fillStyle = '#2B3A4A';
    ctx.font = '16px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('[拖拽/QE] 旋转 · [滚轮] 缩放 · [点击] 依赖溯源 · [W] 线框 · [V] 依赖桥 · [Space] 复位', cardX + 56, cardY + 354);

    ctx.restore();
  }

  function renderTutorialFrame(t) {
    if (!ensureInitialized()) return;

    const clampedT = clamp(t, 0, DURATION);
    const stepIndex = Math.min(5, Math.floor(clampedT / 4.0));
    const step = STEPS[stepIndex];

    const PI = Math.PI;
    let cam = {
      yaw: 0.22 * PI,
      pitch: 0.56,
      zoom: 1.72,
      panX: 0,
      panY: 55
    };
    let timelineRatio = 1.0;
    let selectedId = null;
    let showLinks = true;
    let washMode = true;

    const targetBuilding = findTargetBuilding();

    if (stepIndex === 0) {
      const p = easeOutCubic(clamp((clampedT - 0.1) / 3.4, 0, 1));
      timelineRatio = lerp(0.08, 1.0, p);
      cam.yaw = lerp(0.16 * PI, 0.22 * PI, p);
      cam.zoom = lerp(1.52, 1.72, p);
      cam.panX = 160;
    } else if (stepIndex === 1) {
      const localT = clampedT - 4.0;
      if (localT < 2.0) {
        const p = easeInOutCubic(localT / 2.0);
        cam.yaw = lerp(0.16 * PI, 0.42 * PI, p);
        cam.pitch = lerp(0.56, 0.46, p);
        cam.zoom = lerp(1.62, 2.15, p);
        cam.panX = 120;
      } else {
        const p = easeInOutCubic((localT - 2.0) / 2.0);
        cam.yaw = lerp(0.42 * PI, 0.22 * PI, p);
        cam.pitch = lerp(0.46, 0.56, p);
        cam.zoom = lerp(2.15, 1.72, p);
        cam.panX = lerp(120, 0, p);
      }
    } else if (stepIndex === 2) {
      const localT = clampedT - 8.0;
      cam.yaw = 0.22 * PI + localT * 0.025;
      cam.zoom = 1.74;
    } else if (stepIndex === 3) {
      const localT = clampedT - 12.0;
      cam.yaw = 0.24 * PI;
      cam.zoom = lerp(1.72, 1.88, easeOutCubic(clamp(localT / 1.5, 0, 1)));
      cam.panX = -80;
      if (localT >= 1.45 && targetBuilding) {
        selectedId = targetBuilding.id;
      }
    } else if (stepIndex === 4) {
      const localT = clampedT - 16.0;
      if (localT < 2.0) {
        timelineRatio = lerp(0.08, 1.0, easeInOutCubic(localT / 2.0));
      }
      cam.yaw = lerp(0.20 * PI, 0.26 * PI, localT / 4.0);
      cam.zoom = 1.74;
    } else if (stepIndex === 5) {
      const localT = clampedT - 20.0;
      cam.yaw = 0.23 * PI + localT * 0.03;
      cam.zoom = 1.68;
      cam.panX = -220;
    }

    renderer.setCamera(cam);
    renderer.setState({
      timelineRatio,
      activeDistrict: null,
      activeCategory: null,
      showLinks,
      washMode,
      hoveredId: null,
      selectedId,
      pulsePhase: clampedT * 3.0,
      livePlaying: false
    });

    // Clear and render 3D city
    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    renderer.render();

    // Step 5 split-screen wireframe wipe (right side renders true X-Ray wireframe)
    if (stepIndex === 4 && clampedT - 16.0 >= 2.0) {
      const wipeP = easeInOutCubic((clampedT - 18.0) / 1.6);
      const wipeX = lerp(WIDTH * 0.8, WIDTH * 0.25, wipeP);
      ctx.save();
      ctx.beginPath();
      ctx.rect(wipeX, 0, WIDTH - wipeX, HEIGHT);
      ctx.clip();
      renderer.setState({
        timelineRatio: 1.0,
        activeDistrict: null,
        activeCategory: null,
        showLinks: true,
        washMode: false,
        hoveredId: null,
        selectedId: null,
        pulsePhase: clampedT * 3.0,
        livePlaying: false
      });
      renderer.render();
      ctx.restore();
    }

    // Draw step-specific tutorial overlays
    if (stepIndex === 0) renderStep1(ctx, clampedT);
    else if (stepIndex === 1) renderStep2(ctx, clampedT);
    else if (stepIndex === 2) renderStep3(ctx, clampedT);
    else if (stepIndex === 3) renderStep4(ctx, clampedT, targetBuilding);
    else if (stepIndex === 4) renderStep5(ctx, clampedT);
    else if (stepIndex === 5) renderStep6(ctx, clampedT);

    // Always draw archival A1 border, rulers, title bar & timecode
    drawArchivalChrome(ctx, clampedT, step);
  }

  window.renderTutorialFrame = renderTutorialFrame;
  window.renderPromoFrame = renderTutorialFrame;

  // WebAudio synth for interactive browser playback
  function playTone(freq, dur, type) {
    if (!audioEnabled || !audioCtx) return;
    try {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
      gain.gain.setValueAtTime(0.08, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + dur);
    } catch (e) {
      // Ignore audio errors
    }
  }

  function updateDomControls(t) {
    const scrubber = document.getElementById('scrubber');
    if (scrubber) scrubber.value = String(t.toFixed(2));
    const timeDisplay = document.getElementById('time-display');
    if (timeDisplay) timeDisplay.textContent = `${t.toFixed(2)}s / ${DURATION.toFixed(1)}s`;
  }

  function tick(now) {
    if (!isPlaying) return;
    if (lastRafTime === null) lastRafTime = now;
    const dt = (now - lastRafTime) / 1000;
    lastRafTime = now;

    currentTime += dt;
    if (currentTime >= DURATION) {
      currentTime = 0;
    }

    const stepIndex = Math.min(5, Math.floor(currentTime / 4.0));
    if (stepIndex !== lastStepIndex) {
      lastStepIndex = stepIndex;
      playTone(520 + stepIndex * 60, 0.12, 'triangle');
    }
    const isClickWindow = currentTime >= 13.45 && currentTime <= 13.65;
    if (isClickWindow && !lastClickTriggered) {
      playTone(880, 0.06, 'sine');
    }
    lastClickTriggered = isClickWindow;

    renderTutorialFrame(currentTime);
    updateDomControls(currentTime);
    rafId = requestAnimationFrame(tick);
  }

  function setupDomWiring() {
    const btnPlay = document.getElementById('btn-play');
    const scrubber = document.getElementById('scrubber');
    const btnAudio = document.getElementById('btn-audio');
    const sceneBtns = document.querySelectorAll('.scene-btn');

    if (btnPlay) {
      btnPlay.addEventListener('click', () => {
        isPlaying = !isPlaying;
        btnPlay.textContent = isPlaying ? 'PAUSE' : 'PLAY';
        if (isPlaying) {
          lastRafTime = null;
          rafId = requestAnimationFrame(tick);
        } else if (rafId) {
          cancelAnimationFrame(rafId);
        }
      });
    }

    if (scrubber) {
      scrubber.addEventListener('input', e => {
        currentTime = clamp(parseFloat(e.target.value) || 0, 0, DURATION);
        renderTutorialFrame(currentTime);
        updateDomControls(currentTime);
      });
    }

    if (btnAudio) {
      btnAudio.addEventListener('click', () => {
        if (!audioCtx) {
          const AC = window.AudioContext || window.webkitAudioContext;
          if (AC) audioCtx = new AC();
        }
        if (audioCtx && audioCtx.state === 'suspended') {
          audioCtx.resume();
        }
        audioEnabled = !audioEnabled;
        btnAudio.textContent = audioEnabled ? 'AUDIO: ON' : 'AUDIO: OFF';
      });
    }

    sceneBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        const t = parseFloat(btn.getAttribute('data-time') || '0');
        currentTime = clamp(t, 0, DURATION);
        renderTutorialFrame(currentTime);
        updateDomControls(currentTime);
      });
    });

    const params = new URLSearchParams(window.location.search);
    if (params.get('autorender') === '1') {
      isPlaying = false;
      renderTutorialFrame(0);
    } else {
      renderTutorialFrame(0);
      updateDomControls(0);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', setupDomWiring);
  } else {
    setupDomWiring();
  }
})();