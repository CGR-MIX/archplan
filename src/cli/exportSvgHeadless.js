import { computeCityLayout } from '../layout.js';

const PALETTE = {
  paper: '#F2EFE9',
  paperDeep: '#EAE5DC',
  borderOuter: '#2B303A',
  borderInner: '#CEC9BD',
  gridMinor: '#E3DEC8',
  gridMajor: '#D5CFC2',
  inkPrimary: '#242933',
  inkSecondary: '#525866',
  inkMuted: '#7E8491',
  viaductCross: '#9E4733',
  viaductIntra: '#3E6B89',
  conduit: '#7C8594',
  categories: {
    SYS: { base: '#5A738E', top: '#809BB8', left: '#66819E', right: '#495F78', stroke: '#2F4054' },
    UI:  { base: '#589390', top: '#7EB8B5', left: '#64A3A0', right: '#457875', stroke: '#2B5250' },
    DAT: { base: '#C6A664', top: '#DEC285', left: '#D1B372', right: '#A6884B', stroke: '#6E582C' },
    CFG: { base: '#C07A57', top: '#D99877', left: '#CC8764', right: '#9E6040', stroke: '#693B24' },
    INF: { base: '#A85D6E', top: '#C47B8C', left: '#B56A7B', right: '#8A4756', stroke: '#5C2A36' },
  }
};

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmt(n) {
  return Number(n).toFixed(2);
}

export function generateA1Svg(archData, options = {}) {
  const layout = computeCityLayout(archData);
  const meta = archData?.meta || {};

  const W = 1682;
  const H = 1188;
  const vpX = 82;
  const vpY = 112;
  const vpW = 1548;
  const vpH = 920;

  const yaw = options.yaw ?? Math.PI * 0.235;
  const pitch = options.pitch ?? 0.555;

  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const sinP = Math.sin(pitch);
  const cosP = Math.cos(pitch);

  // Raw unscaled projection relative to layout center
  const cx = layout.bounds ? (layout.bounds.minX + layout.bounds.maxX) / 2 : 0;
  const cz = layout.bounds ? (layout.bounds.minZ + layout.bounds.maxZ) / 2 : 0;

  function rawProject(wx, wy, wz) {
    const dx = wx - cx;
    const dz = wz - cz;
    const rx = dx * cosY - dz * sinY;
    const rz = dx * sinY + dz * cosY;
    const sx = rx;
    const sy = rz * sinP - wy * cosP;
    const depth = rz * cosP + wy * sinP;
    return { sx, sy, depth };
  }

  // Compute bounding box of the city in raw projected space to auto-fit zoom
  let minSX = Infinity, maxSX = -Infinity;
  let minSY = Infinity, maxSY = -Infinity;

  const samplePoints = [];
  for (const d of layout.districts || []) {
    const x0 = d.x - d.w / 2;
    const x1 = d.x + d.w / 2;
    const z0 = d.z - d.d / 2;
    const z1 = d.z + d.d / 2;
    samplePoints.push([x0, 0, z0]);
    samplePoints.push([x1, 0, z0]);
    samplePoints.push([x1, 0, z1]);
    samplePoints.push([x0, 0, z1]);
  }
  for (const b of layout.buildings || []) {
    const hw = b.w / 2;
    const hd = b.d / 2;
    const topY = b.h + (b.spireHeight || 16);
    samplePoints.push([b.x - hw, 0, b.z - hd]);
    samplePoints.push([b.x + hw, 0, b.z + hd]);
    samplePoints.push([b.x - hw, topY, b.z - hd]);
    samplePoints.push([b.x + hw, topY, b.z + hd]);
  }

  if (samplePoints.length === 0) {
    samplePoints.push([-100, 0, -100], [100, 80, 100]);
  }

  for (const [wx, wy, wz] of samplePoints) {
    const p = rawProject(wx, wy, wz);
    if (p.sx < minSX) minSX = p.sx;
    if (p.sx > maxSX) maxSX = p.sx;
    if (p.sy < minSY) minSY = p.sy;
    if (p.sy > maxSY) maxSY = p.sy;
  }

  const spanX = Math.max(1, maxSX - minSX);
  const spanY = Math.max(1, maxSY - minSY);
  const padFactor = 0.84;
  const zoom = options.zoom ?? Math.min((vpW * padFactor) / spanX, (vpH * padFactor) / spanY);

  const midSX = (minSX + maxSX) / 2;
  const midSY = (minSY + maxSY) / 2;
  const originX = vpX + vpW / 2 - midSX * zoom;
  const originY = vpY + vpH / 2 - midSY * zoom;

  function project(wx, wy, wz) {
    const r = rawProject(wx, wy, wz);
    return {
      x: originX + r.sx * zoom,
      y: originY + r.sy * zoom,
      depth: r.depth,
    };
  }

  function polyPoints(pts) {
    return pts.map((p) => `${fmt(p.x)},${fmt(p.y)}`).join(' ');
  }

  const svg = [];
  svg.push(`<?xml version="1.0" encoding="UTF-8"?>`);
  svg.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="'JetBrains Mono', 'SF Mono', 'Courier New', monospace">`
  );

  // Defs: ClipPath, Patterns, Filters
  svg.push(`<defs>`);
  svg.push(`  <clipPath id="vpClip"><rect x="${vpX}" y="${vpY}" width="${vpW}" height="${vpH}" /></clipPath>`);
  svg.push(`  <pattern id="draftGrid" width="32" height="32" patternUnits="userSpaceOnUse">`);
  svg.push(`    <path d="M 32 0 L 0 0 0 32" fill="none" stroke="${PALETTE.gridMinor}" stroke-width="0.6" />`);
  svg.push(`  </pattern>`);
  svg.push(`  <pattern id="draftGridMajor" width="160" height="160" patternUnits="userSpaceOnUse">`);
  svg.push(`    <rect width="160" height="160" fill="url(#draftGrid)" />`);
  svg.push(`    <path d="M 160 0 L 0 0 0 160" fill="none" stroke="${PALETTE.gridMajor}" stroke-width="1.1" />`);
  svg.push(`  </pattern>`);
  svg.push(`</defs>`);

  // 1. Archival Rag Paper Background & Double Drafting Borders
  svg.push(`<rect x="0" y="0" width="${W}" height="${H}" fill="${PALETTE.paper}" />`);
  svg.push(`<rect x="20" y="20" width="${W - 40}" height="${H - 40}" fill="none" stroke="${PALETTE.borderOuter}" stroke-width="2.2" />`);
  svg.push(`<rect x="28" y="28" width="${W - 56}" height="${H - 56}" fill="none" stroke="${PALETTE.borderInner}" stroke-width="1.2" />`);

  // 4 Corner Crop / Registration Marks
  const crops = [
    `M 8 20 L 32 20 M 20 8 L 20 32`,
    `M ${W - 32} 20 L ${W - 8} 20 M ${W - 20} 8 L ${W - 20} 32`,
    `M 8 ${H - 20} L 32 ${H - 20} M 20 ${H - 32} L 20 ${H - 8}`,
    `M ${W - 32} ${H - 20} L ${W - 8} ${H - 20} M ${W - 20} ${H - 32} L ${W - 20} ${H - 8}`,
  ];
  svg.push(`<g stroke="${PALETTE.borderOuter}" stroke-width="1.2" fill="none">`);
  for (const c of crops) svg.push(`  <path d="${c}" />`);
  svg.push(`</g>`);

  // 2. Top Header Bar
  const projectTitle = (meta.project || 'ARCHITECTURAL SYSTEM BLUEPRINT').toUpperCase();
  const dwgId = meta.projectNumber || 'ARC-2025-A1';
  const totalBuildings = (layout.buildings || []).length;
  const totalDistricts = (layout.districts || []).length;
  const totalLinks = (layout.links || []).length;
  const subtitleStats = `${totalDistricts} DISTRICTS · ${totalBuildings} MODULES · ${totalLinks} CONDUITS & VIADUCTS`;

  svg.push(`<g id="headerBar">`);
  svg.push(`  <rect x="28" y="28" width="${W - 56}" height="72" fill="${PALETTE.paperDeep}" stroke="${PALETTE.borderInner}" stroke-width="1" />`);
  svg.push(`  <text x="48" y="60" font-size="20" font-weight="700" fill="${PALETTE.inkPrimary}" letter-spacing="1.5">${esc(projectTitle)}</text>`);
  svg.push(`  <text x="48" y="82" font-size="11" fill="${PALETTE.inkSecondary}" letter-spacing="0.8">${esc(subtitleStats)}</text>`);

  // 5-Category Legend in Header
  const cats = [
    ['SYS', '#5A738E'],
    ['UI', '#589390'],
    ['DAT', '#C6A664'],
    ['CFG', '#C07A57'],
    ['INF', '#A85D6E'],
  ];
  let legX = 820;
  for (const [code, color] of cats) {
    svg.push(`  <rect x="${legX}" y="52" width="16" height="16" fill="${color}" stroke="${PALETTE.inkPrimary}" stroke-width="0.8" />`);
    svg.push(`  <text x="${legX + 22}" y="64" font-size="11" font-weight="600" fill="${PALETTE.inkPrimary}">${code}</text>`);
    legX += 76;
  }

  // DWG ID badge on right of Header
  svg.push(`  <line x1="1260" y1="28" x2="1260" y2="100" stroke="${PALETTE.borderInner}" stroke-width="1" />`);
  svg.push(`  <text x="1280" y="54" font-size="10" fill="${PALETTE.inkMuted}" letter-spacing="1">DWG ID</text>`);
  svg.push(`  <text x="1280" y="78" font-size="16" font-weight="700" fill="${PALETTE.inkPrimary}" letter-spacing="1">${esc(dwgId)}</text>`);

  // Compass Rose N in Header right corner
  const compX = 1585;
  const compY = 64;
  svg.push(`  <g transform="translate(${compX},${compY})">`);
  svg.push(`    <circle cx="0" cy="0" r="20" fill="none" stroke="${PALETTE.inkPrimary}" stroke-width="1" />`);
  svg.push(`    <polygon points="0,-18 5,4 0,0 -5,4" fill="${PALETTE.inkPrimary}" />`);
  svg.push(`    <text x="0" y="-22" text-anchor="middle" font-size="10" font-weight="700" fill="${PALETTE.inkPrimary}">N</text>`);
  svg.push(`  </g>`);
  svg.push(`</g>`);

  // 3. Viewport Frame & Background Grid
  svg.push(`<rect x="${vpX}" y="${vpY}" width="${vpW}" height="${vpH}" fill="url(#draftGridMajor)" stroke="${PALETTE.borderInner}" stroke-width="1.2" />`);

  // 4. Clipped Isometric Scene
  svg.push(`<g clip-path="url(#vpClip)">`);

  // 4a. District Plinth Polygons & Front-Edge Uppercase Labels
  const districtsSorted = [...(layout.districts || [])].sort((a, b) => {
    const pa = project(a.x, 0, a.z);
    const pb = project(b.x, 0, b.z);
    return pa.depth - pb.depth;
  });

  svg.push(`  <g id="districts">`);
  for (const d of districtsSorted) {
    const pH = 5;
    const x0 = d.x - d.w / 2;
    const x1 = d.x + d.w / 2;
    const z0 = d.z - d.d / 2;
    const z1 = d.z + d.d / 2;

    const c0Top = project(x0, 0, z0);
    const c1Top = project(x1, 0, z0);
    const c2Top = project(x1, 0, z1);
    const c3Top = project(x0, 0, z1);

    const c1Bot = project(x1, -pH, z0);
    const c2Bot = project(x1, -pH, z1);
    const c3Bot = project(x0, -pH, z1);

    // Plinth side skirts
    svg.push(
      `    <polygon points="${polyPoints([c3Top, c2Top, c2Bot, c3Bot])}" fill="#DFD9CE" stroke="${PALETTE.borderInner}" stroke-width="1" />`
    );
    svg.push(
      `    <polygon points="${polyPoints([c1Top, c2Top, c2Bot, c1Bot])}" fill="#D2CCC0" stroke="${PALETTE.borderInner}" stroke-width="1" />`
    );
    // Plinth top surface
    svg.push(
      `    <polygon points="${polyPoints([c0Top, c1Top, c2Top, c3Top])}" fill="#ECE7DF" fill-opacity="0.88" stroke="#ABA496" stroke-width="1.2" />`
    );

    // Front-edge uppercase district label
    const labelMid = project(x0 + 4, 0, z1 + 6);
    const dLabel = String(d.name || d.id || 'DISTRICT').toUpperCase();
    svg.push(
      `    <text x="${fmt(labelMid.x)}" y="${fmt(labelMid.y)}" text-anchor="start" font-size="11" font-weight="700" fill="${PALETTE.inkSecondary}" letter-spacing="1.2">${esc(dLabel)}</text>`
    );
  }
  svg.push(`  </g>`);

  // Resolve links using layout.links and layout.buildingMap
  const buildingMap = layout.buildingMap || new Map((layout.buildings || []).map((b) => [b.id, b]));
  const edges = [];
  for (const l of layout.links || []) {
    const fromB = buildingMap.get(l.from);
    const toB = buildingMap.get(l.to);
    if (!fromB || !toB) continue;
    const crossDistrict = fromB.district !== toB.district;
    const s = { x: fromB.x, y: fromB.h || 24, z: fromB.z };
    const t = { x: toB.x, y: toB.h || 24, z: toB.z };
    edges.push({
      ...l,
      crossDistrict,
      sourcePos: s,
      targetPos: t,
    });
  }

  // 4b. Dashed Ground Conduits (kind === 'conduit')
  const conduits = edges.filter((e) => e.kind === 'conduit' || (!e.kind && !e.crossDistrict));
  svg.push(`  <g id="conduits">`);
  for (const e of conduits) {
    const s = e.sourcePos;
    const t = e.targetPos;
    const p1 = project(s.x, 0.5, s.z);
    const pMid = project(t.x, 0.5, s.z);
    const p2 = project(t.x, 0.5, t.z);
    svg.push(
      `    <polyline points="${polyPoints([p1, pMid, p2])}" fill="none" stroke="${PALETTE.conduit}" stroke-width="1.3" stroke-dasharray="5,4" stroke-opacity="0.75" />`
    );
  }
  svg.push(`  </g>`);

  // 4c. Back-to-Front Painter-Sorted 3D Buildings
  const buildingsSorted = [...(layout.buildings || [])].sort((a, b) => {
    const da = project(a.x, a.h / 2, a.z).depth;
    const db = project(b.x, b.h / 2, b.z).depth;
    return da - db;
  });

  svg.push(`  <g id="buildings">`);
  for (const b of buildingsSorted) {
    const catKey = PALETTE.categories[b.category] ? b.category : 'SYS';
    const pal = PALETTE.categories[catKey];
    const hw = (b.w || 24) / 2;
    const hd = (b.d || 24) / 2;
    const h = b.h || 32;

    // Ground shadow
    const shOffset = Math.min(22, h * 0.28);
    const s0 = project(b.x - hw + 3, 0, b.z - hd + 3);
    const s1 = project(b.x + hw + shOffset, 0, b.z - hd + 3);
    const s2 = project(b.x + hw + shOffset, 0, b.z + hd + shOffset * 0.6);
    const s3 = project(b.x - hw + 3, 0, b.z + hd + shOffset * 0.6);
    svg.push(
      `    <polygon points="${polyPoints([s0, s1, s2, s3])}" fill="#242933" fill-opacity="0.10" />`
    );

    // Base & Top vertices
    const b0 = project(b.x - hw, 0, b.z - hd);
    const b1 = project(b.x + hw, 0, b.z - hd);
    const b2 = project(b.x + hw, 0, b.z + hd);
    const b3 = project(b.x - hw, 0, b.z + hd);

    const t0 = project(b.x - hw, h, b.z - hd);
    const t1 = project(b.x + hw, h, b.z - hd);
    const t2 = project(b.x + hw, h, b.z + hd);
    const t3 = project(b.x - hw, h, b.z + hd);

    // Translucent Left Face (+Z front-left in yaw 0.235*PI)
    svg.push(
      `    <polygon points="${polyPoints([b3, b2, t2, t3])}" fill="${pal.left}" fill-opacity="0.88" stroke="${pal.stroke}" stroke-width="1" stroke-linejoin="round" />`
    );

    // Translucent Right Face (+X front-right in yaw 0.235*PI)
    svg.push(
      `    <polygon points="${polyPoints([b2, b1, t1, t2])}" fill="${pal.right}" fill-opacity="0.88" stroke="${pal.stroke}" stroke-width="1" stroke-linejoin="round" />`
    );

    // Floor striation lines
    const floors = Math.max(1, Math.min(12, Math.floor(h / 12)));
    for (let f = 1; f < floors; f++) {
      const fy = (h * f) / floors;
      const fl3 = project(b.x - hw, fy, b.z + hd);
      const fl2 = project(b.x + hw, fy, b.z + hd);
      const fl1 = project(b.x + hw, fy, b.z - hd);
      svg.push(
        `    <polyline points="${polyPoints([fl3, fl2, fl1])}" fill="none" stroke="${pal.stroke}" stroke-width="0.45" stroke-opacity="0.45" />`
      );
    }

    // Translucent Top Face
    svg.push(
      `    <polygon points="${polyPoints([t0, t1, t2, t3])}" fill="${pal.top}" fill-opacity="0.92" stroke="${pal.stroke}" stroke-width="1" stroke-linejoin="round" />`
    );

    // Form-aware roof details (tier setback, dome, spire, beacon)
    const form = b.form || (catKey === 'SYS' ? 'citadel' : catKey === 'DAT' ? 'silo' : 'tower');
    if (form === 'citadel' || form === 'ziggurat' || h > 55) {
      const rhw = hw * 0.58;
      const rhd = hd * 0.58;
      const rh = h + 9;
      const rb1 = project(b.x + rhw, h, b.z - rhd);
      const rb2 = project(b.x + rhw, h, b.z + rhd);
      const rb3 = project(b.x - rhw, h, b.z + rhd);
      const rt0 = project(b.x - rhw, rh, b.z - rhd);
      const rt1 = project(b.x + rhw, rh, b.z - rhd);
      const rt2 = project(b.x + rhw, rh, b.z + rhd);
      const rt3 = project(b.x - rhw, rh, b.z + rhd);
      svg.push(
        `    <polygon points="${polyPoints([rb3, rb2, rt2, rt3])}" fill="${pal.left}" stroke="${pal.stroke}" stroke-width="0.8" />`
      );
      svg.push(
        `    <polygon points="${polyPoints([rb2, rb1, rt1, rt2])}" fill="${pal.right}" stroke="${pal.stroke}" stroke-width="0.8" />`
      );
      svg.push(
        `    <polygon points="${polyPoints([rt0, rt1, rt2, rt3])}" fill="${pal.top}" stroke="${pal.stroke}" stroke-width="0.8" />`
      );
    }

    // Spire & Beacon for high-centrality / core modules
    if (b.hasSpire || b.isHub || h >= 48) {
      const roofCenter = project(b.x, h + (h > 55 ? 9 : 0), b.z);
      const spireTip = project(b.x, h + 22, b.z);
      svg.push(
        `    <line x1="${fmt(roofCenter.x)}" y1="${fmt(roofCenter.y)}" x2="${fmt(spireTip.x)}" y2="${fmt(spireTip.y)}" stroke="${pal.stroke}" stroke-width="1.3" />`
      );
      svg.push(
        `    <circle cx="${fmt(spireTip.x)}" cy="${fmt(spireTip.y)}" r="2.6" fill="${PALETTE.viaductCross}" stroke="#FFFFFF" stroke-width="0.7" />`
      );
    }

    // Building Callout Tag
    const labelAnchor = project(b.x, h + 6, b.z);
    const shortName = String(b.label || b.name || b.id || '').slice(0, 18);
    if (shortName) {
      svg.push(
        `    <text x="${fmt(labelAnchor.x)}" y="${fmt(labelAnchor.y - 4)}" text-anchor="middle" font-size="8.5" font-weight="600" fill="${PALETTE.inkPrimary}">${esc(shortName)}</text>`
      );
    }
  }
  svg.push(`  </g>`);

  // 4d. Parabolic Bezier Viaduct Arcs (kind === 'viaduct')
  const viaducts = edges.filter((e) => e.kind === 'viaduct' || e.crossDistrict);
  svg.push(`  <g id="viaducts">`);
  for (const e of viaducts) {
    const s = e.sourcePos;
    const t = e.targetPos;
    const sy = s.y ?? 28;
    const ty = t.y ?? 28;
    const dist = Math.hypot((t.x || 0) - (s.x || 0), (t.z || 0) - (s.z || 0));
    const apexY = Math.max(sy, ty) + Math.min(95, Math.max(26, dist * 0.25));

    const pStart = project(s.x, sy, s.z);
    const pEnd = project(t.x, ty, t.z);
    const pCtrl = project((s.x + t.x) / 2, apexY, (s.z + t.z) / 2);

    const isCross = e.crossDistrict !== undefined ? e.crossDistrict : true;
    const strokeCol = isCross ? PALETTE.viaductCross : PALETTE.viaductIntra;

    svg.push(
      `    <path d="M ${fmt(pStart.x)} ${fmt(pStart.y)} Q ${fmt(pCtrl.x)} ${fmt(pCtrl.y)} ${fmt(pEnd.x)} ${fmt(pEnd.y)}" fill="none" stroke="${strokeCol}" stroke-width="${isCross ? '2.0' : '1.5'}" stroke-opacity="0.86" />`
    );
    svg.push(`    <circle cx="${fmt(pStart.x)}" cy="${fmt(pStart.y)}" r="2.2" fill="${strokeCol}" />`);
    svg.push(`    <circle cx="${fmt(pEnd.x)}" cy="${fmt(pEnd.y)}" r="2.2" fill="${strokeCol}" />`);
  }
  svg.push(`  </g>`);

  svg.push(`</g>`); // End clipped viewport

  // 5. Left Elevation Ruler (F6..F1)
  svg.push(`<g id="elevationRuler">`);
  svg.push(`  <line x1="56" y1="${vpY + 40}" x2="56" y2="${vpY + vpH - 40}" stroke="${PALETTE.inkSecondary}" stroke-width="1.2" />`);
  const floorsList = ['F6', 'F5', 'F4', 'F3', 'F2', 'F1'];
  const rulerTop = vpY + 80;
  const rulerBot = vpY + vpH - 80;
  for (let i = 0; i < floorsList.length; i++) {
    const ry = rulerTop + ((rulerBot - rulerTop) * i) / (floorsList.length - 1);
    svg.push(`  <line x1="48" y1="${fmt(ry)}" x2="64" y2="${fmt(ry)}" stroke="${PALETTE.inkPrimary}" stroke-width="1.2" />`);
    svg.push(
      `  <text x="44" y="${fmt(ry + 3.5)}" text-anchor="end" font-size="9.5" font-weight="700" fill="${PALETTE.inkPrimary}">${floorsList[i]}</text>`
    );
  }
  svg.push(`</g>`);

  // 6. Bottom 3-Column Engineering Title Block
  const tbY = 1044;
  const tbH = 116;
  const tbX = 28;
  const tbW = W - 56;
  const col1W = 540;
  const col2W = 520;
  const col3W = tbW - col1W - col2W;

  svg.push(`<g id="titleBlock">`);
  svg.push(`  <rect x="${tbX}" y="${tbY}" width="${tbW}" height="${tbH}" fill="${PALETTE.paperDeep}" stroke="${PALETTE.borderOuter}" stroke-width="1.4" />`);
  svg.push(`  <line x1="${tbX + col1W}" y1="${tbY}" x2="${tbX + col1W}" y2="${tbY + tbH}" stroke="${PALETTE.borderInner}" stroke-width="1.2" />`);
  svg.push(`  <line x1="${tbX + col1W + col2W}" y1="${tbY}" x2="${tbX + col1W + col2W}" y2="${tbY + tbH}" stroke="${PALETTE.borderInner}" stroke-width="1.2" />`);

  // Column 1: 4x2 Metrics Grid
  const crossCount = viaducts.filter((v) => v.crossDistrict !== false).length;
  const intraCount = edges.length - crossCount;
  const maxHeight = Math.round(Math.max(0, ...(layout.buildings || []).map((b) => b.h || 0)));
  const metrics = [
    ['DISTRICTS', totalDistricts],
    ['MODULES', totalBuildings],
    ['VIADUCTS', viaducts.length],
    ['CONDUITS', conduits.length],
    ['CROSS-LINK', crossCount],
    ['INTRA-LINK', intraCount],
    ['PEAK ELEV', `${maxHeight}m`],
    ['PROJECTION', 'ISO-ORTHO'],
  ];

  const cellW = col1W / 4;
  const cellH = tbH / 2;
  for (let i = 0; i < metrics.length; i++) {
    const c = i % 4;
    const r = Math.floor(i / 4);
    const mx = tbX + c * cellW;
    const my = tbY + r * cellH;
    if (c > 0) {
      svg.push(`  <line x1="${mx}" y1="${tbY}" x2="${mx}" y2="${tbY + tbH}" stroke="${PALETTE.borderInner}" stroke-width="0.7" />`);
    }
    if (r === 1 && c === 0) {
      svg.push(`  <line x1="${tbX}" y1="${my}" x2="${tbX + col1W}" y2="${my}" stroke="${PALETTE.borderInner}" stroke-width="0.7" />`);
    }
    svg.push(`  <text x="${mx + 14}" y="${my + 22}" font-size="9" fill="${PALETTE.inkMuted}" letter-spacing="0.8">${metrics[i][0]}</text>`);
    svg.push(`  <text x="${mx + 14}" y="${my + 42}" font-size="16" font-weight="700" fill="${PALETTE.inkPrimary}">${esc(metrics[i][1])}</text>`);
  }

  // Column 2: Project Number & Scale Bar
  const col2X = tbX + col1W;
  const col2CenterX = col2X + col2W / 2;
  const projNum = meta.projectNumber || 'ARC-001';

  svg.push(`  <text x="${col2CenterX}" y="${tbY + 28}" font-size="9" fill="${PALETTE.inkMuted}" text-anchor="middle" letter-spacing="1.2">PROJECT NO.</text>`);
  svg.push(`  <text x="${col2CenterX}" y="${tbY + 48}" font-size="15" font-weight="700" fill="${PALETTE.inkPrimary}" text-anchor="middle" letter-spacing="1">${esc(projNum)}</text>`);

  const sbW = Math.min(120, col2W - 40);
  const sbX = col2CenterX - sbW / 2;
  const sbY = tbY + 68;
  svg.push(`  <line x1="${sbX}" y1="${sbY}" x2="${sbX + sbW}" y2="${sbY}" stroke="${PALETTE.inkPrimary}" stroke-width="1.5"/>`);
  svg.push(`  <line x1="${sbX}" y1="${sbY - 4}" x2="${sbX}" y2="${sbY + 4}" stroke="${PALETTE.inkPrimary}" stroke-width="1.5"/>`);
  svg.push(`  <line x1="${sbX + sbW / 2}" y1="${sbY - 2}" x2="${sbX + sbW / 2}" y2="${sbY + 2}" stroke="${PALETTE.inkPrimary}" stroke-width="1"/>`);
  svg.push(`  <line x1="${sbX + sbW}" y1="${sbY - 4}" x2="${sbX + sbW}" y2="${sbY + 4}" stroke="${PALETTE.inkPrimary}" stroke-width="1.5"/>`);
  svg.push(`  <text x="${col2CenterX}" y="${sbY + 18}" font-size="8.5" fill="${PALETTE.inkMuted}" text-anchor="middle" letter-spacing="1">1:100 · ARCHIVAL RAG</text>`);

  // Column 3: Topology Summary & Commit Stamp
  const col3X = tbX + col1W + col2W;
  const pad3X = col3X + 20;

  svg.push(`  <line x1="${col3X}" y1="${tbY}" x2="${col3X}" y2="${tbY + tbH}" stroke="${PALETTE.inkPrimary}" stroke-width="1"/>`);
  svg.push(`  <text x="${pad3X}" y="${tbY + 28}" font-size="9" fill="${PALETTE.inkMuted}" letter-spacing="1">TOPOLOGY SUMMARY</text>`);
  svg.push(`  <text x="${pad3X}" y="${tbY + 46}" font-size="12" font-weight="600" fill="${PALETTE.inkPrimary}">${totalDistricts} DISTRICTS · ${totalBuildings} BUILDINGS · ${edges.length} LINKS</text>`);

  const commits = (archData && archData.commits) || [];
  const latest = commits[commits.length - 1] || {};
  const rawHash = latest.hash || latest.id || latest.sha || 'HEAD';
  const commitHash = String(rawHash).slice(0, 7);
  const commitMsg = latest.message || latest.subject || 'Initial architectural state';
  const maxChars = Math.max(18, Math.floor((col3W - 40) / 6.5));
  const truncMsg = commitMsg.length > maxChars ? commitMsg.slice(0, maxChars - 1) + '…' : commitMsg;

  svg.push(`  <text x="${pad3X}" y="${tbY + 72}" font-size="9" fill="${PALETTE.inkMuted}" letter-spacing="0.8">LATEST COMMIT // ${esc(commitHash)}</text>`);
  svg.push(`  <text x="${pad3X}" y="${tbY + 88}" font-size="10.5" fill="${PALETTE.inkPrimary}">${esc(truncMsg)}</text>`);

  svg.push(`</g>`);
  svg.push(`</svg>`);

  return svg.join('\n');
}
