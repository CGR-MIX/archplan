const CATEGORY_COLORS = {
  SYS: '#5A738E',
  UI: '#589390',
  DAT: '#C6A664',
  CFG: '#C07A57',
  INF: '#A85D6E',
};

const CATEGORY_LIST = ['SYS', 'UI', 'DAT', 'CFG', 'INF'];

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function getStats(renderer, archData) {
  const layout = renderer?.layout || {};
  const districts = layout.districts || archData?.districts || [];
  const buildings = layout.buildings || archData?.buildings || [];
  const links = layout.links || archData?.links || [];
  const viaducts = links.filter((l) => l.kind === 'viaduct').length;
  const conduits = links.filter((l) => l.kind === 'conduit').length;
  const totalSloc =
    archData?.meta?.totalSloc ??
    archData?.totalSloc ??
    buildings.reduce((sum, b) => sum + (b.sloc || b.loc || 0), 0);
  const maxFloors = buildings.reduce((m, b) => Math.max(m, b.floors || 1), 1);
  const languages = archData?.meta?.languages ?? null;

  return {
    districts: districts.length,
    buildings: buildings.length,
    viaducts,
    conduits,
    totalSloc,
    maxFloors,
    languages,
  };
}

function formatCommit(commitInfo) {
  if (!commitInfo) return 'HEAD · WORKING TREE';
  if (typeof commitInfo === 'string') return commitInfo;
  const hash = commitInfo.hash ? String(commitInfo.hash).slice(0, 7) : 'HEAD';
  const date = commitInfo.date ? ` · ${commitInfo.date}` : '';
  const msg = commitInfo.message ? ` · ${String(commitInfo.message).slice(0, 42)}` : '';
  return `${hash}${date}${msg}`;
}

export function exportA1Sheet({ format = 'png', renderer, archData, commitInfo }) {
  if (!renderer) throw new Error('exportA1Sheet requires a renderer instance');
  if (format === 'svg') {
    return exportSVG({ renderer, archData, commitInfo });
  }
  return exportPNG({ renderer, archData, commitInfo });
}

function exportPNG({ renderer, archData, commitInfo }) {
  const W = 3508;
  const H = 2480;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  const stats = getStats(renderer, archData);
  const commitText = formatCommit(commitInfo);

  // Archival Rag paper background
  ctx.fillStyle = '#F2EFE9';
  ctx.fillRect(0, 0, W, H);

  // Outer & inner drafting border rules
  const margin = 56;
  ctx.strokeStyle = '#CEC9BD';
  ctx.lineWidth = 3;
  ctx.strokeRect(margin, margin, W - margin * 2, H - margin * 2);
  ctx.lineWidth = 1.5;
  ctx.strokeRect(margin + 12, margin + 12, W - (margin + 12) * 2, H - (margin + 12) * 2);

  // Layout geometry
  const innerX = margin + 12;
  const innerY = margin + 12;
  const innerW = W - (margin + 12) * 2;
  const headerH = 156;
  const footerH = 210;

  // Top Architectural Header Bar
  ctx.strokeStyle = '#CEC9BD';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(innerX, innerY + headerH);
  ctx.lineTo(innerX + innerW, innerY + headerH);
  ctx.stroke();

  ctx.fillStyle = '#24221E';
  ctx.font = '700 44px "IBM Plex Mono", "Courier New", monospace';
  ctx.fillText('T3CODE · ARCHITECTURAL PLAN', innerX + 36, innerY + 66);

  ctx.fillStyle = '#6E685C';
  ctx.font = '500 22px "IBM Plex Mono", "Courier New", monospace';
  ctx.fillText(
    `${stats.districts} DISTRICTS · ${stats.buildings} STRUCTURES · ${stats.totalSloc.toLocaleString()} SLOC · AXONOMETRIC PROJECTION`,
    innerX + 36,
    innerY + 112
  );

  // Right side of header: DWG code + category swatches + Compass Rose
  const rightHeaderX = innerX + innerW - 760;
  ctx.fillStyle = '#24221E';
  ctx.font = '600 24px "IBM Plex Mono", "Courier New", monospace';
  ctx.fillText('DWG VM-T3C0DE · AXONOMETRIC', rightHeaderX, innerY + 56);

  let swX = rightHeaderX;
  const swY = innerY + 86;
  for (const cat of CATEGORY_LIST) {
    ctx.fillStyle = CATEGORY_COLORS[cat];
    ctx.fillRect(swX, swY, 22, 22);
    ctx.strokeStyle = '#24221E';
    ctx.lineWidth = 1;
    ctx.strokeRect(swX, swY, 22, 22);
    ctx.fillStyle = '#4A463E';
    ctx.font = '600 20px "IBM Plex Mono", "Courier New", monospace';
    ctx.fillText(cat, swX + 30, swY + 18);
    swX += 108;
  }

  // Compass Rose N
  const compX = innerX + innerW - 76;
  const compY = innerY + headerH / 2;
  ctx.strokeStyle = '#24221E';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(compX, compY, 34, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(compX, compY - 42);
  ctx.lineTo(compX, compY + 42);
  ctx.moveTo(compX - 28, compY);
  ctx.lineTo(compX + 28, compY);
  ctx.stroke();
  ctx.fillStyle = '#24221E';
  ctx.beginPath();
  ctx.moveTo(compX, compY - 34);
  ctx.lineTo(compX - 9, compY - 10);
  ctx.lineTo(compX + 9, compY - 10);
  ctx.closePath();
  ctx.fill();
  ctx.font = '700 20px "IBM Plex Mono", "Courier New", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('N', compX, compY - 48);
  ctx.textAlign = 'left';

  // Main Viewport Box
  const vpX = innerX + 96;
  const vpY = innerY + headerH + 36;
  const vpW = innerW - 132;
  const vpH = H - margin - 12 - footerH - vpY - 36;

  // Render high-res city view using BlueprintRenderer
  const offCanvas = document.createElement('canvas');
  offCanvas.width = vpW;
  offCanvas.height = vpH;

  const RendererClass = renderer.constructor;
  const offscreenRenderer = new RendererClass(offCanvas);
  offscreenRenderer.setLayout(renderer.layout);
  const scaleRatio = vpW / Math.max(1, renderer.width || vpW);
  offscreenRenderer.camera = {
    ...renderer.camera,
    zoom: (renderer.camera?.zoom ?? 1) * scaleRatio,
    panX: (renderer.camera?.panX ?? 0) * scaleRatio,
    panY: (renderer.camera?.panY ?? 0) * scaleRatio,
  };
  offscreenRenderer.setState({ ...renderer.state });
  if (typeof offscreenRenderer.render === 'function') {
    offscreenRenderer.render();
  }

  ctx.drawImage(offCanvas, vpX, vpY, vpW, vpH);

  // Viewport subtle frame
  ctx.strokeStyle = '#CEC9BD';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(vpX, vpY, vpW, vpH);

  // 4 Corner Crop Marks around viewport
  const cm = 24;
  ctx.strokeStyle = '#24221E';
  ctx.lineWidth = 2.5;
  const corners = [
    [vpX, vpY, 1, 1],
    [vpX + vpW, vpY, -1, 1],
    [vpX, vpY + vpH, 1, -1],
    [vpX + vpW, vpY + vpH, -1, -1],
  ];
  for (const [cx, cy, dx, dy] of corners) {
    ctx.beginPath();
    ctx.moveTo(cx - dx * cm, cy);
    ctx.lineTo(cx + dx * cm, cy);
    ctx.moveTo(cx, cy - dy * cm);
    ctx.lineTo(cx, cy + dy * cm);
    ctx.stroke();
  }

  // Left F6..F1 Elevation Ruler
  const rulerX = innerX + 48;
  ctx.strokeStyle = '#9E9789';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(rulerX, vpY + 24);
  ctx.lineTo(rulerX, vpY + vpH - 24);
  ctx.stroke();

  const floors = ['F6', 'F5', 'F4', 'F3', 'F2', 'F1'];
  ctx.fillStyle = '#6E685C';
  ctx.font = '600 20px "IBM Plex Mono", "Courier New", monospace';
  floors.forEach((label, idx) => {
    const ry = vpY + 48 + (idx * (vpH - 96)) / (floors.length - 1);
    ctx.beginPath();
    ctx.moveTo(rulerX - 10, ry);
    ctx.lineTo(rulerX + 10, ry);
    ctx.stroke();
    ctx.fillText(label, rulerX - 40, ry + 7);
  });

  // Bottom Engineering Title Block
  const footY = H - margin - 12 - footerH;
  ctx.strokeStyle = '#CEC9BD';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(innerX, footY);
  ctx.lineTo(innerX + innerW, footY);
  ctx.stroke();

  // Vertical dividers in footer
  const col1W = innerW * 0.42;
  const col2W = innerW * 0.28;
  ctx.beginPath();
  ctx.moveTo(innerX + col1W, footY);
  ctx.lineTo(innerX + col1W, footY + footerH);
  ctx.moveTo(innerX + col1W + col2W, footY);
  ctx.lineTo(innerX + col1W + col2W, footY + footerH);
  ctx.stroke();

  // 4x2 Metrics Grid (col1)
  const langValue = Array.isArray(stats.languages)
    ? stats.languages.join(' · ')
    : stats.languages || 'AXONOMETRIC';
  const metrics = [
    ['DISTRICTS', String(stats.districts)],
    ['STRUCTURES', String(stats.buildings)],
    ['VIADUCTS', String(stats.viaducts)],
    ['CONDUITS', String(stats.conduits)],
    ['TOTAL SLOC', stats.totalSloc.toLocaleString()],
    ['MAX FLOORS', `F${stats.maxFloors}`],
    [stats.languages ? 'LANGUAGES' : 'PROJECTION', String(langValue)],
    ['MEDIUM', 'ARCHIVAL RAG'],
  ];
  const cellW = col1W / 4;
  const cellH = footerH / 2;
  metrics.forEach(([k, v], i) => {
    const gx = innerX + (i % 4) * cellW;
    const gy = footY + Math.floor(i / 4) * cellH;
    ctx.strokeStyle = '#E0DBD1';
    ctx.lineWidth = 1;
    ctx.strokeRect(gx, gy, cellW, cellH);
    ctx.fillStyle = '#7A7467';
    ctx.font = '600 17px "IBM Plex Mono", "Courier New", monospace';
    ctx.fillText(k, gx + 18, gy + 36);
    ctx.fillStyle = '#24221E';
    ctx.font = '700 26px "IBM Plex Mono", "Courier New", monospace';
    ctx.fillText(v, gx + 18, gy + 74);
  });

  // Col 2: PROJECT #7401 + scale bar + 1:100 · ARCHIVAL RAG
  const c2X = innerX + col1W + 32;
  ctx.fillStyle = '#24221E';
  ctx.font = '700 30px "IBM Plex Mono", "Courier New", monospace';
  ctx.fillText('PROJECT #7401', c2X, footY + 56);

  // Scale bar
  const sbY = footY + 104;
  const sbW = 320;
  ctx.strokeStyle = '#24221E';
  ctx.lineWidth = 2;
  ctx.strokeRect(c2X, sbY, sbW, 14);
  for (let s = 0; s < 4; s++) {
    if (s % 2 === 0) {
      ctx.fillStyle = '#24221E';
      ctx.fillRect(c2X + (s * sbW) / 4, sbY, sbW / 4, 14);
    }
  }
  ctx.fillStyle = '#6E685C';
  ctx.font = '600 20px "IBM Plex Mono", "Courier New", monospace';
  ctx.fillText('1:100 · ARCHIVAL RAG', c2X, footY + 162);

  // Col 3: Summary + Commit Stamp
  const c3X = innerX + col1W + col2W + 32;
  ctx.fillStyle = '#24221E';
  ctx.font = '600 22px "IBM Plex Mono", "Courier New", monospace';
  ctx.fillText(
    `DIST ${stats.districts} · BLDG ${stats.buildings} · VIAD ${stats.viaducts} · COND ${stats.conduits} · SLOC ${stats.totalSloc.toLocaleString()}`,
    c3X,
    footY + 64
  );
  ctx.fillStyle = '#6E685C';
  ctx.font = '500 20px "IBM Plex Mono", "Courier New", monospace';
  ctx.fillText(`COMMIT · ${commitText}`, c3X, footY + 116);
  ctx.fillText(`EXPORTED · ${new Date().toISOString().slice(0, 19).replace('T', ' ')} UTC`, c3X, footY + 158);

  canvas.toBlob((blob) => {
    if (blob) downloadBlob(blob, 't3code-architectural-plan-a1.png');
  }, 'image/png');
}

function exportSVG({ renderer, archData, commitInfo }) {
  const W = 1682;
  const H = 1188;
  const margin = 28;
  const innerX = margin + 6;
  const innerY = margin + 6;
  const innerW = W - innerX * 2;
  const headerH = 78;
  const footerH = 104;

  const vpX = innerX + 48;
  const vpY = innerY + headerH + 18;
  const vpW = innerW - 66;
  const vpH = H - innerY - footerH - vpY - 18;

  const stats = getStats(renderer, archData);
  const commitText = formatCommit(commitInfo);

  // Map renderer.project(wx, wy_up, wz) into SVG viewport
  const srcW = Math.max(1, renderer.width || vpW);
  const srcH = Math.max(1, renderer.height || vpH);
  const scale = Math.min(vpW / srcW, vpH / srcH);
  const offX = vpX + (vpW - srcW * scale) / 2;
  const offY = vpY + (vpH - srcH * scale) / 2;

  const proj = (wx, wy_up, wz) => {
    const p = renderer.project(wx, wy_up, wz);
    return {
      x: offX + p.sx * scale,
      y: offY + p.sy * scale,
      depth: p.depth,
    };
  };

  const parts = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">`
  );
  parts.push(`<defs><clipPath id="vpClip"><rect x="${vpX}" y="${vpY}" width="${vpW}" height="${vpH}"/></clipPath></defs>`);

  // Paper & border
  parts.push(`<rect width="${W}" height="${H}" fill="#F2EFE9"/>`);
  parts.push(`<rect x="${margin}" y="${margin}" width="${W - margin * 2}" height="${H - margin * 2}" fill="none" stroke="#CEC9BD" stroke-width="1.5"/>`);
  parts.push(`<rect x="${innerX}" y="${innerY}" width="${innerW}" height="${H - innerY * 2}" fill="none" stroke="#CEC9BD" stroke-width="0.8"/>`);

  // Header
  parts.push(`<line x1="${innerX}" y1="${innerY + headerH}" x2="${innerX + innerW}" y2="${innerY + headerH}" stroke="#CEC9BD" stroke-width="1"/>`);
  parts.push(`<text x="${innerX + 18}" y="${innerY + 34}" font-family="IBM Plex Mono, monospace" font-size="22" font-weight="700" fill="#24221E">T3CODE · ARCHITECTURAL PLAN</text>`);
  parts.push(`<text x="${innerX + 18}" y="${innerY + 56}" font-family="IBM Plex Mono, monospace" font-size="11" fill="#6E685C">${stats.districts} DISTRICTS · ${stats.buildings} STRUCTURES · ${stats.totalSloc.toLocaleString()} SLOC · AXONOMETRIC PROJECTION</text>`);

  const rhX = innerX + innerW - 380;
  parts.push(`<text x="${rhX}" y="${innerY + 28}" font-family="IBM Plex Mono, monospace" font-size="12" font-weight="600" fill="#24221E">DWG VM-T3C0DE · AXONOMETRIC</text>`);
  CATEGORY_LIST.forEach((cat, i) => {
    const sx = rhX + i * 54;
    const sy = innerY + 42;
    parts.push(`<rect x="${sx}" y="${sy}" width="11" height="11" fill="${CATEGORY_COLORS[cat]}" stroke="#24221E" stroke-width="0.6"/>`);
    parts.push(`<text x="${sx + 15}" y="${sy + 9}" font-family="IBM Plex Mono, monospace" font-size="10" font-weight="600" fill="#4A463E">${cat}</text>`);
  });

  // Compass
  const compX = innerX + innerW - 38;
  const compY = innerY + headerH / 2;
  parts.push(`<circle cx="${compX}" cy="${compY}" r="17" fill="none" stroke="#24221E" stroke-width="1"/>`);
  parts.push(`<line x1="${compX}" y1="${compY - 21}" x2="${compX}" y2="${compY + 21}" stroke="#24221E" stroke-width="1"/>`);
  parts.push(`<line x1="${compX - 14}" y1="${compY}" x2="${compX + 14}" y2="${compY}" stroke="#24221E" stroke-width="1"/>`);
  parts.push(`<polygon points="${compX},${compY - 17} ${compX - 4.5},${compY - 5} ${compX + 4.5},${compY - 5}" fill="#24221E"/>`);
  parts.push(`<text x="${compX}" y="${compY - 24}" text-anchor="middle" font-family="IBM Plex Mono, monospace" font-size="10" font-weight="700" fill="#24221E">N</text>`);

  // Viewport content
  parts.push(`<g clip-path="url(#vpClip)">`);

  const layout = renderer.layout || {};
  const districts = layout.districts || [];
  const buildings = layout.buildings || [];
  const buildingMap = layout.buildingMap || new Map(buildings.map((b) => [b.id, b]));
  const links = layout.links || [];

  // District plinths (centered at d.x, d.z with width d.w and depth d.d)
  for (const d of districts) {
    const cx = d.x ?? 0;
    const cz = d.z ?? 0;
    const hw = (d.w ?? d.width ?? 60) / 2;
    const hd = (d.d ?? d.depth ?? 60) / 2;
    const p1 = proj(cx - hw, 0, cz - hd);
    const p2 = proj(cx + hw, 0, cz - hd);
    const p3 = proj(cx + hw, 0, cz + hd);
    const p4 = proj(cx - hw, 0, cz + hd);
    const pts = `${p1.x.toFixed(1)},${p1.y.toFixed(1)} ${p2.x.toFixed(1)},${p2.y.toFixed(1)} ${p3.x.toFixed(1)},${p3.y.toFixed(1)} ${p4.x.toFixed(1)},${p4.y.toFixed(1)}`;
    parts.push(`<polygon points="${pts}" fill="#E6E1D6" fill-opacity="0.55" stroke="#B8B2A6" stroke-width="0.9"/>`);
  }

  // Ground conduits
  if (renderer.state?.showLinks !== false) {
    for (const l of links) {
      if (l.kind !== 'conduit') continue;
      const fromB = buildingMap.get(l.from);
      const toB = buildingMap.get(l.to);
      if (!fromB || !toB) continue;
      const pa = proj(fromB.x, 0, fromB.z);
      const pb = proj(toB.x, 0, toB.z);
      parts.push(`<line x1="${pa.x.toFixed(1)}" y1="${pa.y.toFixed(1)}" x2="${pb.x.toFixed(1)}" y2="${pb.y.toFixed(1)}" stroke="#8A8375" stroke-width="0.7" stroke-dasharray="3 2" opacity="0.7"/>`);
    }
  }

  // Back-to-front sorted buildings
  const sortedBuildings = [...buildings]
    .map((b) => ({ b, p: proj(b.x, 0, b.z) }))
    .sort((a, c) => a.p.depth - c.p.depth);

  for (const { b } of sortedBuildings) {
    const bw = (b.w ?? b.width ?? 16) / 2;
    const bd = (b.d ?? b.depth ?? 16) / 2;
    const bh = b.h ?? b.height ?? (b.floors ? b.floors * 10 : 24);
    const color = CATEGORY_COLORS[b.category] || '#5A738E';

    const b1 = proj(b.x - bw, 0, b.z - bd);
    const b2 = proj(b.x + bw, 0, b.z - bd);
    const b3 = proj(b.x + bw, 0, b.z + bd);
    const b4 = proj(b.x - bw, 0, b.z + bd);

    const t1 = proj(b.x - bw, bh, b.z - bd);
    const t2 = proj(b.x + bw, bh, b.z - bd);
    const t3 = proj(b.x + bw, bh, b.z + bd);
    const t4 = proj(b.x - bw, bh, b.z + bd);

    const f1 = `${b2.x.toFixed(1)},${b2.y.toFixed(1)} ${b3.x.toFixed(1)},${b3.y.toFixed(1)} ${t3.x.toFixed(1)},${t3.y.toFixed(1)} ${t2.x.toFixed(1)},${t2.y.toFixed(1)}`;
    const f2 = `${b3.x.toFixed(1)},${b3.y.toFixed(1)} ${b4.x.toFixed(1)},${b4.y.toFixed(1)} ${t4.x.toFixed(1)},${t4.y.toFixed(1)} ${t3.x.toFixed(1)},${t3.y.toFixed(1)}`;
    const top = `${t1.x.toFixed(1)},${t1.y.toFixed(1)} ${t2.x.toFixed(1)},${t2.y.toFixed(1)} ${t3.x.toFixed(1)},${t3.y.toFixed(1)} ${t4.x.toFixed(1)},${t4.y.toFixed(1)}`;

    parts.push(`<polygon points="${f1}" fill="${color}" fill-opacity="0.32" stroke="${color}" stroke-width="0.7"/>`);
    parts.push(`<polygon points="${f2}" fill="${color}" fill-opacity="0.22" stroke="${color}" stroke-width="0.7"/>`);
    parts.push(`<polygon points="${top}" fill="${color}" fill-opacity="0.48" stroke="${color}" stroke-width="0.8"/>`);

    if (b.beacon || b.isEntry) {
      const tip = proj(b.x, bh + 12, b.z);
      parts.push(`<line x1="${((t1.x + t3.x) / 2).toFixed(1)}" y1="${((t1.y + t3.y) / 2).toFixed(1)}" x2="${tip.x.toFixed(1)}" y2="${tip.y.toFixed(1)}" stroke="${color}" stroke-width="0.9"/>`);
      parts.push(`<circle cx="${tip.x.toFixed(1)}" cy="${tip.y.toFixed(1)}" r="2" fill="${color}"/>`);
    }
  }

  // Parabolic viaduct arcs
  if (renderer.state?.showLinks !== false) {
    for (const l of links) {
      if (l.kind !== 'viaduct') continue;
      const fromB = buildingMap.get(l.from);
      const toB = buildingMap.get(l.to);
      if (!fromB || !toB) continue;
      const ha = fromB.h ?? fromB.height ?? 20;
      const hb = toB.h ?? toB.height ?? 20;
      const pa = proj(fromB.x, ha, fromB.z);
      const pb = proj(toB.x, hb, toB.z);
      const pm = proj((fromB.x + toB.x) / 2, Math.max(ha, hb) + 28, (fromB.z + toB.z) / 2);
      parts.push(`<path d="M ${pa.x.toFixed(1)} ${pa.y.toFixed(1)} Q ${pm.x.toFixed(1)} ${pm.y.toFixed(1)} ${pb.x.toFixed(1)} ${pb.y.toFixed(1)}" fill="none" stroke="#9E4733" stroke-width="0.9" opacity="0.75"/>`);
    }
  }

  parts.push(`</g>`);
  parts.push(`<rect x="${vpX}" y="${vpY}" width="${vpW}" height="${vpH}" fill="none" stroke="#CEC9BD" stroke-width="0.8"/>`);

  // Crop marks
  const cm = 12;
  [
    [vpX, vpY, 1, 1],
    [vpX + vpW, vpY, -1, 1],
    [vpX, vpY + vpH, 1, -1],
    [vpX + vpW, vpY + vpH, -1, -1],
  ].forEach(([cx, cy, dx, dy]) => {
    parts.push(`<line x1="${cx - dx * cm}" y1="${cy}" x2="${cx + dx * cm}" y2="${cy}" stroke="#24221E" stroke-width="1.2"/>`);
    parts.push(`<line x1="${cx}" y1="${cy - dy * cm}" x2="${cx}" y2="${cy + dy * cm}" stroke="#24221E" stroke-width="1.2"/>`);
  });

  // Left F6..F1 elevation ruler
  const rulerX = innerX + 24;
  parts.push(`<line x1="${rulerX}" y1="${vpY + 12}" x2="${rulerX}" y2="${vpY + vpH - 12}" stroke="#9E9789" stroke-width="0.8"/>`);
  ['F6', 'F5', 'F4', 'F3', 'F2', 'F1'].forEach((label, idx) => {
    const ry = vpY + 24 + (idx * (vpH - 48)) / 5;
    parts.push(`<line x1="${rulerX - 5}" y1="${ry}" x2="${rulerX + 5}" y2="${ry}" stroke="#9E9789" stroke-width="0.8"/>`);
    parts.push(`<text x="${rulerX - 20}" y="${ry + 3.5}" font-family="IBM Plex Mono, monospace" font-size="10" font-weight="600" fill="#6E685C">${label}</text>`);
  });

  // Footer
  const footY = H - innerY - footerH;
  const col1W = innerW * 0.42;
  const col2W = innerW * 0.28;
  parts.push(`<line x1="${innerX}" y1="${footY}" x2="${innerX + innerW}" y2="${footY}" stroke="#CEC9BD" stroke-width="1"/>`);
  parts.push(`<line x1="${innerX + col1W}" y1="${footY}" x2="${innerX + col1W}" y2="${footY + footerH}" stroke="#CEC9BD" stroke-width="1"/>`);
  parts.push(`<line x1="${innerX + col1W + col2W}" y1="${footY}" x2="${innerX + col1W + col2W}" y2="${footY + footerH}" stroke="#CEC9BD" stroke-width="1"/>`);

  const langValue = Array.isArray(stats.languages)
    ? stats.languages.join(' · ')
    : stats.languages || 'AXONOMETRIC';
  const metrics = [
    ['DISTRICTS', String(stats.districts)],
    ['STRUCTURES', String(stats.buildings)],
    ['VIADUCTS', String(stats.viaducts)],
    ['CONDUITS', String(stats.conduits)],
    ['TOTAL SLOC', stats.totalSloc.toLocaleString()],
    ['MAX FLOORS', `F${stats.maxFloors}`],
    [stats.languages ? 'LANGUAGES' : 'PROJECTION', String(langValue)],
    ['MEDIUM', 'ARCHIVAL RAG'],
  ];
  const cellW = col1W / 4;
  const cellH = footerH / 2;
  metrics.forEach(([k, v], i) => {
    const gx = innerX + (i % 4) * cellW;
    const gy = footY + Math.floor(i / 4) * cellH;
    parts.push(`<rect x="${gx}" y="${gy}" width="${cellW}" height="${cellH}" fill="none" stroke="#E0DBD1" stroke-width="0.6"/>`);
    parts.push(`<text x="${gx + 9}" y="${gy + 18}" font-family="IBM Plex Mono, monospace" font-size="8.5" font-weight="600" fill="#7A7467">${esc(k)}</text>`);
    parts.push(`<text x="${gx + 9}" y="${gy + 37}" font-family="IBM Plex Mono, monospace" font-size="13" font-weight="700" fill="#24221E">${esc(v)}</text>`);
  });

  const c2X = innerX + col1W + 16;
  parts.push(`<text x="${c2X}" y="${footY + 28}" font-family="IBM Plex Mono, monospace" font-size="15" font-weight="700" fill="#24221E">PROJECT #7401</text>`);
  parts.push(`<rect x="${c2X}" y="${footY + 52}" width="160" height="7" fill="none" stroke="#24221E" stroke-width="1"/>`);
  parts.push(`<rect x="${c2X}" y="${footY + 52}" width="40" height="7" fill="#24221E"/>`);
  parts.push(`<rect x="${c2X + 80}" y="${footY + 52}" width="40" height="7" fill="#24221E"/>`);
  parts.push(`<text x="${c2X}" y="${footY + 81}" font-family="IBM Plex Mono, monospace" font-size="10" font-weight="600" fill="#6E685C">1:100 · ARCHIVAL RAG</text>`);

  const c3X = innerX + col1W + col2W + 16;
  parts.push(`<text x="${c3X}" y="${footY + 32}" font-family="IBM Plex Mono, monospace" font-size="11" font-weight="600" fill="#24221E">DIST ${stats.districts} · BLDG ${stats.buildings} · VIAD ${stats.viaducts} · COND ${stats.conduits} · SLOC ${stats.totalSloc.toLocaleString()}</text>`);
  parts.push(`<text x="${c3X}" y="${footY + 58}" font-family="IBM Plex Mono, monospace" font-size="10" fill="#6E685C">COMMIT · ${esc(commitText)}</text>`);
  parts.push(`<text x="${c3X}" y="${footY + 79}" font-family="IBM Plex Mono, monospace" font-size="10" fill="#6E685C">EXPORTED · ${new Date().toISOString().slice(0, 19).replace('T', ' ')} UTC</text>`);

  parts.push(`</svg>`);
  const blob = new Blob([parts.join('\n')], { type: 'image/svg+xml;charset=utf-8' });
  downloadBlob(blob, 't3code-architectural-plan-a1.svg');
}
