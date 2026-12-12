export function computeCityLayout(archData) {
  const rawDistricts = Array.isArray(archData?.districts) ? archData.districts : [];
  const rawBuildings = Array.isArray(archData?.buildings) ? archData.buildings : [];
  const rawLinks = Array.isArray(archData?.links) ? archData.links : [];

  const GAP = 16;
  const PAD = 6;
  const BGAP = 3;

  const buildingsByDistrict = new Map();
  for (const d of rawDistricts) {
    buildingsByDistrict.set(d.id, Array.isArray(d.buildings) ? [...d.buildings] : []);
  }
  for (const b of rawBuildings) {
    if (!buildingsByDistrict.has(b.district)) {
      buildingsByDistrict.set(b.district, []);
    }
    buildingsByDistrict.get(b.district).push(b);
  }

  const districtWeight = (d) => {
    const list = buildingsByDistrict.get(d.id) || [];
    const bCount = Math.max(1, list.length, d.buildingCount || 1);
    const sloc = Math.max(100, d.sloc || 100);
    return bCount * 12 + Math.sqrt(sloc) * 0.15;
  };

  function squarify(items, x, z, w, d) {
    if (items.length === 0) return [];
    if (items.length === 1) {
      return [{ item: items[0].item, x, z, w, d }];
    }

    const totalArea = items.reduce((s, it) => s + it.weight, 0) || 1;
    const scale = (w * d) / totalArea;
    const scaled = items.map((it) => ({ item: it.item, area: it.weight * scale }));

    const results = [];
    let rx = x;
    let rz = z;
    let rw = w;
    let rd = d;
    let remaining = scaled.slice();

    const worstAspect = (row, side) => {
      if (row.length === 0 || side <= 0) return Infinity;
      const sum = row.reduce((s, r) => s + r.area, 0);
      let maxA = 0;
      let minA = Infinity;
      for (const r of row) {
        if (r.area > maxA) maxA = r.area;
        if (r.area < minA) minA = r.area;
      }
      if (minA <= 0) return Infinity;
      const s2 = side * side;
      const sum2 = sum * sum;
      return Math.max((s2 * maxA) / sum2, sum2 / (s2 * minA));
    };

    while (remaining.length > 0) {
      const horizontal = rw >= rd;
      const side = horizontal ? rd : rw;
      const row = [remaining[0]];
      let i = 1;

      while (i < remaining.length) {
        const nextRow = row.concat(remaining[i]);
        if (worstAspect(nextRow, side) <= worstAspect(row, side)) {
          row.push(remaining[i]);
          i++;
        } else {
          break;
        }
      }

      const rowSum = row.reduce((s, r) => s + r.area, 0);
      const thickness = side > 0 ? rowSum / side : 0;

      let offset = 0;
      for (const r of row) {
        const len = thickness > 0 ? r.area / thickness : 0;
        if (horizontal) {
          results.push({ item: r.item, x: rx, z: rz + offset, w: thickness, d: len });
        } else {
          results.push({ item: r.item, x: rx + offset, z: rz, w: len, d: thickness });
        }
        offset += len;
      }

      if (horizontal) {
        rx += thickness;
        rw = Math.max(0, rw - thickness);
      } else {
        rz += thickness;
        rd = Math.max(0, rd - thickness);
      }

      remaining = remaining.slice(row.length);
    }

    return results;
  }

  const CORE_IDS = new Set(['packages', 'apps']);
  const MID_IDS = new Set(['scripts', 'infra', 'native', 'oxlint-plugin-t3code', 'evals']);

  const coreDistricts = [];
  const midDistricts = [];
  const frontDistricts = [];

  for (const d of rawDistricts) {
    if (CORE_IDS.has(d.id)) {
      coreDistricts.push(d);
    } else if (MID_IDS.has(d.id)) {
      midDistricts.push(d);
    } else {
      frontDistricts.push(d);
    }
  }

  const MASTER_W = 480;
  const MASTER_D = 420;
  const startX = -MASTER_W / 2;
  const startZ = -MASTER_D / 2;

  const districts = [];
  const districtRectMap = new Map();

  if (coreDistricts.length > 0) {
    coreDistricts.sort((a, b) => (a.id === 'packages' ? -1 : b.id === 'packages' ? 1 : a.id.localeCompare(b.id)));
    midDistricts.sort((a, b) => districtWeight(b) - districtWeight(a) || a.id.localeCompare(b.id));
    frontDistricts.sort((a, b) => districtWeight(b) - districtWeight(a) || a.id.localeCompare(b.id));

    const zones = [
      { list: coreDistricts, depth: 190 },
      { list: midDistricts, depth: 100 },
      { list: frontDistricts, depth: 98 },
    ].filter((z) => z.list.length > 0);

    const totalZoneDepth = zones.reduce((acc, z) => acc + z.depth, 0) + Math.max(0, zones.length - 1) * GAP;
    let cursorZ = startZ + (MASTER_D - totalZoneDepth) / 2;

    for (const zone of zones) {
      const count = zone.list.length;
      const availW = MASTER_W - Math.max(0, count - 1) * GAP;
      const weights = zone.list.map(districtWeight);
      const totalW = weights.reduce((a, b) => a + b, 0) || 1;

      let cursorX = startX;
      for (let i = 0; i < count; i++) {
        const d = zone.list[i];
        const w = Math.max(24, (weights[i] / totalW) * availW);
        const depth = zone.depth;
        const cx = cursorX + w / 2;
        const cz = cursorZ + depth / 2;

        const distObj = {
          id: d.id,
          label: d.label || d.id.toUpperCase(),
          category: d.category || 'SYS',
          x: cx,
          z: cz,
          w,
          d: depth,
          labelPos: { x: cx, z: cz - depth / 2 + 4 },
        };

        districts.push(distObj);
        districtRectMap.set(d.id, {
          minX: cursorX + PAD,
          minZ: cursorZ + PAD,
          w: Math.max(4, w - PAD * 2),
          d: Math.max(4, depth - PAD * 2),
        });

        cursorX += w + GAP;
      }
      cursorZ += zone.depth + GAP;
    }
  } else {
    const sortedDistricts = rawDistricts
      .slice()
      .sort((a, b) => districtWeight(b) - districtWeight(a) || a.id.localeCompare(b.id));

    const weightedDistricts = sortedDistricts.map((d) => ({
      item: d,
      weight: districtWeight(d),
    }));

    const cells = squarify(weightedDistricts, startX, startZ, MASTER_W, MASTER_D);

    for (const cell of cells) {
      const d = cell.item;
      const w = Math.max(24, cell.w - GAP);
      const depth = Math.max(24, cell.d - GAP);
      const cx = cell.x + cell.w / 2;
      const cz = cell.z + cell.d / 2;

      const distObj = {
        id: d.id,
        label: d.label || d.id.toUpperCase(),
        category: d.category || 'SYS',
        x: cx,
        z: cz,
        w,
        d: depth,
        labelPos: { x: cx, z: cz - depth / 2 + 4 },
      };

      districts.push(distObj);
      districtRectMap.set(d.id, {
        minX: cx - w / 2 + PAD,
        minZ: cz - depth / 2 + PAD,
        w: Math.max(4, w - PAD * 2),
        d: Math.max(4, depth - PAD * 2),
      });
    }
  }

  const buildings = [];
  const buildingMap = new Map();

  for (const d of districts) {
    const rect = districtRectMap.get(d.id);
    const list = (buildingsByDistrict.get(d.id) || []).slice();
    list.sort((a, b) => (b.sloc || 0) - (a.sloc || 0) || a.id.localeCompare(b.id));

    const weighted = list.map((b) => ({
      item: b,
      weight: Math.max(1, Math.sqrt(Math.max(1, b.files || 1)) * Math.log(Math.max(10, b.sloc || 10))),
    }));

    const cells = squarify(weighted, rect.minX, rect.minZ, rect.w, rect.d);

    for (const cell of cells) {
      const b = cell.item;
      const bw = Math.max(2, cell.w - BGAP);
      const bd = Math.max(2, cell.d - BGAP);
      const bx = cell.x + cell.w / 2;
      const bz = cell.z + cell.d / 2;

      const logSloc = Math.log10(Math.max(10, b.sloc || 10));
      const floors = Math.max(1, b.floors || 1);
      const bh = Math.min(118, Math.max(12, floors * 14 + logSloc * 6));

      const bObj = {
        id: b.id,
        name: b.name,
        district: b.district,
        category: b.category,
        form: b.form,
        files: b.files,
        bytes: b.bytes,
        sloc: b.sloc,
        floors: b.floors,
        introStep: b.introStep,
        x: bx,
        z: bz,
        w: bw,
        d: bd,
        h: bh,
      };

      buildings.push(bObj);
      buildingMap.set(bObj.id, bObj);
    }
  }

  // Mark 1-2 central landmark hubs with hasBeacon
  const infraBuildings = buildings.filter((b) => b.district === 'infra').sort((a, b) => (b.sloc || 0) - (a.sloc || 0));
  if (infraBuildings.length > 0) {
    infraBuildings[0].hasBeacon = true;
  }

  const sharedPackages = buildings
    .filter((b) => b.id.startsWith('packages/shared'))
    .sort((a, b) => (b.sloc || 0) - (a.sloc || 0));
  if (sharedPackages.length > 0) {
    sharedPackages[0].hasBeacon = true;
  } else {
    const pkgBuildings = buildings.filter((b) => b.district === 'packages').sort((a, b) => (b.sloc || 0) - (a.sloc || 0));
    if (pkgBuildings.length > 0) {
      pkgBuildings[0].hasBeacon = true;
    }
  }

  const links = [];
  for (const link of rawLinks) {
    const fromB = buildingMap.get(link.from);
    const toB = buildingMap.get(link.to);
    if (!fromB || !toB) continue;

    const resolved = {
      from: link.from,
      to: link.to,
      kind: link.kind,
      dep: link.dep,
      fromB,
      toB,
    };

    if (link.kind === 'conduit') {
      const midZ = (fromB.z + toB.z) / 2;
      resolved.conduitPath = [
        { x: fromB.x, z: fromB.z },
        { x: fromB.x, z: midZ },
        { x: toB.x, z: midZ },
        { x: toB.x, z: toB.z },
      ];
    }

    links.push(resolved);
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let maxH = 0;

  for (const d of districts) {
    minX = Math.min(minX, d.x - d.w / 2);
    maxX = Math.max(maxX, d.x + d.w / 2);
    minZ = Math.min(minZ, d.z - d.d / 2);
    maxZ = Math.max(maxZ, d.z + d.d / 2);
  }
  for (const b of buildings) {
    maxH = Math.max(maxH, b.h);
  }

  if (!Number.isFinite(minX)) {
    minX = -240;
    maxX = 240;
    minZ = -210;
    maxZ = 210;
  }

  return {
    bounds: { minX, maxX, minZ, maxZ, maxH },
    districts,
    buildings,
    buildingMap,
    links,
  };
}