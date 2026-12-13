const CATEGORY_PALETTE = {
  SYS: {
    base: '#5A738E',
    rgb: [90, 115, 142],
    top: [132, 165, 192],
    left: [88, 122, 148],
    right: [64, 92, 116],
    stroke: '#1E2429'
  },
  UI: {
    base: '#589390',
    rgb: [88, 147, 144],
    top: [130, 190, 186],
    left: [86, 152, 148],
    right: [62, 114, 112],
    stroke: '#1B2524'
  },
  DAT: {
    base: '#C6A664',
    rgb: [198, 166, 100],
    top: [224, 196, 134],
    left: [196, 162, 96],
    right: [158, 128, 72],
    stroke: '#262119'
  },
  CFG: {
    base: '#C07A57',
    rgb: [192, 122, 87],
    top: [222, 158, 124],
    left: [192, 122, 87],
    right: [152, 92, 64],
    stroke: '#271D18'
  },
  INF: {
    base: '#A85D6E',
    rgb: [168, 93, 110],
    top: [204, 134, 150],
    left: [170, 95, 112],
    right: [132, 70, 84],
    stroke: '#261A1D'
  }
};

function rgba(rgb, alpha) {
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${Math.max(0, Math.min(1, alpha)).toFixed(3)})`;
}

function pointInPolygon(px, py, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].sx, yi = poly[i].sy;
    const xj = poly[j].sx, yj = poly[j].sy;
    const intersect = ((yi > py) !== (yj > py)) &&
      (px < (xj - xi) * (py - yi) / ((yj - yi) || 1e-6) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

function convexHull2D(points) {
  if (points.length <= 3) return points.slice();
  const pts = points.slice().sort((a, b) => a.sx === b.sx ? a.sy - b.sy : a.sx - b.sx);
  const cross = (o, a, b) => (a.sx - o.sx) * (b.sy - o.sy) - (a.sy - o.sy) * (b.sx - o.sx);
  const lower = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
      lower.pop();
    }
    lower.push(p);
  }
  const upper = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
      upper.pop();
    }
    upper.push(p);
  }
  upper.pop();
  lower.pop();
  return lower.concat(upper);
}

export class BlueprintRenderer {
  constructor(canvas, layout = null) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.layout = layout;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = 1200;
    this.height = 800;

    this.camera = {
      yaw: Math.PI * 0.23,
      pitch: 0.56,
      zoom: 1.0,
      panX: 0,
      panY: 42
    };

    this.state = {
      timelineRatio: 1.0,
      activeDistrict: null,
      activeCategory: null,
      showLinks: true,
      washMode: true,
      hoveredId: null,
      selectedId: null,
      pulsePhase: 0,
      livePlaying: false
    };

    this.projectedBuildings = [];
    this.resize();
  }

  setLayout(layout) {
    this.layout = layout;
    this.fitToView();
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = Math.max(320, rect.width || window.innerWidth);
    this.height = Math.max(240, rect.height || window.innerHeight);
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
  }

  setCamera(partial) {
    Object.assign(this.camera, partial);
    this.camera.pitch = Math.max(0.22, Math.min(1.18, this.camera.pitch));
    this.camera.zoom = Math.max(0.38, Math.min(3.4, this.camera.zoom));
  }

  getCamera() {
    return { ...this.camera };
  }

  fitToView() {
    if (!this.layout || !this.layout.bounds) return;
    const b = this.layout.bounds;
    const span = Math.max((b.maxX - b.minX) || 520, (b.maxZ - b.minZ) || 460);
    const minDim = Math.min(this.width, this.height);
    const idealZoom = (minDim * 0.98) / (span * 1.02);
    this.camera = {
      yaw: Math.PI * 0.235,
      pitch: 0.555,
      zoom: Math.max(0.65, Math.min(2.2, idealZoom)),
      panX: 0,
      panY: Math.round(this.height * 0.08)
    };
  }

  setState(partial) {
    Object.assign(this.state, partial);
  }

  project(x, y, z) {
    const { yaw, pitch, zoom, panX, panY } = this.camera;
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const cosP = Math.cos(pitch);
    const sinP = Math.sin(pitch);

    const rx = x * cosY - z * sinY;
    const rz = x * sinY + z * cosY;

    const sx = this.width * 0.5 + panX + rx * zoom;
    const sy = this.height * 0.52 + panY + (rz * sinP - y * cosP) * zoom;
    const depth = rz * cosP + y * sinP;

    return { sx, sy, depth };
  }

  boxVertices(cx, y0, cz, w, h, d) {
    const hw = w * 0.5;
    const hd = d * 0.5;
    const y1 = y0 + h;
    return [
      this.project(cx - hw, y0, cz - hd), // 0: back-left-bottom
      this.project(cx + hw, y0, cz - hd), // 1: back-right-bottom
      this.project(cx + hw, y0, cz + hd), // 2: front-right-bottom
      this.project(cx - hw, y0, cz + hd), // 3: front-left-bottom
      this.project(cx - hw, y1, cz - hd), // 4: back-left-top
      this.project(cx + hw, y1, cz - hd), // 5: back-right-top
      this.project(cx + hw, y1, cz + hd), // 6: front-right-top
      this.project(cx - hw, y1, cz + hd)  // 7: front-left-top
    ];
  }

  drawPoly(ctx, pts, fillStyle, strokeStyle, lineWidth = 0.85) {
    if (!pts || pts.length < 3) return;
    ctx.beginPath();
    ctx.moveTo(pts[0].sx, pts[0].sy);
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i].sx, pts[i].sy);
    }
    ctx.closePath();
    if (fillStyle) {
      ctx.fillStyle = fillStyle;
      ctx.fill();
    }
    if (strokeStyle && lineWidth > 0) {
      ctx.strokeStyle = strokeStyle;
      ctx.lineWidth = lineWidth;
      ctx.stroke();
    }
  }

  drawLine(ctx, p0, p1, strokeStyle, lineWidth = 0.8) {
    ctx.beginPath();
    ctx.moveTo(p0.sx, p0.sy);
    ctx.lineTo(p1.sx, p1.sy);
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }

  drawPrism(ctx, cx, y0, cz, w, h, d, pal, alphaScale, washMode, isHighlighted) {
    const v = this.boxVertices(cx, y0, cz, w, h, d);
    const faces = [
      { idx: [0, 1, 5, 4], tint: pal.left, alpha: 0.11 },  // North
      { idx: [1, 2, 6, 5], tint: pal.right, alpha: 0.24 }, // East
      { idx: [2, 3, 7, 6], tint: pal.left, alpha: 0.21 },  // South
      { idx: [3, 0, 4, 7], tint: pal.right, alpha: 0.14 }, // West
      { idx: [4, 5, 6, 7], tint: pal.top, alpha: 0.28 }    // Top
    ];

    for (const f of faces) {
      f.pts = f.idx.map(i => v[i]);
      f.depth = (f.pts[0].depth + f.pts[1].depth + f.pts[2].depth + f.pts[3].depth) * 0.25;
    }
    faces.sort((a, b) => a.depth - b.depth);

    const strokeAlpha = (isHighlighted ? 0.92 : 0.68) * alphaScale;
    const strokeColor = isHighlighted
      ? `rgba(22, 24, 23, ${strokeAlpha.toFixed(3)})`
      : `rgba(30, 32, 30, ${strokeAlpha.toFixed(3)})`;
    const lw = isHighlighted ? 1.25 : 0.78;

    // Back wireframe edges first
    for (let i = 0; i < 3; i++) {
      const f = faces[i];
      const fill = washMode
        ? rgba(f.tint, f.alpha * 0.68 * alphaScale)
        : rgba(pal.rgb, 0.035 * alphaScale);
      const backStroke = washMode
        ? `rgba(32, 34, 32, ${(0.32 * alphaScale).toFixed(3)})`
        : rgba(pal.rgb, (0.58 * alphaScale).toFixed(3));
      this.drawPoly(ctx, f.pts, fill, backStroke, washMode ? 0.55 : 0.72);
    }

    // Front faces with stronger architectural ink (or colored X-Ray structural wireframe)
    for (let i = 3; i < faces.length; i++) {
      const f = faces[i];
      const fill = washMode
        ? rgba(f.tint, (f.alpha + (isHighlighted ? 0.11 : 0)) * alphaScale)
        : rgba(pal.rgb, (isHighlighted ? 0.14 : 0.045) * alphaScale);
      const frontStroke = washMode
        ? strokeColor
        : (isHighlighted ? `rgba(190, 58, 42, ${(0.95 * alphaScale).toFixed(3)})` : rgba(pal.rgb, (0.88 * alphaScale).toFixed(3)));
      this.drawPoly(ctx, f.pts, fill, frontStroke, lw);
    }

    // In X-Ray mode (!washMode), draw internal diagonal structural cross-bracing core
    if (!washMode) {
      ctx.save();
      ctx.strokeStyle = rgba(pal.rgb, 0.42 * alphaScale);
      ctx.lineWidth = 0.55;
      ctx.setLineDash([2.5, 2.5]);
      this.drawLine(ctx, v[0], v[6], ctx.strokeStyle, 0.55);
      this.drawLine(ctx, v[1], v[7], ctx.strokeStyle, 0.55);
      ctx.restore();
    }

    return v;
  }

  drawFloorRings(ctx, cx, y0, cz, w, h, d, floors, alphaScale) {
    const count = Math.min(8, Math.max(1, floors));
    if (count <= 1 || h < 12) return;
    const hw = w * 0.5;
    const hd = d * 0.5;
    ctx.strokeStyle = `rgba(28, 32, 34, ${(0.28 * alphaScale).toFixed(3)})`;
    ctx.lineWidth = 0.5;

    for (let f = 1; f < count; f++) {
      const y = y0 + (h * f) / count;
      const r0 = this.project(cx - hw, y, cz - hd);
      const r1 = this.project(cx + hw, y, cz - hd);
      const r2 = this.project(cx + hw, y, cz + hd);
      const r3 = this.project(cx - hw, y, cz + hd);
      ctx.beginPath();
      ctx.moveTo(r0.sx, r0.sy);
      ctx.lineTo(r1.sx, r1.sy);
      ctx.lineTo(r2.sx, r2.sy);
      ctx.lineTo(r3.sx, r3.sy);
      ctx.closePath();
      ctx.stroke();
    }
  }

  drawVerticalMullions(ctx, cx, y0, cz, w, h, d, alphaScale) {
    const hw = w * 0.5;
    const hd = d * 0.5;
    ctx.strokeStyle = `rgba(28, 32, 34, ${(0.23 * alphaScale).toFixed(3)})`;
    ctx.lineWidth = 0.48;
    const y1 = y0 + h;

    // Center mullions on front-facing walls
    const m1b = this.project(cx, y0, cz + hd);
    const m1t = this.project(cx, y1, cz + hd);
    const m2b = this.project(cx + hw, y0, cz);
    const m2t = this.project(cx + hw, y1, cz);
    ctx.beginPath();
    ctx.moveTo(m1b.sx, m1b.sy);
    ctx.lineTo(m1t.sx, m1t.sy);
    ctx.moveTo(m2b.sx, m2b.sy);
    ctx.lineTo(m2t.sx, m2t.sy);
    ctx.stroke();
  }

  drawPyramidFrustum(ctx, cx, y0, cz, w0, d0, w1, d1, h, pal, alphaScale, washMode, isHighlighted, crossRibs = true) {
    const hw0 = w0 * 0.5, hd0 = d0 * 0.5;
    const hw1 = w1 * 0.5, hd1 = d1 * 0.5;
    const y1 = y0 + h;

    const b = [
      this.project(cx - hw0, y0, cz - hd0),
      this.project(cx + hw0, y0, cz - hd0),
      this.project(cx + hw0, y0, cz + hd0),
      this.project(cx - hw0, y0, cz + hd0)
    ];
    const t = [
      this.project(cx - hw1, y1, cz - hd1),
      this.project(cx + hw1, y1, cz - hd1),
      this.project(cx + hw1, y1, cz + hd1),
      this.project(cx - hw1, y1, cz + hd1)
    ];

    const sides = [
      { pts: [b[0], b[1], t[1], t[0]], tint: pal.left, alpha: 0.14 },
      { pts: [b[1], b[2], t[2], t[1]], tint: pal.right, alpha: 0.25 },
      { pts: [b[2], b[3], t[3], t[2]], tint: pal.left, alpha: 0.22 },
      { pts: [b[3], b[0], t[0], t[3]], tint: pal.right, alpha: 0.15 }
    ];
    if (w1 > 0.5 && d1 > 0.5) {
      sides.push({ pts: [t[0], t[1], t[2], t[3]], tint: pal.top, alpha: 0.28 });
    }

    for (const s of sides) {
      s.depth = s.pts.reduce((acc, p) => acc + p.depth, 0) / s.pts.length;
    }
    sides.sort((a, b2) => a.depth - b2.depth);

    const strokeMain = washMode
      ? `rgba(27, 29, 28, ${((isHighlighted ? 0.92 : 0.72) * alphaScale).toFixed(3)})`
      : (isHighlighted ? `rgba(190, 58, 42, ${(0.95 * alphaScale).toFixed(3)})` : rgba(pal.rgb, (0.86 * alphaScale).toFixed(3)));
    for (let i = 0; i < sides.length; i++) {
      const s = sides[i];
      const fill = washMode ? rgba(s.tint, s.alpha * alphaScale) : rgba(pal.rgb, 0.04 * alphaScale);
      this.drawPoly(ctx, s.pts, fill, strokeMain, isHighlighted ? 1.15 : 0.75);
    }

    if (crossRibs && h > 16) {
      const tiers = Math.min(4, Math.max(2, Math.floor(h / 18)));
      ctx.strokeStyle = `rgba(30, 32, 30, ${(0.34 * alphaScale).toFixed(3)})`;
      ctx.lineWidth = 0.52;
      for (let k = 1; k < tiers; k++) {
        const u = k / tiers;
        const wk = (w0 * (1 - u) + w1 * u) * 0.5;
        const dk = (d0 * (1 - u) + d1 * u) * 0.5;
        const yk = y0 + h * u;
        const r0 = this.project(cx - wk, yk, cz - dk);
        const r1 = this.project(cx + wk, yk, cz - dk);
        const r2 = this.project(cx + wk, yk, cz + dk);
        const r3 = this.project(cx - wk, yk, cz + dk);
        ctx.beginPath();
        ctx.moveTo(r0.sx, r0.sy);
        ctx.lineTo(r1.sx, r1.sy);
        ctx.lineTo(r2.sx, r2.sy);
        ctx.lineTo(r3.sx, r3.sy);
        ctx.closePath();
        ctx.stroke();
      }
    }

    return [...b, ...t];
  }

  drawGeodesicBeacon(ctx, cx, baseTopY, cz, radius, alphaScale, phase = 0) {
    const mastH = radius * 3.1;
    const centerY = baseTopY + mastH + radius * 0.85;

    // Slender lattice mast
    const mw = radius * 0.24;
    this.drawPyramidFrustum(
      ctx,
      cx,
      baseTopY,
      cz,
      mw * 1.4,
      mw * 1.4,
      mw * 0.65,
      mw * 0.65,
      mastH,
      CATEGORY_PALETTE.DAT,
      alphaScale,
      this.state.washMode,
      false,
      true
    );

    // Collar platform ring under the geodesic globe
    const collarY = baseTopY + mastH * 0.62;
    const collarR = radius * 1.15;
    const collarPts = [];
    for (let i = 0; i < 6; i++) {
      const ang = (i * Math.PI) / 3 + phase * 0.15;
      collarPts.push(this.project(cx + Math.cos(ang) * collarR, collarY, cz + Math.sin(ang) * collarR));
    }
    this.drawPoly(
      ctx,
      collarPts,
      this.state.washMode ? `rgba(198, 166, 100, ${(0.18 * alphaScale).toFixed(3)})` : null,
      `rgba(140, 82, 54, ${(0.75 * alphaScale).toFixed(3)})`,
      0.8
    );

    // Geodesic icosahedron / polyhedron wireframe globe
    const rings = [
      { yOff: -radius * 0.88, r: radius * 0.35, n: 6, rot: 0 },
      { yOff: -radius * 0.38, r: radius * 0.92, n: 6, rot: Math.PI / 6 },
      { yOff: radius * 0.38, r: radius * 0.92, n: 6, rot: 0 },
      { yOff: radius * 0.88, r: radius * 0.35, n: 6, rot: Math.PI / 6 }
    ];

    const ringProjected = rings.map(rg => {
      const arr = [];
      for (let i = 0; i < rg.n; i++) {
        const a = (i * Math.PI * 2) / rg.n + rg.rot + phase * 0.2;
        arr.push(this.project(cx + Math.cos(a) * rg.r, centerY + rg.yOff, cz + Math.sin(a) * rg.r));
      }
      return arr;
    });

    const bottomPole = this.project(cx, centerY - radius * 1.05, cz);
    const topPole = this.project(cx, centerY + radius * 1.05, cz);

    // Translucent warm golden inner glow
    const center2D = this.project(cx, centerY, cz);
    const screenR = radius * this.camera.zoom * 0.95;
    if (this.state.washMode && screenR > 3) {
      ctx.beginPath();
      ctx.arc(center2D.sx, center2D.sy, screenR, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(214, 184, 114, ${(0.24 * alphaScale).toFixed(3)})`;
      ctx.fill();
    }

    const wireStroke = `rgba(38, 34, 24, ${(0.82 * alphaScale).toFixed(3)})`;
    ctx.strokeStyle = wireStroke;
    ctx.lineWidth = 0.75;

    // Draw horizontal rings & triangulated struts
    for (let r = 0; r < ringProjected.length; r++) {
      const curr = ringProjected[r];
      this.drawPoly(ctx, curr, null, wireStroke, 0.72);
      if (r < ringProjected.length - 1) {
        const next = ringProjected[r + 1];
        for (let i = 0; i < curr.length; i++) {
          this.drawLine(ctx, curr[i], next[i], wireStroke, 0.65);
          this.drawLine(ctx, curr[i], next[(i + 1) % next.length], wireStroke, 0.55);
        }
      }
    }

    for (const p of ringProjected[0]) this.drawLine(ctx, bottomPole, p, wireStroke, 0.65);
    for (const p of ringProjected[ringProjected.length - 1]) this.drawLine(ctx, topPole, p, wireStroke, 0.65);

    return [bottomPole, topPole, ...ringProjected[1], ...ringProjected[2]];
  }

  drawBuilding(ctx, b, alphaScale, isHighlighted) {
    const pal = CATEGORY_PALETTE[b.category] || CATEGORY_PALETTE.SYS;
    const wash = this.state.washMode;
    const cx = b.x;
    const cz = b.z;
    const w = b.w;
    const d = b.d;
    const formHScale = b.form === 'pavilion' ? 0.48 : (b.form === 'spire' ? 0.68 : 1.0);
    const h = b.h * formHScale * b._animScale;
    const hullPts = [];

    if (b.form === 'tower') {
      // Multi-tiered stepped architectural glass tower
      const h1 = h * 0.62;
      const h2 = h * 0.25;
      const h3 = h * 0.13;
      const v1 = this.drawPrism(ctx, cx, 0, cz, w, h1, d, pal, alphaScale, wash, isHighlighted);
      this.drawFloorRings(ctx, cx, 0, cz, w, h1, d, Math.max(2, b.floors - 2), alphaScale);
      this.drawVerticalMullions(ctx, cx, 0, cz, w, h1, d, alphaScale);

      const v2 = this.drawPrism(ctx, cx, h1, cz, w * 0.74, h2, d * 0.74, pal, alphaScale, wash, isHighlighted);
      this.drawFloorRings(ctx, cx, h1, cz, w * 0.74, h2, d * 0.74, 2, alphaScale);

      const v3 = this.drawPrism(ctx, cx, h1 + h2, cz, w * 0.46, h3, d * 0.46, pal, alphaScale, wash, isHighlighted);
      hullPts.push(...v1, ...v2, ...v3);

      // Spire antenna
      const antBase = this.project(cx, h, cz);
      const antTop = this.project(cx, h + Math.min(26, h * 0.18), cz);
      this.drawLine(ctx, antBase, antTop, `rgba(165, 58, 48, ${(0.78 * alphaScale).toFixed(3)})`, 0.85);
      hullPts.push(antTop);
    } else if (b.form === 'spire') {
      // Podium + tall faceted pyramid spire with horizontal structural bracing
      const podiumH = h * 0.26;
      const spireH = h * 0.74;
      const v1 = this.drawPrism(ctx, cx, 0, cz, w, podiumH, d, pal, alphaScale, wash, isHighlighted);
      this.drawFloorRings(ctx, cx, 0, cz, w, podiumH, d, 2, alphaScale);
      const v2 = this.drawPyramidFrustum(
        ctx,
        cx,
        podiumH,
        cz,
        w * 0.88,
        d * 0.88,
        w * 0.08,
        d * 0.08,
        spireH,
        pal,
        alphaScale,
        wash,
        isHighlighted,
        true
      );
      hullPts.push(...v1, ...v2);
    } else if (b.form === 'monolith') {
      // Tapered / chamfered pyramid-topped glass prism (characteristic of ZED crates & core modules)
      const bodyH = h * 0.56;
      const capH = h * 0.44;
      const v1 = this.drawPrism(ctx, cx, 0, cz, w, bodyH, d, pal, alphaScale, wash, isHighlighted);
      this.drawFloorRings(ctx, cx, 0, cz, w, bodyH, d, Math.max(2, Math.floor(b.floors * 0.6)), alphaScale);
      this.drawVerticalMullions(ctx, cx, 0, cz, w, bodyH, d, alphaScale);
      const v2 = this.drawPyramidFrustum(
        ctx,
        cx,
        bodyH,
        cz,
        w,
        d,
        w * 0.34,
        d * 0.34,
        capH,
        pal,
        alphaScale,
        wash,
        isHighlighted,
        true
      );
      hullPts.push(...v1, ...v2);
    } else if (b.form === 'pavilion') {
      // Low courtyard / temple-roof pavilion for config/docs/assets/evals
      const baseH = h * 0.54;
      const roofH = h * 0.46;
      const v1 = this.drawPrism(ctx, cx, 0, cz, w, baseH, d, pal, alphaScale, wash, isHighlighted);
      // Overhanging hipped roof
      const v2 = this.drawPyramidFrustum(
        ctx,
        cx,
        baseH,
        cz,
        w * 1.12,
        d * 1.12,
        w * 0.42,
        d * 0.22,
        roofH,
        CATEGORY_PALETTE[b.category === 'UI' ? 'UI' : 'CFG'],
        alphaScale,
        wash,
        isHighlighted,
        false
      );
      hullPts.push(...v1, ...v2);
    } else {
      // Crisp architectural glass block with internal floor slabs and vertical mullions
      const v1 = this.drawPrism(ctx, cx, 0, cz, w, h, d, pal, alphaScale, wash, isHighlighted);
      this.drawFloorRings(ctx, cx, 0, cz, w, h, d, b.floors || 3, alphaScale);
      this.drawVerticalMullions(ctx, cx, 0, cz, w, h, d, alphaScale);
      hullPts.push(...v1);
    }

    if (b.hasBeacon) {
      const beaconPts = this.drawGeodesicBeacon(
        ctx,
        cx,
        h,
        cz,
        Math.max(12, Math.min(22, Math.max(w, d) * 0.62)),
        alphaScale,
        this.state.pulsePhase
      );
      hullPts.push(...beaconPts);
    }

    return convexHull2D(hullPts);
  }

  drawGroundAndDistricts(ctx) {
    if (!this.layout) return;
    const { districts, bounds } = this.layout;
    const pad = 26;
    const minX = bounds.minX - pad;
    const maxX = bounds.maxX + pad;
    const minZ = bounds.minZ - pad;
    const maxZ = bounds.maxZ + pad;

    // Master outer plinth slab
    const outerTop = [
      this.project(minX, 0, minZ),
      this.project(maxX, 0, minZ),
      this.project(maxX, 0, maxZ),
      this.project(minX, 0, maxZ)
    ];
    const slabThickness = 6;
    const outerBot = [
      this.project(minX, -slabThickness, minZ),
      this.project(maxX, -slabThickness, minZ),
      this.project(maxX, -slabThickness, maxZ),
      this.project(minX, -slabThickness, maxZ)
    ];

    // Draw plinth skirt edges
    this.drawPoly(
      ctx,
      [outerTop[1], outerTop[2], outerBot[2], outerBot[1]],
      'rgba(210, 204, 192, 0.65)',
      'rgba(60, 58, 52, 0.45)',
      0.8
    );
    this.drawPoly(
      ctx,
      [outerTop[2], outerTop[3], outerBot[3], outerBot[2]],
      'rgba(196, 190, 178, 0.65)',
      'rgba(60, 58, 52, 0.45)',
      0.8
    );
    this.drawPoly(
ctx,
      [outerTop[3], outerTop[0], outerBot[0], outerBot[3]],
      'rgba(196, 190, 178, 0.65)',
      'rgba(60, 58, 52, 0.45)',
      0.8
    );
    this.drawPoly(
      ctx,
      [outerTop[0], outerTop[1], outerBot[1], outerBot[0]],
      'rgba(210, 204, 192, 0.65)',
      'rgba(60, 58, 52, 0.45)',
      0.8
    );

    // Master plinth top face
    this.drawPoly(
      ctx,
      outerTop,
      'rgba(235, 231, 222, 0.72)',
      'rgba(55, 53, 48, 0.55)',
      1.1
    );

    // Subtle architectural street grid lines on master plinth
const gridStep = 40;
    ctx.save();
    ctx.strokeStyle = 'rgba(130, 126, 118, 0.16)';
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    for (let x = Math.ceil(minX / gridStep) * gridStep; x <= maxX; x += gridStep) {
      const p0 = this.project(x, 0, minZ);
      const p1 = this.project(x, 0, maxZ);
      ctx.moveTo(p0.sx, p0.sy);
      ctx.lineTo(p1.sx, p1.sy);
    }
    for (let z = Math.ceil(minZ / gridStep) * gridStep; z <= maxZ; z += gridStep) {
      const p0 = this.project(minX, 0, z);
      const p1 = this.project(maxX, 0, z);
      ctx.moveTo(p0.sx, p0.sy);
      ctx.lineTo(p1.sx, p1.sy);
    }
    ctx.stroke();

    // Subtle border ticks along outer plinth perimeter
    const tickStep = 80;
    const tickLen = 5;
    ctx.strokeStyle = 'rgba(70, 68, 62, 0.42)';
    ctx.lineWidth = 0.75;
    ctx.beginPath();
    for (let x = Math.ceil(minX / tickStep) * tickStep; x <= maxX; x += tickStep) {
      const a0 = this.project(x, 0, minZ);
      const a1 = this.project(x, 0, minZ - tickLen);
      ctx.moveTo(a0.sx, a0.sy);
      ctx.lineTo(a1.sx, a1.sy);

      const b0 = this.project(x, 0, maxZ);
      const b1 = this.project(x, 0, maxZ + tickLen);
      ctx.moveTo(b0.sx, b0.sy);
      ctx.lineTo(b1.sx, b1.sy);
    }
    for (let z = Math.ceil(minZ / tickStep) * tickStep; z <= maxZ; z += tickStep) {
      const a0 = this.project(minX, 0, z);
      const a1 = this.project(minX - tickLen, 0, z);
      ctx.moveTo(a0.sx, a0.sy);
      ctx.lineTo(a1.sx, a1.sy);

      const b0 = this.project(maxX, 0, z);
      const b1 = this.project(maxX + tickLen, 0, z);
      ctx.moveTo(b0.sx, b0.sy);
      ctx.lineTo(b1.sx, b1.sy);
    }
    ctx.stroke();
    ctx.restore();

    // Draw individual district plinths centered at (d.x, d.z)
    const activeDistrict = this.state.activeDistrict;
    const activeCat = this.state.activeCategory;
    for (const d of districts) {
      const isCatDimmed = activeCat && activeCat !== 'ALL' && d.category !== activeCat;
      const isDistrictHighlighted = activeDistrict && activeDistrict !== 'ALL' && d.id === activeDistrict;
      const alpha = isCatDimmed ? 0.25 : 0.88;
      const pal = CATEGORY_PALETTE[d.category] || CATEGORY_PALETTE.SYS;

      const hw = d.w * 0.5;
      const hd = d.d * 0.5;
      const x0 = d.x - hw;
      const x1 = d.x + hw;
      const z0 = d.z - hd;
      const z1 = d.z + hd;

      const d0 = this.project(x0, 1.5, z0);
      const d1 = this.project(x1, 1.5, z0);
      const d2 = this.project(x1, 1.5, z1);
      const d3 = this.project(x0, 1.5, z1);

      const fillCol = this.state.washMode
        ? rgba(pal.top, (isDistrictHighlighted ? 0.22 : 0.11) * alpha)
        : `rgba(242, 239, 232, ${(0.55 * alpha).toFixed(3)})`;
      const strokeCol = isCatDimmed
        ? 'rgba(90, 88, 82, 0.22)'
        : isDistrictHighlighted
          ? rgba(pal.rgb, 0.88)
          : rgba(pal.rgb, 0.52);

      this.drawPoly(
        ctx,
        [d0, d1, d2, d3],
        fillCol,
        strokeCol,
        isCatDimmed ? 0.7 : isDistrictHighlighted ? 1.65 : 1.15
      );

      // Inner architectural inset hairline
      const inset = 4;
      if (d.w > inset * 2 && d.d > inset * 2) {
        const i0 = this.project(x0 + inset, 1.5, z0 + inset);
        const i1 = this.project(x1 - inset, 1.5, z0 + inset);
        const i2 = this.project(x1 - inset, 1.5, z1 - inset);
        const i3 = this.project(x0 + inset, 1.5, z1 - inset);
        ctx.save();
        ctx.setLineDash([3, 3]);
        this.drawPoly(
          ctx,
          [i0, i1, i2, i3],
          null,
          `rgba(70, 68, 62, ${(0.24 * alpha).toFixed(3)})`,
          0.6
        );
        ctx.restore();
      }

      // District corner registration crosshairs
      const cSize = 3.5;
      ctx.save();
      ctx.strokeStyle = `rgba(45, 44, 40, ${(0.48 * alpha).toFixed(3)})`;
      ctx.lineWidth = 0.8;
      for (const pt of [d0, d1, d2, d3]) {
        ctx.beginPath();
        ctx.moveTo(pt.sx - cSize, pt.sy);
        ctx.lineTo(pt.sx + cSize, pt.sy);
        ctx.moveTo(pt.sx, pt.sy - cSize);
        ctx.lineTo(pt.sx, pt.sy + cSize);
        ctx.stroke();
      }

      // Uppercase district label along front-most edge
      const lx = x0 + 4;
      const lz = z1 + 4.5;
      const labelAnchor = this.project(lx, 2.0, lz);
      ctx.font = `600 ${Math.max(9, Math.round(10 * Math.sqrt(this.camera.zoom)))}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      const labelText = (d.label || d.id || '').toUpperCase();
      ctx.strokeStyle = `rgba(245, 242, 235, ${(0.92 * alpha).toFixed(3)})`;
      ctx.lineWidth = 3.2;
      ctx.lineJoin = 'round';
      ctx.strokeText(labelText, labelAnchor.sx, labelAnchor.sy);
      ctx.fillStyle = `rgba(38, 36, 33, ${(0.88 * alpha).toFixed(3)})`;
      ctx.fillText(labelText, labelAnchor.sx, labelAnchor.sy);
      ctx.restore();
    }
  }

  getBuildingScale(b) {
    const ratio = this.state.timelineRatio ?? 1;
    const intro = b.introStep ?? 0;
    if (ratio < intro) return 0;
    if (ratio >= 1) return 1;
    const span = Math.max(0.08, 1 - intro);
    const t = Math.max(0, Math.min(1, (ratio - intro) / span));
    return 0.25 + 0.75 * (1 - Math.pow(1 - t, 3));
  }

  drawConduits(ctx) {
    if (!this.layout || !this.state.showLinks) return;
    const { links, buildingMap } = this.layout;
    if (!links || !links.length) return;

    const focusId = this.state.selectedId || this.state.hoveredId;
    const activeCat = this.state.activeCategory;

    ctx.save();
    for (const link of links) {
      if (link.kind && link.kind !== 'conduit') continue;
      const fromB = link.fromB || (buildingMap && buildingMap.get(link.from));
      const toB = link.toB || (buildingMap && buildingMap.get(link.to));
      if (!fromB || !toB) continue;

      if (this.getBuildingScale(fromB) <= 0.01 || this.getBuildingScale(toB) <= 0.01) {
        continue;
      }

      const isConnected = focusId && (link.from === focusId || link.to === focusId);
      const isCatDimmed =
        activeCat &&
        activeCat !== 'ALL' &&
        fromB.category !== activeCat &&
        toB.category !== activeCat;
      const isDimmed = (focusId && !isConnected) || isCatDimmed;
      const crossDistrict = fromB.district !== toB.district;

      const path =
        link.conduitPath && link.conduitPath.length >= 2
          ? link.conduitPath
          : [
              { x: fromB.x, z: fromB.z },
              { x: toB.x, z: fromB.z },
              { x: toB.x, z: toB.z }
            ];

      const projPts = path.map(pt => this.project(pt.x, 1.6, pt.z));

      ctx.beginPath();
      ctx.moveTo(projPts[0].sx, projPts[0].sy);
      for (let i = 1; i < projPts.length; i++) {
        ctx.lineTo(projPts[i].sx, projPts[i].sy);
      }

      if (isConnected) {
        ctx.setLineDash([4, 3]);
        ctx.strokeStyle = crossDistrict
          ? 'rgba(184, 74, 57, 0.72)'
          : 'rgba(59, 110, 140, 0.72)';
        ctx.lineWidth = 1.4;
      } else {
        ctx.setLineDash([2, 4]);
        ctx.strokeStyle = isDimmed
          ? 'rgba(90, 88, 82, 0.10)'
          : 'rgba(90, 88, 82, 0.30)';
        ctx.lineWidth = 0.85;
      }
      ctx.stroke();

      // Draw junction dots at bends
      if (!isDimmed) {
        ctx.fillStyle = isConnected
          ? crossDistrict
            ? 'rgba(184, 74, 57, 0.85)'
            : 'rgba(59, 110, 140, 0.85)'
          : 'rgba(80, 78, 72, 0.35)';
        for (let i = 1; i < projPts.length - 1; i++) {
          ctx.beginPath();
          ctx.arc(projPts[i].sx, projPts[i].sy, isConnected ? 2.1 : 1.4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    ctx.restore();
  }

  drawViaducts(ctx) {
    if (!this.layout || !this.state.showLinks) return;
    const { links, buildingMap } = this.layout;
    if (!links || !links.length) return;

    const focusId = this.state.selectedId || this.state.hoveredId;
    const activeCategory = this.state.activeCategory;
    const ratio = this.state.timelineRatio;

    ctx.save();
    for (let idx = 0; idx < links.length; idx++) {
      const link = links[idx];
      if (link.kind && link.kind !== 'viaduct') continue;
      const fromB = link.fromB || (buildingMap && buildingMap.get(link.from));
      const toB = link.toB || (buildingMap && buildingMap.get(link.to));
      if (!fromB || !toB) continue;

      const fScale = this.getBuildingScale(fromB);
      const tScale = this.getBuildingScale(toB);
      if (fScale <= 0.05 || tScale <= 0.05) continue;

      const isConnected = focusId && (link.from === focusId || link.to === focusId);

      let filterDimmed = false;
      if (activeCategory && activeCategory !== 'ALL') {
        if (fromB.category !== activeCategory && toB.category !== activeCategory) {
          filterDimmed = true;
        }
      }

      const isDimmed = (focusId && !isConnected) || filterDimmed;
      const crossDistrict = fromB.district !== toB.district;

      const h1 = fromB.h * fScale;
      const h2 = toB.h * tScale;

      const dx = toB.x - fromB.x;
      const dz = toB.z - fromB.z;
      const dist = Math.hypot(dx, dz);
      const arcLift = Math.max(26, Math.min(115, dist * 0.28));
      const midX = (fromB.x + toB.x) * 0.5;
      const midZ = (fromB.z + toB.z) * 0.5;
      const midY = Math.max(h1, h2) + arcLift;

      const pStart = this.project(fromB.x, h1, fromB.z);
      const pCtrl = this.project(midX, midY, midZ);
      const pEnd = this.project(toB.x, h2, toB.z);

      const baseRGB = crossDistrict ? [184, 74, 57] : [59, 110, 140];
      const alpha = isConnected ? 0.92 : isDimmed ? 0.11 : 0.48;

      // Subtle vertical drop-line at midpoint when highlighted
      if (isConnected) {
        const pMidGround = this.project(midX, 0, midZ);
        const pApex = {
          sx: 0.25 * pStart.sx + 0.5 * pCtrl.sx + 0.25 * pEnd.sx,
          sy: 0.25 * pStart.sy + 0.5 * pCtrl.sy + 0.25 * pEnd.sy
        };
        ctx.save();
        ctx.setLineDash([2, 3]);
        ctx.strokeStyle = rgba(baseRGB, 0.35);
        ctx.lineWidth = 0.75;
        ctx.beginPath();
        ctx.moveTo(pApex.sx, pApex.sy);
        ctx.lineTo(pMidGround.sx, pMidGround.sy);
        ctx.stroke();
        ctx.restore();
      }

      // Parabolic Bezier Viaduct Arc
      ctx.beginPath();
      ctx.moveTo(pStart.sx, pStart.sy);
      ctx.quadraticCurveTo(pCtrl.sx, pCtrl.sy, pEnd.sx, pEnd.sy);
      ctx.strokeStyle = rgba(baseRGB, alpha);
      ctx.lineWidth = isConnected ? 1.85 : isDimmed ? 0.7 : 1.15;
      ctx.stroke();

      // Anchor rings on roofs
      if (!isDimmed) {
        ctx.fillStyle = rgba(baseRGB, isConnected ? 0.95 : 0.65);
        for (const pt of [pStart, pEnd]) {
          ctx.beginPath();
          ctx.arc(pt.sx, pt.sy, isConnected ? 2.6 : 1.7, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Animated directional pulse dot along quadratic Bezier curve
      if (!isDimmed && ratio > 0) {
        const t = (this.state.pulsePhase * 0.65 + idx * 0.17) % 1;
        const invT = 1 - t;
        const px = invT * invT * pStart.sx + 2 * invT * t * pCtrl.sx + t * t * pEnd.sx;
        const py = invT * invT * pStart.sy + 2 * invT * t * pCtrl.sy + t * t * pEnd.sy;

        ctx.beginPath();
        ctx.arc(px, py, isConnected ? 3.1 : 2.1, 0, Math.PI * 2);
        ctx.fillStyle = isConnected ? '#FAF6EE' : rgba(baseRGB, 0.9);
        ctx.fill();
        if (isConnected) {
          ctx.lineWidth = 1.2;
          ctx.strokeStyle = rgba(baseRGB, 0.98);
          ctx.stroke();
        }
      }
    }
    ctx.restore();
  }

  render() {
    const ctx = this.ctx;
    if (!ctx) return;

    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);
    ctx.fillStyle = '#F5F2EB';
    ctx.fillRect(0, 0, this.width, this.height);

    if (!this.layout) {
      ctx.restore();
      return;
    }

    // 1. Ground plinth & district plates
    this.drawGroundAndDistricts(ctx);

    // 2. Ground-level utility conduits
    this.drawConduits(ctx);

    // Build connected set if a building is selected
    const selectedId = this.state.selectedId;
    const hoveredId = this.state.hoveredId;
    const activeCat = this.state.activeCategory;
    const connectedIds = new Set();
    if (selectedId && this.layout.links) {
      connectedIds.add(selectedId);
      for (const link of this.layout.links) {
        if (link.from === selectedId) connectedIds.add(link.to);
        if (link.to === selectedId) connectedIds.add(link.from);
      }
    }

    // 3. Depth-sort buildings back-to-front by projected centroid
    const buildings = this.layout.buildings || [];
    const sorted = buildings
      .map(b => {
        const scale = this.getBuildingScale(b);
        b._animScale = scale;
        const center = this.project(b.x, (b.h * scale) * 0.5, b.z);
        return { b, depth: center.depth, scale };
      })
      .sort((a, b) => a.depth - b.depth);

    const hitHulls = [];
    for (const item of sorted) {
      if (item.scale <= 0.01) continue;
      const b = item.b;
      const isHighlighted = b.id === selectedId || b.id === hoveredId;

      let alphaScale = 1.0;
      if (activeCat && activeCat !== 'ALL' && b.category !== activeCat) {
        alphaScale = 0.16;
      } else if (selectedId && !connectedIds.has(b.id)) {
        alphaScale = 0.25;
      }

      const hull = this.drawBuilding(ctx, b, alphaScale, isHighlighted);
      if (hull && hull.length >= 3) {
        hitHulls.push({ building: b, hull });
      }
    }

    // Store front-to-back order for accurate picking
    this._hitHulls = hitHulls.reverse();

    // 4. Elevated dependency viaduct arcs on top
    this.drawViaducts(ctx);

    ctx.restore();
  }

  hitTest(clientX, clientY) {
    if (!this._hitHulls || !this._hitHulls.length) return null;
    const rect = this.canvas.getBoundingClientRect();
    const px = clientX - rect.left;
    const py = clientY - rect.top;

    for (let i = 0; i < this._hitHulls.length; i++) {
      const { building, hull } = this._hitHulls[i];
      if (pointInPolygon(px, py, hull)) {
        return building;
      }
    }
    return null;
  }
}
