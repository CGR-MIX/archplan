import fs from 'node:fs/promises';
import path from 'node:path';
import { extractGitHistory } from './gitHistory.js';

const DEFAULT_IGNORES = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  '.next',
  'coverage',
  '.turbo',
  'target',
  '__pycache__',
  '.venv',
  'vendor',
  '.repos',
]);

const EXT_TO_LANG = {
  '.ts': 'TYPESCRIPT',
  '.mts': 'TYPESCRIPT',
  '.cts': 'TYPESCRIPT',
  '.tsx': 'TSX',
  '.js': 'JAVASCRIPT',
  '.mjs': 'JAVASCRIPT',
  '.cjs': 'JAVASCRIPT',
  '.jsx': 'JAVASCRIPT',
  '.py': 'PYTHON',
  '.go': 'GO',
  '.rs': 'RUST',
  '.swift': 'SWIFT',
  '.css': 'CSS',
  '.scss': 'CSS',
  '.sass': 'CSS',
  '.less': 'CSS',
  '.json': 'JSON',
  '.md': 'MARKDOWN',
  '.mdx': 'MARKDOWN',
  '.sh': 'SHELL',
  '.bash': 'SHELL',
  '.zsh': 'SHELL',
  '.html': 'HTML',
  '.htm': 'HTML',
  '.yaml': 'YAML',
  '.yml': 'YAML',
  '.sql': 'SQL',
};

const BINARY_EXTS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico', '.svg', '.bmp', '.tiff',
  '.woff', '.woff2', '.ttf', '.eot', '.otf',
  '.zip', '.tar', '.gz', '.bz2', '.7z', '.rar',
  '.pdf', '.exe', '.dll', '.so', '.dylib', '.bin', '.wasm',
  '.mp3', '.mp4', '.wav', '.avi', '.mov', '.mkv',
  '.db', '.sqlite', '.sqlite3', '.lock',
]);

function isBinaryBuffer(buf) {
  const len = Math.min(buf.length, 4096);
  for (let i = 0; i < len; i++) {
    if (buf[i] === 0) return true;
  }
  return false;
}

function classifyCategory(relPath, ext = '') {
  const lower = relPath.toLowerCase();
  const extLower = ext.toLowerCase();

  if (
    ['.tsx', '.jsx', '.vue', '.svelte', '.css', '.scss', '.sass', '.less', '.html'].includes(extLower) ||
    /(^|\/)(ui|web|client|frontend|components|views|pages|styles|app|desktop|mobile)(\/|$)/.test(lower)
  ) {
    return 'UI';
  }

  if (
    ['.sql', '.prisma', '.graphql', '.gql'].includes(extLower) ||
    /(^|\/)(data|db|schema|model|models|sql|contracts|types|shared|store|state|evals)(\/|$)/.test(lower)
  ) {
    return 'DAT';
  }

  if (
    ['.json', '.yaml', '.yml', '.toml', '.env', '.ini'].includes(extLower) ||
    /(^|\/)(config|cfg|lint|patches|settings)(\/|$)/.test(lower) ||
    /(package\.json|tsconfig.*\.json|\.eslintrc|\.prettierrc)/.test(lower)
  ) {
    return 'CFG';
  }

  if (
    ['.sh', '.bash', '.zsh', '.dockerfile'].includes(extLower) ||
    /(^|\/)(infra|scripts|ci|\.github|docker|deploy|packaging|bin|cli|terraform)(\/|$)/.test(lower) ||
    lower.endsWith('dockerfile')
  ) {
    return 'INF';
  }

  return 'SYS';
}

function assignForm(category, filesCount, sloc) {
  if (category === 'DAT') return 'monolith';
  if (category === 'INF') return 'spire';
  if (category === 'CFG') return 'pavilion';
  if (category === 'UI') return filesCount >= 3 || sloc >= 200 ? 'block' : 'pavilion';
  // SYS
  if (sloc >= 600 || filesCount >= 8) return 'tower';
  return 'block';
}

function hashCode(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function getBuildingKey(relPath) {
  const parts = relPath.split('/');
  if (parts.length === 1) {
    return { district: 'root', buildingId: `root/${parts[0]}`, name: parts[0] };
  }
  const district = parts[0];
  if (parts.length === 2) {
    return { district, buildingId: `${district}/${parts[1]}`, name: parts[1] };
  }
  // Up to 2 levels deep inside top-level folder (e.g. packages/core/server -> packages/core)
  // Wait: if parts = ['packages', 'core', 'server', 'index.ts'], depth 2 inside top-level is parts[1]/parts[2] or parts[1]?
  // "up to 2 levels deep inside a top-level folder, e.g., src/cli, packages/core"
  const sub = parts[1];
  return {
    district,
    buildingId: `${district}/${sub}`,
    name: sub,
  };
}

export async function scanRepository(targetDir, options = {}) {
  const {
    maxCommits = 100,
    projectName,
    ignore = [],
    maxBuildings = 180,
  } = options;

  const rootDir = path.resolve(targetDir);
  const ignoreSet = new Set([...DEFAULT_IGNORES, ...ignore]);

  const langCounts = new Map();
  const fileRecords = [];
  const packageJsonFiles = [];

  async function walk(currentDir) {
    let entries;
    try {
      entries = await fs.readdir(currentDir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      if (ignoreSet.has(entry.name)) continue;
      if (entry.name.startsWith('.') && entry.name !== '.github') continue;
      if (entry.name === 'standalone.html' || entry.name === 'archplan.json' || entry.name.endsWith('-arch-standalone.html')) continue;

      const fullPath = path.join(currentDir, entry.name);
      if (entry.isSymbolicLink()) continue;

      if (entry.isDirectory()) {
        await walk(fullPath);
      } else if (entry.isFile()) {
        const relPath = path.relative(rootDir, fullPath).split(path.sep).join('/');
        const ext = path.extname(entry.name).toLowerCase();

        let stat;
        try {
          stat = await fs.stat(fullPath);
        } catch {
          continue;
        }

        const bytes = stat.size;
        let sloc = 0;
        let content = null;

        if (!BINARY_EXTS.has(ext) && bytes <= 2 * 1024 * 1024) {
          try {
            const buf = await fs.readFile(fullPath);
            if (!isBinaryBuffer(buf)) {
              content = buf.toString('utf8');
              sloc = content.split(/\r?\n/).filter((l) => l.trim().length > 0).length;
            }
          } catch {
            // ignore unreadable files
          }
        }

        const lang = EXT_TO_LANG[ext];
        if (lang) {
          langCounts.set(lang, (langCounts.get(lang) || 0) + 1);
        }

        if (entry.name === 'package.json' && content) {
          packageJsonFiles.push({ relPath, content });
        }

        fileRecords.push({
          relPath,
          ext,
          bytes,
          sloc,
          content,
        });
      }
    }
  }

  await walk(rootDir);

  // Group files into districts and buildings
  const districtMap = new Map();
  const fileToBuildingId = new Map();

  for (const file of fileRecords) {
    const { district, buildingId, name } = getBuildingKey(file.relPath);
    if (!districtMap.has(district)) {
      districtMap.set(district, {
        id: district,
        label: district.toUpperCase(),
        files: 0,
        sloc: 0,
        buildingsMap: new Map(),
      });
    }
    const d = districtMap.get(district);
    d.files += 1;
    d.sloc += file.sloc;

    if (!d.buildingsMap.has(buildingId)) {
      d.buildingsMap.set(buildingId, {
        id: buildingId,
        name,
        district,
        files: 0,
        bytes: 0,
        sloc: 0,
        filePaths: [],
      });
    }
    const b = d.buildingsMap.get(buildingId);
    b.files += 1;
    b.bytes += file.bytes;
    b.sloc += file.sloc;
    b.filePaths.push(file.relPath);
    fileToBuildingId.set(file.relPath, buildingId);
  }

  // Cap total buildings at maxBuildings by merging tiny sibling modules into <district>/misc
  let totalBuildings = 0;
  for (const d of districtMap.values()) {
    totalBuildings += d.buildingsMap.size;
  }

  if (totalBuildings > maxBuildings) {
    const allBuildings = [];
    for (const d of districtMap.values()) {
      for (const b of d.buildingsMap.values()) {
        allBuildings.push(b);
      }
    }
    allBuildings.sort((a, b) => a.sloc - b.sloc || a.files - b.files);

    let toRemove = totalBuildings - maxBuildings;
    for (const b of allBuildings) {
      if (toRemove <= 0) break;
      const d = districtMap.get(b.district);
      if (!d || d.buildingsMap.size <= 1) continue;
      if (b.id === `${b.district}/misc`) continue;

      const miscId = `${b.district}/misc`;
      if (!d.buildingsMap.has(miscId)) {
        d.buildingsMap.set(miscId, {
          id: miscId,
          name: 'misc',
          district: b.district,
          files: 0,
          bytes: 0,
          sloc: 0,
          filePaths: [],
        });
      } else {
        toRemove -= 1;
      }

      const misc = d.buildingsMap.get(miscId);
      misc.files += b.files;
      misc.bytes += b.bytes;
      misc.sloc += b.sloc;
      for (const fp of b.filePaths) {
        misc.filePaths.push(fp);
        fileToBuildingId.set(fp, miscId);
      }
      d.buildingsMap.delete(b.id);
      if (misc.files > b.files) {
        // already existed
      } else {
        // created new misc, net reduction is 0 unless another merges into it
      }
    }
  }

  // Compute max SLOC for log-scaled floors
  let maxBuildingSloc = 1;
  let totalSloc = 0;
  const finalBuildings = [];

  for (const d of districtMap.values()) {
    totalSloc += d.sloc;
    for (const b of d.buildingsMap.values()) {
      if (b.sloc > maxBuildingSloc) maxBuildingSloc = b.sloc;
      finalBuildings.push(b);
    }
  }

  const logMax = Math.log1p(maxBuildingSloc);
  const totalBCount = finalBuildings.length || 1;

  // Finalize districts and buildings
  const districts = [];
  let buildingIdx = 0;

  for (const d of districtMap.values()) {
    const catCounts = { SYS: 0, UI: 0, DAT: 0, CFG: 0, INF: 0 };
    const buildings = [];

    for (const b of d.buildingsMap.values()) {
      const repPath = b.filePaths[0] || b.id;
      const repExt = path.extname(repPath);
      const category = classifyCategory(b.id, repExt);
      catCounts[category] += b.sloc || 1;

      const form = assignForm(category, b.files, b.sloc);
      const ratio = logMax > 0 ? Math.log1p(b.sloc) / logMax : 0;
      const floors = Math.max(1, Math.min(6, Math.round(1 + ratio * 5)));
      const introStep = Number(((buildingIdx / totalBCount) * 0.75).toFixed(3));
      buildingIdx += 1;

      buildings.push({
        id: b.id,
        name: b.name,
        district: b.district,
        category,
        form,
        files: b.files,
        bytes: b.bytes,
        sloc: b.sloc,
        floors,
        introStep,
      });
    }

    buildings.sort((a, b) => b.sloc - a.sloc);

    let dominantCat = 'SYS';
    let maxCatScore = -1;
    for (const [cat, score] of Object.entries(catCounts)) {
      if (score > maxCatScore) {
        maxCatScore = score;
        dominantCat = cat;
      }
    }

    districts.push({
      id: d.id,
      label: d.label,
      files: d.files,
      sloc: d.sloc,
      category: dominantCat,
      buildings,
    });
  }

  districts.sort((a, b) => b.sloc - a.sloc);

  // Parse dependency / import links
  const buildingDistrictMap = new Map();
  for (const d of districts) {
    for (const b of d.buildings) {
      buildingDistrictMap.set(b.id, d.id);
    }
  }

  const pkgNameToBuilding = new Map();
  const parsedPkgs = [];
  for (const pkgFile of packageJsonFiles) {
    try {
      const parsed = JSON.parse(pkgFile.content);
      const bId = fileToBuildingId.get(pkgFile.relPath);
      if (parsed.name && bId) {
        pkgNameToBuilding.set(parsed.name, bId);
        parsedPkgs.push({ parsed, fromId: bId });
      }
    } catch {
      // ignore invalid package.json
    }
  }

  const linkMap = new Map();
  function addLink(from, to, dep) {
    if (!from || !to || from === to) return;
    const fromDistrict = buildingDistrictMap.get(from);
    const toDistrict = buildingDistrictMap.get(to);
    if (!fromDistrict || !toDistrict) return;
    const key = `${from}->${to}`;
    if (linkMap.has(key)) return;
    linkMap.set(key, {
      from,
      to,
      kind: fromDistrict === toDistrict ? 'conduit' : 'viaduct',
      dep,
    });
  }

  // 1) package.json workspace dependencies
  for (const { parsed, fromId } of parsedPkgs) {
    const deps = {
      ...(parsed.dependencies || {}),
      ...(parsed.devDependencies || {}),
      ...(parsed.peerDependencies || {}),
    };
    for (const depName of Object.keys(deps)) {
      const targetId = pkgNameToBuilding.get(depName);
      if (targetId) {
        addLink(fromId, targetId, depName);
      }
    }
  }

  // 2) Source file imports
  const jsImportRe = /(?:import\s+[\s\S]*?\s+from\s+['"]([^'"]+)['"]|require\(\s*['"]([^'"]+)['"]\s*\))/g;
  const pyImportRe = /(?:^|\n)\s*(?:from\s+([.\w]+)\s+import|import\s+([\w.]+))/g;

  for (const file of fileRecords) {
    if (!file.content) continue;
    const fromId = fileToBuildingId.get(file.relPath);
    if (!fromId) continue;

    const ext = file.ext;
    if (['.js', '.mjs', '.cjs', '.jsx', '.ts', '.mts', '.cts', '.tsx'].includes(ext)) {
      let m;
      jsImportRe.lastIndex = 0;
      while ((m = jsImportRe.exec(file.content)) !== null) {
        const spec = m[1] || m[2];
        if (!spec) continue;
        if (spec.startsWith('.')) {
          const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(file.relPath), spec));
          const candidates = [
            resolved,
            `${resolved}.ts`,
            `${resolved}.tsx`,
            `${resolved}.js`,
            `${resolved}.jsx`,
            `${resolved}/index.ts`,
            `${resolved}/index.js`,
          ];
          for (const cand of candidates) {
            const targetId = fileToBuildingId.get(cand);
            if (targetId) {
              addLink(fromId, targetId, spec);
              break;
            }
          }
        } else if (pkgNameToBuilding.has(spec)) {
          addLink(fromId, pkgNameToBuilding.get(spec), spec);
        }
      }
    } else if (ext === '.py') {
      let m;
      pyImportRe.lastIndex = 0;
      while ((m = pyImportRe.exec(file.content)) !== null) {
        const mod = (m[1] || m[2] || '').replace(/^\.+/, '');
        if (!mod) continue;
        const modPath = mod.split('.').join('/');
        for (const [fp, targetId] of fileToBuildingId.entries()) {
          if (fp.endsWith(`${modPath}.py`) || fp.endsWith(`${modPath}/__init__.py`)) {
            addLink(fromId, targetId, mod);
            break;
          }
        }
      }
    }
  }

  // Cap at 220 links, prioritizing viaducts
  const allLinks = Array.from(linkMap.values());
  allLinks.sort((a, b) => {
    if (a.kind === b.kind) return 0;
    return a.kind === 'viaduct' ? -1 : 1;
  });
  const links = allLinks.slice(0, 220);

  let viaductsCount = 0;
  let conduitsCount = 0;
  for (const l of links) {
    if (l.kind === 'viaduct') viaductsCount += 1;
    else conduitsCount += 1;
  }

  const languages = Array.from(langCounts.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count);

  const gitInfo = await extractGitHistory(rootDir, { maxCommits });
  const commits = gitInfo.commits || [];
  const baseName = projectName || path.basename(rootDir) || 'REPOSITORY';
  const h = hashCode(baseName);
  const dwgNum = String(h % 1000000).padStart(6, '0');
  const projNum = String(h % 10000).padStart(4, '0');

  return {
    meta: {
      project: baseName.toUpperCase(),
      subtitle: 'ARCHITECTURAL PLAN',
      dwgId: `DWG VM-${dwgNum}`,
      projection: 'AXONOMETRIC',
      projectNumber: `PROJECT #${projNum}`,
      scale: '1:100 · ARCHIVAL RAG',
      repo: gitInfo.repoName || baseName,
      totalCommitsApprox: gitInfo.totalCommitsApprox || commits.length,
      totalSloc,
      districtsCount: districts.length,
      buildingsCount: finalBuildings.length,
      viaductsCount,
      conduitsCount,
      languages,
    },
    districts,
    links,
    commits,
  };
}
