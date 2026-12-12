(function () {
  'use strict';

  const WIDTH = 1920;
  const HEIGHT = 1080;
  const TOTAL_DURATION = 20.0;
  const FPS = 30;
  const TOTAL_FRAMES = Math.round(TOTAL_DURATION * FPS);

  const PALETTE = {
    paper: '#F2EFE9',
    paperGlass: 'rgba(242, 239, 233, 0.92)',
    paperCard: 'rgba(247, 245, 240, 0.94)',
    ink: '#1D1E1C',
    inkMuted: '#5B5952',
    rule: '#CEC9BD',
    accent: '#B84A39',
    accentSoft: 'rgba(184, 74, 57, 0.16)',
    sys: '#5A738E',
    ui: '#589390',
    dat: '#C6A664',
    cfg: '#C07A57',
    inf: '#A85D6E'
  };

  const CATEGORY_SWATCHES = [
    { key: 'SYS', color: PALETTE.sys },
    { key: 'UI', color: PALETTE.ui },
    { key: 'DAT', color: PALETTE.dat },
    { key: 'CFG', color: PALETTE.cfg },
    { key: 'INF', color: PALETTE.inf }
  ];

  let canvas = null;
  let ctx = null;
  let renderer = null;
  let layouts = {
    ddzhilian: null,
    t3code: null
  };
  let activeDatasetKey = null;

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function easeInOutCubic(t) {
    const x = clamp(t, 0, 1);
    return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  }

  function easeOutCubic(t) {
    const x = clamp(t, 0, 1);
    return 1 - Math.pow(1 - x, 3);
  }

  function ensureInitialized() {
    if (!canvas) {
      canvas = document.getElementById('promo-canvas');
      if (!canvas) return false;
      ctx = canvas.getContext('2d');
    }
    if (canvas.width !== WIDTH) canvas.width = WIDTH;
    if (canvas.height !== HEIGHT) canvas.height = HEIGHT;

    if (!layouts.ddzhilian && window.__DDZHILIAN_DATA__) {
      layouts.ddzhilian = computeCityLayout(window.__DDZHILIAN_DATA__);
    }
    if (!layouts.t3code && window.__T3CODE_DATA__) {
      layouts.t3code = computeCityLayout(window.__T3CODE_DATA__);
    }

    if (!renderer && layouts.ddzhilian) {
      renderer = new BlueprintRenderer(canvas, layouts.ddzhilian);
      activeDatasetKey = 'ddzhilian';
    }

    if (renderer) {
      if (canvas.width !== WIDTH) canvas.width = WIDTH;
      if (canvas.height !== HEIGHT) canvas.height = HEIGHT;
      renderer.width = WIDTH;
      renderer.height = HEIGHT;
      renderer.dpr = 1;
    }
    return Boolean(renderer && ctx);
  }

  function setDataset(key) {
    if (activeDatasetKey === key) return;
    const layout = layouts[key];
    if (!layout || !renderer) return;
    renderer.setLayout(layout);
    renderer.width = WIDTH;
    renderer.height = HEIGHT;
    renderer.dpr = 1;
    activeDatasetKey = key;
  }

  function getSceneConfig(t) {
    const time = clamp(t, 0, TOTAL_DURATION);
    const PI = Math.PI;

    if (time < 3.2) {
      const p = easeInOutCubic(time / 3.2);
      return {
        scene: 1,
        badge: 'SCENE 01 // ARCHIVAL DRAFTING SYSTEM',
        dataset: 'ddzhilian',
        timelineRatio: lerp(0.04, 0.25, p),
        showLinks: false,
        washMode: true,
        livePlaying: false,
        selectedId: null,
        hoveredId: null,
        activeDistrict: null,
        camera: {
          yaw: lerp(0.14 * PI, 0.21 * PI, p),
          pitch: lerp(0.88, 0.60, p),
          zoom: lerp(1.45, 1.72, p),
          panX: 0,
          panY: 55
        },
        localT: time,
        localProgress: time / 3.2
      };
    }

    if (time < 7.2) {
      const localT = time - 3.2;
      const p = easeInOutCubic(localT / 4.0);
      return {
        scene: 2,
        badge: 'SCENE 02 // PRIVATE REPO SURVEY: CGR-MIX / DDZHILIAN',
        dataset: 'ddzhilian',
        timelineRatio: lerp(0.25, 1.0, p),
        showLinks: time >= 4.8,
        washMode: true,
        livePlaying: false,
        selectedId: null,
        hoveredId: null,
        activeDistrict: null,
        camera: {
          yaw: lerp(0.21 * PI, 0.27 * PI, p),
          pitch: lerp(0.60, 0.54, p),
          zoom: lerp(1.72, 1.82, p),
          panX: 0,
          panY: 60
        },
        localT,
        localProgress: localT / 4.0
      };
    }

    if (time < 11.2) {
      const localT = time - 7.2;
      const firstHalf = time < 9.2;
      const subP = easeInOutCubic(firstHalf ? (time - 7.2) / 2.0 : (time - 9.2) / 2.0);
      const spotlightId = firstHalf
        ? 'components/chat/MessageItem.tsx'
        : 'lib/p2pPrivacySession.ts';
      return {
        scene: 3,
        badge: 'SCENE 03 // DEPENDENCY TOPOLOGY & MODULE SPOTLIGHT',
        dataset: 'ddzhilian',
        timelineRatio: 1.0,
        showLinks: true,
        washMode: true,
        livePlaying: true,
        selectedId: spotlightId,
        hoveredId: spotlightId,
        activeDistrict: null,
        camera: firstHalf
          ? {
              yaw: lerp(0.27 * PI, 0.32 * PI, subP),
              pitch: 0.53,
              zoom: 1.95,
              panX: -40,
              panY: 70
            }
          : {
              yaw: lerp(0.32 * PI, 0.22 * PI, subP),
              pitch: 0.55,
              zoom: 1.92,
              panX: 30,
              panY: 65
            },
        localT,
        localProgress: localT / 4.0,
        spotlightId
      };
    }

    if (time < 15.0) {
      const localT = time - 11.2;
      const p = clamp(localT / 3.8, 0, 1);
      const commits = (window.__DDZHILIAN_DATA__ && window.__DDZHILIAN_DATA__.commits) || [];
      const idx = commits.length > 0 ? Math.min(commits.length - 1, Math.floor(p * commits.length)) : 0;
      const commit = commits[idx] || null;
      return {
        scene: 4,
        badge: 'SCENE 04 // GIT TIME-TRAVEL: 329 COMMITS IN MOTION',
        dataset: 'ddzhilian',
        timelineRatio: 0.25 + 0.75 * p,
        showLinks: true,
        washMode: true,
        livePlaying: false,
        selectedId: null,
        hoveredId: null,
        activeDistrict: commit ? commit.district || null : null,
        camera: {
          yaw: lerp(0.22 * PI, 0.30 * PI, easeInOutCubic(p)),
          pitch: 0.56,
          zoom: 1.78,
          panX: 0,
          panY: 58
        },
        localT,
        localProgress: p,
        commitIndex: idx,
        commitCount: commits.length,
        commit
      };
    }

    if (time < 17.8) {
      const localT = time - 15.0;
      const p = easeInOutCubic(localT / 2.8);
      return {
        scene: 5,
        badge: 'SCENE 05 // MONOREPO SCALE & X-RAY WIREFRAME: T3CODE',
        dataset: 't3code',
        timelineRatio: 1.0,
        showLinks: true,
        washMode: time >= 16.3,
        livePlaying: false,
        selectedId: null,
        hoveredId: null,
        activeDistrict: null,
        camera: {
          yaw: lerp(0.20 * PI, 0.26 * PI, p),
          pitch: 0.55,
          zoom: 1.75,
          panX: 0,
          panY: 58
        },
        localT,
        localProgress: localT / 2.8
      };
    }

    const localT = time - 17.8;
    return {
      scene: 6,
      badge: 'SCENE 06 // ARCHPLAN CLI & WEB STUDIO',
      dataset: 'ddzhilian',
      timelineRatio: 1.0,
      showLinks: true,
      washMode: true,
      livePlaying: false,
      selectedId: null,
      hoveredId: null,
      activeDistrict: null,
      camera: {
        yaw: 0.235 * PI + localT * 0.04,
        pitch: 0.555,
        zoom: 1.76,
        panX: 0,
        panY: 55
      },
      localT,
      localProgress: clamp(localT / 2.2, 0, 1)
    };
  }

  function formatTimecode(t) {
    const clamped = clamp(t, 0, TOTAL_DURATION);
    const secs = Math.floor(clamped);
    const frames = Math.min(FPS - 1, Math.floor((clamped - secs) * FPS));
    const totalFrame = Math.min(TOTAL_FRAMES, Math.round(clamped * FPS));
    const ss = String(secs).padStart(2, '0');
    const ff = String(frames).padStart(2, '0');
    const fff = String(totalFrame).padStart(3, '0');
    return `TC 00:00:${ss}:${ff} // FRAME ${fff}/${TOTAL_FRAMES}`;
  }

  function drawRoundedRect(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y);
    c.lineTo(x + w - r, y);
    c.quadraticCurveTo(x + w, y, x + w, y + r);
    c.lineTo(x + w, y + h - r);
    c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    c.lineTo(x + r, y + h);
    c.quadraticCurveTo(x, y + h, x, y + h - r);
    c.lineTo(x, y + r);
    c.quadraticCurveTo(x, y, x + r, y);
    c.closePath();
  }

  function drawChrome(t, cfg) {
    const isT3 = cfg.dataset === 't3code';

    // Paper margins
    ctx.fillStyle = PALETTE.paper;
    ctx.fillRect(0, 0, WIDTH, 86);
    ctx.fillRect(0, 984, WIDTH, 96);
    ctx.fillRect(0, 86, 28, 898);
    ctx.fillRect(WIDTH - 28, 86, 28, 898);

    // Outer & inner drafting borders
    ctx.strokeStyle = PALETTE.rule;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(14, 14, WIDTH - 28, HEIGHT - 28);

    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(28, 86, WIDTH - 56, 898);

    // Corner crop marks
    const corners = [
      [14, 14, 1, 1],
      [WIDTH - 14, 14, -1, 1],
      [14, HEIGHT - 14, 1, -1],
      [WIDTH - 14, HEIGHT - 14, -1, -1]
    ];
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 2;
    for (const [cx, cy, dx, dy] of corners) {
      ctx.beginPath();
      ctx.moveTo(cx, cy + dy * 18);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx + dx * 18, cy);
      ctx.stroke();
    }

    // Top Header Bar (y: 0..86)
    ctx.fillStyle = PALETTE.ink;
    ctx.font = '700 20px "IBM Plex Mono", "SFMono-Regular", Consolas, monospace';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(
      isT3 ? 'T3CODE · ARCHITECTURAL PLAN' : 'DDZHILIAN · ARCHITECTURAL PLAN',
      42,
      36
    );

    ctx.fillStyle = PALETTE.inkMuted;
    ctx.font = '500 12px "IBM Plex Mono", "SFMono-Regular", Consolas, monospace';
    ctx.fillText(
      isT3
        ? '14 DISTRICTS · 420 BUILDINGS · 310 VIADUCTS · 128 CONDUITS · 7.5M SLOC'
        : '10 DISTRICTS · 200 BUILDINGS · 140 VIADUCTS · 60 CONDUITS · 41.1K SLOC',
      42,
      60
    );

    // Center Scene Badge Pill
    ctx.font = '700 13px "IBM Plex Mono", "SFMono-Regular", Consolas, monospace';
    const badgeWidth = Math.max(430, ctx.measureText(cfg.badge).width + 44);
    const badgeX = (WIDTH - badgeWidth) / 2;
    drawRoundedRect(ctx, badgeX, 18, badgeWidth, 30, 15);
    ctx.fillStyle = PALETTE.ink;
    ctx.fill();
    ctx.fillStyle = PALETTE.paper;
    ctx.textAlign = 'center';
    ctx.fillText(cfg.badge, WIDTH / 2, 33);

    // 5 Category Swatches below badge
    const swatchStartX = WIDTH / 2 - 195;
    ctx.font = '600 11px "IBM Plex Mono", "SFMono-Regular", Consolas, monospace';
    ctx.textAlign = 'left';
    CATEGORY_SWATCHES.forEach((sw, idx) => {
      const sx = swatchStartX + idx * 80;
      ctx.fillStyle = sw.color;
      ctx.fillRect(sx, 58, 12, 12);
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 1;
      ctx.strokeRect(sx, 58, 12, 12);
      ctx.fillStyle = PALETTE.ink;
      ctx.fillText(sw.key, sx + 18, 64);
    });

    // Right DWG Code + Rotating Compass Rose
    ctx.textAlign = 'right';
    ctx.fillStyle = PALETTE.ink;
    ctx.font = '700 14px "IBM Plex Mono", "SFMono-Regular", Consolas, monospace';
    ctx.fillText(isT3 ? 'DWG NO. A1-T3C-2026' : 'DWG NO. A1-DDZ-2026', WIDTH - 96, 36);
    ctx.fillStyle = PALETTE.inkMuted;
    ctx.font = '500 11px "IBM Plex Mono", "SFMono-Regular", Consolas, monospace';
    ctx.fillText('REV 04 // AXONOMETRIC', WIDTH - 96, 58);

    const compX = WIDTH - 58;
    const compY = 46;
    ctx.save();
    ctx.translate(compX, compY);
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, 20, 0, Math.PI * 2);
    ctx.stroke();
    ctx.rotate(cfg.camera.yaw);
    ctx.beginPath();
    ctx.moveTo(0, -16);
    ctx.lineTo(5, 4);
    ctx.lineTo(0, 0);
    ctx.lineTo(-5, 4);
    ctx.closePath();
    ctx.fillStyle = PALETTE.accent;
    ctx.fill();
    ctx.fillStyle = PALETTE.ink;
    ctx.font = '700 9px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('N', 0, -22);
    ctx.restore();

    // Left Elevation Scale Ruler (x: 46, y: 260..780)
    const floors = ['F6', 'F5', 'F4', 'F3', 'F2', 'F1'];
    ctx.strokeStyle = PALETTE.inkMuted;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(46, 260);
    ctx.lineTo(46, 780);
    ctx.stroke();

    ctx.fillStyle = PALETTE.inkMuted;
    ctx.font = '600 11px "IBM Plex Mono", monospace';
    ctx.textAlign = 'left';
    floors.forEach((fl, i) => {
      const fy = 260 + i * 104;
      ctx.beginPath();
      ctx.moveTo(40, fy);
      ctx.lineTo(54, fy);
      ctx.stroke();
      ctx.fillText(fl, 58, fy);
    });

    // Bottom Engineering Title Block (y: 984..1080)
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(28, 984);
    ctx.lineTo(WIDTH - 28, 984);
    ctx.moveTo(640, 984);
    ctx.lineTo(640, HEIGHT - 14);
    ctx.moveTo(1280, 984);
    ctx.lineTo(1280, HEIGHT - 14);
    ctx.stroke();

    // Left 4x2 metrics grid
    const metrics = isT3
      ? [
          ['SLOC', '7.5M'],
          ['MODULES', '420'],
          ['VIADUCTS', '310'],
          ['DISTRICTS', '14'],
          ['LANG', 'TS / GO'],
          ['ENGINE', 'ARCHPLAN'],
          ['PROJECTION', 'AXON'],
          ['STATUS', 'VERIFIED']
        ]
      : [
          ['SLOC', '41.1K'],
          ['MODULES', '200'],
          ['VIADUCTS', '140'],
          ['DISTRICTS', '10'],
          ['LANG', 'TS / TSX'],
          ['ENGINE', 'ARCHPLAN'],
          ['PROJECTION', 'AXON'],
          ['STATUS', 'VERIFIED']
        ];
    ctx.textAlign = 'left';
    metrics.forEach(([k, v], idx) => {
      const col = idx % 4;
      const row = Math.floor(idx / 4);
      const mx = 42 + col * 148;
      const my = 1006 + row * 34;
      ctx.fillStyle = PALETTE.inkMuted;
      ctx.font = '600 10px "IBM Plex Mono", monospace';
      ctx.fillText(k, mx, my);
      ctx.fillStyle = PALETTE.ink;
      ctx.font = '700 13px "IBM Plex Mono", monospace';
      ctx.fillText(v, mx, my + 15);
    });

    // Center: PROJECT #2026 + 1:100 ARCHIVAL RAG scale bar + timecode
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.ink;
    ctx.font = '700 13px "IBM Plex Mono", monospace';
    ctx.fillText('PROJECT #2026 // 1:100 ARCHIVAL RAG', 960, 1006);

    // Scale bar
    const sbX = 830;
    const sbY = 1022;
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = i % 2 === 0 ? PALETTE.ink : PALETTE.paper;
      ctx.fillRect(sbX + i * 43.3, sbY, 43.3, 8);
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 1;
      ctx.strokeRect(sbX + i * 43.3, sbY, 43.3, 8);
    }

    ctx.fillStyle = PALETTE.accent;
    ctx.font = '700 13px "IBM Plex Mono", monospace';
    ctx.fillText(formatTimecode(t), 960, 1050);

    // Right: Topology Summary & Commit SHA
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.inkMuted;
    ctx.font = '600 11px "IBM Plex Mono", monospace';
    ctx.fillText('TOPOLOGY & REVISION', 1300, 1006);
    ctx.fillStyle = PALETTE.ink;
    ctx.font = '700 13px "IBM Plex Mono", monospace';
    ctx.fillText(
      isT3 ? 'MONOREPO GRAPH // 128 CONDUITS' : 'SQUARIFIED TREEMAP // 60 CONDUITS',
      1300,
      1028
    );
    ctx.fillStyle = PALETTE.inkMuted;
    ctx.font = '500 12px "IBM Plex Mono", monospace';
    const shaText =
      cfg.commit && cfg.commit.sha
        ? `HEAD @ ${cfg.commit.sha.slice(0, 7)} · ${cfg.commit.date || '2026'}`
        : 'SHA 9f4c2a1 // ARCHIVE MASTER';
    ctx.fillText(shaText, 1300, 1050);
  }

  function drawScene1Overlay(cfg) {
    const alpha = clamp(cfg.localT / 0.5, 0, 1);
    ctx.save();
    ctx.globalAlpha = alpha;

    // Animated drafting crosshairs
    const cx = WIDTH / 2 + Math.sin(cfg.localT * 1.4) * 36;
    const cy = HEIGHT / 2 + Math.cos(cfg.localT * 1.1) * 20;
    ctx.strokeStyle = 'rgba(29, 30, 28, 0.25)';
    ctx.lineWidth = 1;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.moveTo(cx - 120, cy);
    ctx.lineTo(cx + 120, cy);
    ctx.moveTo(cx, cy - 120);
    ctx.lineTo(cx, cy + 120);
    ctx.stroke();
    ctx.setLineDash([]);

    // Top-left hero kinetic typography card
    drawRoundedRect(ctx, 84, 120, 680, 150, 6);
    ctx.fillStyle = PALETTE.paperCard;
    ctx.fill();
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = PALETTE.accent;
    ctx.fillRect(84, 120, 8, 150);

    ctx.fillStyle = PALETTE.ink;
    ctx.font = '700 30px "IBM Plex Mono", "SFMono-Regular", Consolas, monospace';
    ctx.textAlign = 'left';
    ctx.fillText('EVERY CODEBASE IS A LIVING CITY.', 112, 174);

    ctx.fillStyle = PALETTE.inkMuted;
    ctx.font = '600 14px "IBM Plex Mono", "SFMono-Regular", Consolas, monospace';
    ctx.fillText('ARCHPLAN · ZERO-DEPENDENCY 3D AXONOMETRIC ARCHITECTURE ENGINE', 112, 222);

    ctx.restore();
  }

  function drawScene2Overlay(cfg) {
    const p = clamp(cfg.localProgress, 0, 1);
    const x = 84;
    const y = 120;
    const w = 520;
    const h = 170;

    drawRoundedRect(ctx, x, y, w, h, 6);
    ctx.fillStyle = 'rgba(29, 30, 28, 0.94)';
    ctx.fill();
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#E8E3D9';
    ctx.font = '700 14px "IBM Plex Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText('$ archplan scan cgr-mix/ddzhilian', x + 20, y + 32);

    const tasks = [
      ['AST & Symbol Extraction', clamp(p * 1.4, 0, 1)],
      ['Import Graph & Viaducts', clamp((p - 0.15) * 1.4, 0, 1)],
      ['Squarified Treemap Layout', clamp((p - 0.3) * 1.5, 0, 1)],
      ['329 Commits History Index', clamp((p - 0.45) * 1.8, 0, 1)]
    ];

    tasks.forEach(([label, prog], idx) => {
      const ty = y + 64 + idx * 25;
      ctx.fillStyle = '#B8B2A6';
      ctx.font = '500 12px "IBM Plex Mono", monospace';
      ctx.fillText(label, x + 20, ty);

      const barX = x + 250;
      const barW = 190;
      ctx.fillStyle = '#363532';
      ctx.fillRect(barX, ty - 5, barW, 10);
      ctx.fillStyle = prog >= 1 ? PALETTE.ui : PALETTE.dat;
      ctx.fillRect(barX, ty - 5, barW * prog, 10);

      ctx.fillStyle = '#E8E3D9';
      ctx.textAlign = 'right';
      ctx.fillText(`${Math.round(prog * 100)}%`, x + w - 20, ty);
      ctx.textAlign = 'left';
    });
  }

  function drawScene3Overlay(cfg) {
    const layout = layouts.ddzhilian;
    if (!layout || !layout.buildings) return;
    const b = layout.buildings.find((item) => item.id === cfg.spotlightId) || layout.buildings[0];
    if (!b) return;

    const proj = renderer.project(b.x, b.h || 20, b.z);
    const pulse = 1 + 0.22 * Math.sin(cfg.localT * 7.5);

    // Pulsing vermilion target ring
    ctx.save();
    ctx.strokeStyle = PALETTE.accent;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(proj.sx, proj.sy, 18 * pulse, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = PALETTE.accent;
    ctx.beginPath();
    ctx.arc(proj.sx, proj.sy, 4.5, 0, Math.PI * 2);
    ctx.fill();

    // Angled leader line to HUD card
    const cardX = 1280;
    const cardY = 140;
    const cardW = 460;
    const cardH = 230;

    ctx.beginPath();
    ctx.moveTo(proj.sx, proj.sy);
    ctx.lineTo(cardX - 36, cardY + 34);
    ctx.lineTo(cardX, cardY + 34);
    ctx.strokeStyle = PALETTE.accent;
    ctx.lineWidth = 2;
    ctx.stroke();

    // Architectural Inspector HUD card
    drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 6);
    ctx.fillStyle = PALETTE.paperCard;
    ctx.fill();
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Category badge
    const cat = (b.category || 'UI').toUpperCase();
    ctx.fillStyle = PALETTE.accent;
    ctx.fillRect(cardX + 20, cardY + 20, 52, 22);
    ctx.fillStyle = PALETTE.paper;
    ctx.font = '700 11px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(cat, cardX + 46, cardY + 31);

    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.inkMuted;
    ctx.font = '600 11px "IBM Plex Mono", monospace';
    ctx.fillText(`DISTRICT // ${(b.district || 'CORE').toUpperCase()}`, cardX + 84, cardY + 31);

    ctx.fillStyle = PALETTE.ink;
    ctx.font = '700 15px "IBM Plex Mono", monospace';
    ctx.fillText(b.id, cardX + 20, cardY + 64);

    // Metrics row
    const sloc = b.sloc || b.lines || 284;
    const elev = Math.round(b.h || 42);
    const lang = b.id.endsWith('.tsx') ? 'TSX' : 'TS';
    const specs = [
      ['SLOC', String(sloc)],
      ['ELEV', `${elev}m`],
      ['VIADUCTS', String(b.inDegree || 8)],
      ['LANG', lang]
    ];
    specs.forEach(([k, v], idx) => {
      const sx = cardX + 20 + idx * 108;
      ctx.fillStyle = PALETTE.inkMuted;
      ctx.font = '600 10px "IBM Plex Mono", monospace';
      ctx.fillText(k, sx, cardY + 98);
      ctx.fillStyle = PALETTE.ink;
      ctx.font = '700 14px "IBM Plex Mono", monospace';
      ctx.fillText(v, sx, cardY + 116);
    });

    // Connected dependency chips
    ctx.fillStyle = PALETTE.inkMuted;
    ctx.font = '600 10px "IBM Plex Mono", monospace';
    ctx.fillText('CONNECTED DEPENDENCIES', cardX + 20, cardY + 150);

    const chips = ['useChatStore', 'crypto/ecdh', 'MessageList'];
    chips.forEach((chip, idx) => {
      const cx = cardX + 20 + idx * 140;
      drawRoundedRect(ctx, cx, cardY + 166, 130, 28, 4);
      ctx.fillStyle = PALETTE.paper;
      ctx.fill();
      ctx.strokeStyle = PALETTE.rule;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = PALETTE.ink;
      ctx.font = '600 11px "IBM Plex Mono", monospace';
      ctx.fillText(chip, cx + 10, cardY + 180);
    });

    ctx.restore();
  }

  function drawScene4Overlay(cfg) {
    const x = 560;
    const y = 865;
    const w = 800;
    const h = 92;

    drawRoundedRect(ctx, x, y, w, h, 6);
    ctx.fillStyle = PALETTE.paperCard;
    ctx.fill();
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // LIVE badge
    ctx.fillStyle = PALETTE.accent;
    ctx.fillRect(x + 20, y + 18, 48, 20);
    ctx.fillStyle = PALETTE.paper;
    ctx.font = '700 11px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('LIVE', x + 44, y + 28);

    const shownCommits = Math.max(1, Math.round(cfg.localProgress * 329));
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.ink;
    ctx.font = '700 14px "IBM Plex Mono", monospace';
    ctx.fillText(`${shownCommits} / 329 commits`, x + 80, y + 28);

    const commit = cfg.commit || {};
    const sha = (commit.sha || '8c3e19a').slice(0, 7);
    const date = commit.date || '2026-02-14';
    const msg = commit.message || 'feat: refine axonometric viaduct routing & district bounds';

    ctx.textAlign = 'right';
    ctx.fillStyle = PALETTE.inkMuted;
    ctx.font = '600 12px "IBM Plex Mono", monospace';
    ctx.fillText(`${date} · ${sha}`, x + w - 20, y + 28);

    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.ink;
    ctx.font = '500 13px "IBM Plex Mono", monospace';
    ctx.fillText(msg.slice(0, 76), x + 20, y + 54);

    // Progress bar
    ctx.fillStyle = PALETTE.rule;
    ctx.fillRect(x + 20, y + 70, w - 40, 8);
    ctx.fillStyle = PALETTE.accent;
    ctx.fillRect(x + 20, y + 70, (w - 40) * cfg.localProgress, 8);
  }

  function drawScene5Overlay(cfg) {
    // Vertical scanline wipe effect
    const wipeX = lerp(28, WIDTH - 28, easeOutCubic(cfg.localProgress));
    ctx.save();
    ctx.strokeStyle = PALETTE.accent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(wipeX, 86);
    ctx.lineTo(wipeX, 984);
    ctx.stroke();

    // Floating X-Ray / A1 Vector Plotter spec card at top-left
    drawRoundedRect(ctx, 84, 120, 560, 118, 6);
    ctx.fillStyle = PALETTE.paperCard;
    ctx.fill();
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = PALETTE.ink;
    ctx.font = '700 18px "IBM Plex Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText('MONOREPO BENCHMARK // T3CODE 7.5M SLOC', 106, 158);

    ctx.fillStyle = PALETTE.inkMuted;
    ctx.font = '600 13px "IBM Plex Mono", monospace';
    ctx.fillText('WIREFRAME X-RAY <-> ARCHIVAL WASH · A1 SVG & 300DPI PNG', 106, 196);
    ctx.restore();
  }

  function drawScene6Overlay(cfg) {
    const alpha = clamp(cfg.localT / 0.45, 0, 1);
    ctx.save();
    ctx.globalAlpha = alpha;

    const x = 460;
    const y = 310;
    const w = 1000;
    const h = 420;

    drawRoundedRect(ctx, x, y, w, h, 8);
    ctx.fillStyle = PALETTE.paperGlass;
    ctx.fill();
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.strokeStyle = PALETTE.rule;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x + 12, y + 12, w - 24, h - 24);

    // Red architectural stamp
    ctx.save();
    ctx.translate(x + w - 150, y + 64);
    ctx.rotate(-0.08);
    ctx.strokeStyle = PALETTE.accent;
    ctx.lineWidth = 2;
    ctx.strokeRect(-95, -18, 190, 36);
    ctx.fillStyle = PALETTE.accent;
    ctx.font = '700 12px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('VERIFIED · DWG A1-2026', 0, 0);
    ctx.restore();

    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.ink;
    ctx.font = '700 38px "IBM Plex Mono", monospace';
    ctx.fillText('ARCHPLAN // CLI & WEB STUDIO', WIDTH / 2, y + 150);

    ctx.fillStyle = PALETTE.inkMuted;
    ctx.font = '600 18px "IBM Plex Mono", monospace';
    ctx.fillText(
      'archplan scan  ·  archplan serve  ·  archplan export --format svg|html',
      WIDTH / 2,
      y + 216
    );

    // Dual badge
    drawRoundedRect(ctx, WIDTH / 2 - 330, y + 276, 660, 48, 24);
    ctx.fillStyle = PALETTE.ink;
    ctx.fill();
    ctx.fillStyle = PALETTE.paper;
    ctx.font = '700 14px "IBM Plex Mono", monospace';
    ctx.fillText(
      'CGR-MIX/DDZHILIAN (41.1K SLOC)  ×  T3CODE (7.5M SLOC)',
      WIDTH / 2,
      y + 300
    );

    ctx.restore();
  }

  window.renderPromoFrame = function (t) {
    if (!ensureInitialized()) return;

    const time = clamp(Number(t) || 0, 0, TOTAL_DURATION);
    const cfg = getSceneConfig(time);

    setDataset(cfg.dataset);

    renderer.setCamera(cfg.camera);
    renderer.setState({
      timelineRatio: cfg.timelineRatio,
      activeDistrict: cfg.activeDistrict,
      activeCategory: null,
      showLinks: cfg.showLinks,
      washMode: cfg.washMode,
      hoveredId: cfg.hoveredId,
      selectedId: cfg.selectedId,
      pulsePhase: time * 3.0,
      livePlaying: cfg.livePlaying
    });

    renderer.render();

    drawChrome(time, cfg);

    if (cfg.scene === 1) drawScene1Overlay(cfg);
    else if (cfg.scene === 2) drawScene2Overlay(cfg);
    else if (cfg.scene === 3) drawScene3Overlay(cfg);
    else if (cfg.scene === 4) drawScene4Overlay(cfg);
    else if (cfg.scene === 5) drawScene5Overlay(cfg);
    else if (cfg.scene === 6) drawScene6Overlay(cfg);
  };

  // Interactive Player & WebAudio Synthesizer
  let isPlaying = false;
  let currentTime = 0;
  let lastTimestamp = null;
  let rafId = null;

  let audioEnabled = false;
  let audioCtx = null;
  let osc1 = null;
  let osc2 = null;
  let gainNode = null;

  function updateAudioState() {
    if (!audioEnabled || !isPlaying) {
      if (gainNode && audioCtx) {
        gainNode.gain.setTargetAtTime(0, audioCtx.currentTime, 0.08);
      }
      return;
    }

    if (!audioCtx) {
      const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextCtor) return;
      audioCtx = new AudioContextCtor();
      gainNode = audioCtx.createGain();
      gainNode.gain.value = 0;
      gainNode.connect(audioCtx.destination);

      osc1 = audioCtx.createOscillator();
      osc1.type = 'sine';
      osc1.frequency.value = 110; // A2
      osc1.connect(gainNode);
      osc1.start();

      osc2 = audioCtx.createOscillator();
      osc2.type = 'triangle';
      osc2.frequency.value = 164.81; // E3
      osc2.connect(gainNode);
      osc2.start();
    }

    if (audioCtx.state === 'suspended') {
      audioCtx.resume();
    }
    gainNode.gain.setTargetAtTime(0.035, audioCtx.currentTime, 0.12);
  }

  function syncPlayerUI() {
    const scrubber = document.getElementById('promo-scrubber');
    const timeLabel = document.getElementById('promo-time-label');
    const playBtn = document.getElementById('btn-promo-play');

    if (scrubber) scrubber.value = currentTime.toFixed(2);
    if (timeLabel) timeLabel.textContent = `${currentTime.toFixed(2)}s / ${TOTAL_DURATION.toFixed(2)}s`;
    if (playBtn) playBtn.textContent = isPlaying ? 'PAUSE' : 'PLAY';
  }

  function tick(ts) {
    if (!isPlaying) return;
    if (lastTimestamp === null) lastTimestamp = ts;
    const dt = (ts - lastTimestamp) / 1000;
    lastTimestamp = ts;

    currentTime += dt;
    if (currentTime > TOTAL_DURATION) {
      currentTime = 0;
    }

    window.renderPromoFrame(currentTime);
    syncPlayerUI();
    rafId = requestAnimationFrame(tick);
  }

  function startPlayback() {
    if (isPlaying) return;
    isPlaying = true;
    lastTimestamp = null;
    updateAudioState();
    syncPlayerUI();
    rafId = requestAnimationFrame(tick);
  }

  function pausePlayback() {
    isPlaying = false;
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    updateAudioState();
    syncPlayerUI();
  }

  function bindPlayerControls() {
    const playBtn = document.getElementById('btn-promo-play');
    const scrubber = document.getElementById('promo-scrubber');
    const audioBtn = document.getElementById('btn-promo-audio');
    const sceneChips = document.querySelectorAll('.scene-chip[data-start]');

    if (playBtn) {
      playBtn.addEventListener('click', () => {
        if (isPlaying) pausePlayback();
        else startPlayback();
      });
    }

    if (scrubber) {
      scrubber.min = '0';
      scrubber.max = String(TOTAL_DURATION);
      scrubber.step = '0.01';
      scrubber.addEventListener('input', (e) => {
        currentTime = clamp(parseFloat(e.target.value) || 0, 0, TOTAL_DURATION);
        window.renderPromoFrame(currentTime);
        syncPlayerUI();
      });
    }

    if (audioBtn) {
      audioBtn.addEventListener('click', () => {
        audioEnabled = !audioEnabled;
        audioBtn.textContent = audioEnabled ? 'AUDIO: ON' : 'AUDIO: OFF';
        updateAudioState();
      });
    }

    sceneChips.forEach((chip) => {
      chip.addEventListener('click', () => {
        const start = parseFloat(chip.getAttribute('data-start'));
        if (!Number.isNaN(start)) {
          currentTime = clamp(start, 0, TOTAL_DURATION);
          window.renderPromoFrame(currentTime);
          syncPlayerUI();
        }
      });
    });

    const params = new URLSearchParams(window.location.search);
    if (params.get('autorender') !== '1') {
      window.renderPromoFrame(0);
      startPlayback();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bindPlayerControls);
  } else {
    bindPlayerControls();
  }
})();