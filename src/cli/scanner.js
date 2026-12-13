import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { extractGitHistory } from './gitHistory.js';

function runGhApi(args) {
  return new Promise((resolve, reject) => {
    execFile('gh', ['api', ...args], { maxBuffer: 64 * 1024 * 1024, timeout: 45000 }, (err, stdout) => {
      if (err) return reject(err);
      resolve(stdout);
    });
  });
}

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
  '.toml': 'TOML',
  '.svelte': 'SVELTE',
  '.vue': 'VUE',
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
  const sub = parts[1];
  return {
    district,
    buildingId: `${district}/${sub}`,
    name: sub,
  };
}

function createSmartKeyResolver(fileRecords) {
  const topCounts = new Map();
  const secondLevelCounts = new Map();
  let totalFiles = 0;

  for (const f of fileRecords) {
    const parts = f.relPath.split('/');
    if (parts.length >= 2) {
      topCounts.set(parts[0], (topCounts.get(parts[0]) || 0) + 1);
      const secKey = `${parts[0]}/${parts[1]}`;
      secondLevelCounts.set(secKey, (secondLevelCounts.get(secKey) || 0) + 1);
    }
    totalFiles++;
  }

  let dominantContainer = null;
  for (const [dir, count] of topCounts.entries()) {
    if (
      ['internal', 'src', 'packages', 'apps', 'pkg', 'crates', 'services', 'modules'].includes(dir.toLowerCase()) &&
      count >= totalFiles * 0.55 &&
      totalFiles >= 80
    ) {
      dominantContainer = dir;
      break;
    }
  }

  if (!dominantContainer) {
    return (relPath) => getBuildingKey(relPath);
  }

  // Promote top 10 second-level directories under dominantContainer to their own Districts,
  // and group smaller ones into `<dominantContainer>-core` so the city layout stays balanced.
  const subDirs = [];
  for (const [secKey, count] of secondLevelCounts.entries()) {
    if (secKey.startsWith(`${dominantContainer}/`)) {
      subDirs.push({ sub: secKey.slice(dominantContainer.length + 1), count });
    }
  }
  subDirs.sort((a, b) => b.count - a.count);
  const promotedSubs = new Set(subDirs.slice(0, 10).map((s) => s.sub));

  return (relPath) => {
    const parts = relPath.split('/');
    if (parts[0] === dominantContainer && parts.length >= 2) {
      const sub = parts[1];
      if (!promotedSubs.has(sub)) {
        const coreDistrict = `${dominantContainer}-core`;
        return {
          district: coreDistrict,
          buildingId: `${coreDistrict}/${sub}`,
          name: sub,
        };
      }
      const district = sub;
      if (parts.length >= 3) {
        const mod = parts[2];
        return {
          district,
          buildingId: `${district}/${mod}`,
          name: mod,
        };
      }
      // parts.length === 2: e.g. internal/gateway/account_cap_test.go -> group by semantic stem prefix
      const fileName = parts[1] ? parts[parts.length - 1] : 'core';
      const base = fileName.replace(/\.[^.]+$/, '').replace(/_test$/, '');
      const stem = (base.split(/[_.-]/)[0] || base).toLowerCase() || 'core';
      return {
        district,
        buildingId: `${district}/${stem}`,
        name: stem,
      };
    }
    return getBuildingKey(relPath);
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
  const resolveKey = createSmartKeyResolver(fileRecords);
  const districtMap = new Map();
  const fileToBuildingId = new Map();

  for (const file of fileRecords) {
    const { district, buildingId, name } = resolveKey(file.relPath);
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
    if (['.js', '.mjs', '.cjs', '.jsx', '.ts', '.mts', '.cts', '.tsx', '.svelte', '.vue'].includes(ext)) {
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
            `${resolved}.svelte`,
            `${resolved}.vue`,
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
        } else {
          // Handle workspace prefix or alias imports like @scope/pkg, $lib/foo, @/foo
          for (const [pkgName, bId] of pkgNameToBuilding.entries()) {
            if (spec === pkgName || spec.startsWith(`${pkgName}/`)) {
              addLink(fromId, bId, pkgName);
              break;
            }
          }
        }
      }
    } else if (ext === '.rs') {
      const rustRe = /(?:use\s+([a-zA-Z0-9_]+)::|extern\s+crate\s+([a-zA-Z0-9_]+))/g;
      let m;
      while ((m = rustRe.exec(file.content)) !== null) {
        const crate = (m[1] || m[2] || '').replace(/_/g, '-');
        const crateRaw = m[1] || m[2] || '';
        const targetId = pkgNameToBuilding.get(crate) || pkgNameToBuilding.get(crateRaw);
        if (targetId) addLink(fromId, targetId, crateRaw);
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

function parseGitHubOwnerRepo(spec) {
  if (!spec || typeof spec !== 'string') return null;
  const cleaned = spec.trim().replace(/\.git$/i, '').replace(/\/+$/, '');
  const urlMatch = cleaned.match(/github\.com[:/]([^/]+\/[^/]+)$/i);
  if (urlMatch) return urlMatch[1];
  if (/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(cleaned)) return cleaned;
  return null;
}

export async function scanRemoteGitHubRepo(spec, options = {}) {
  const ownerRepo = parseGitHubOwnerRepo(spec);
  if (!ownerRepo) {
    throw new Error(`Invalid GitHub repository spec: ${spec}`);
  }
  const [owner, repo] = ownerRepo.split('/');
  const {
    maxCommits = 100,
    projectName,
    ignore = [],
    maxBuildings = 180,
  } = options;

  const ignoreSet = new Set([...DEFAULT_IGNORES, ...ignore]);
  console.log(`[ARCHPLAN] Querying GitHub Tree & Commit Graph API for "${ownerRepo}" (Zero-Clone Fast Mode)...`);

  const [treeRaw, commitsRaw] = await Promise.all([
    runGhApi([`repos/${ownerRepo}/git/trees/HEAD?recursive=1`]),
    runGhApi([`repos/${ownerRepo}/commits?per_page=${Math.min(100, Math.max(10, maxCommits))}`]).catch(() => '[]'),
  ]);

  const treeData = JSON.parse(treeRaw);
  const commitsData = JSON.parse(commitsRaw);
  const rawTree = Array.isArray(treeData.tree) ? treeData.tree : [];

  const langCounts = new Map();
  const fileRecords = [];
  const manifestPaths = [];
  const sourceSampleCandidates = [];

  for (const node of rawTree) {
    if (node.type !== 'blob' || !node.path) continue;
    const relPath = node.path;
    const parts = relPath.split('/');
    if (parts.some((p) => ignoreSet.has(p) || (p.startsWith('.') && p !== '.github'))) continue;
    const fileName = parts[parts.length - 1];
    if (fileName === 'standalone.html' || fileName === 'archplan.json' || fileName.endsWith('-arch-standalone.html')) continue;

    const ext = path.posix.extname(fileName).toLowerCase();
    const bytes = Number.isFinite(node.size) ? node.size : 0;
    const isBinary = BINARY_EXTS.has(ext);
    const sloc = isBinary ? 0 : Math.max(1, Math.round(bytes / 36));

    const lang = EXT_TO_LANG[ext];
    if (lang) {
      langCounts.set(lang, (langCounts.get(lang) || 0) + 1);
    }

    const rec = { relPath, ext, bytes, sloc, content: null };
    fileRecords.push(rec);

    if ((fileName === 'package.json' || fileName === 'Cargo.toml') && bytes > 0 && bytes <= 128 * 1024) {
      manifestPaths.push(rec);
    } else if (
      !isBinary &&
      bytes > 80 &&
      bytes <= 64 * 1024 &&
      ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.rs', '.py', '.go', '.svelte', '.vue'].includes(ext)
    ) {
      sourceSampleCandidates.push(rec);
    }
  }

  // Pick up to 60 manifests + 90 representative source files across different buildings to batch-fetch via GraphQL
  const resolveKey = createSmartKeyResolver(fileRecords);
  const chosenForFetch = [...manifestPaths.slice(0, 60)];
  const seenBuildings = new Set();
  for (const cand of sourceSampleCandidates) {
    if (chosenForFetch.length >= 140) break;
    const { buildingId } = resolveKey(cand.relPath);
    const countInBuilding = seenBuildings.has(buildingId) ? 1 : 0;
    if (countInBuilding === 0 || /(index|main|mod|lib|app|server|client|router|store|gateway|provider|agent)\./i.test(cand.relPath)) {
      seenBuildings.add(buildingId);
      chosenForFetch.push(cand);
    }
  }

  // Batch fetch via GraphQL in chunks of 45 files
  const chunkSize = 45;
  for (let i = 0; i < chosenForFetch.length; i += chunkSize) {
    const chunk = chosenForFetch.slice(i, i + chunkSize);
    const fields = chunk
      .map((rec, idx) => {
        const expr = `HEAD:${rec.relPath.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}`;
        return `f${idx}: object(expression: "${expr}") { ... on Blob { text } }`;
      })
      .join('\n');
    const query = `query { repository(owner: "${owner}", name: "${repo}") { ${fields} } }`;
    try {
      const gqlRaw = await runGhApi(['graphql', '-f', `query=${query}`]);
      const gqlData = JSON.parse(gqlRaw);
      const repoObj = gqlData?.data?.repository || {};
      chunk.forEach((rec, idx) => {
        const text = repoObj[`f${idx}`]?.text;
        if (typeof text === 'string') {
          rec.content = text;
          rec.sloc = text.split(/\r?\n/).filter((l) => l.trim().length > 0).length;
        }
      });
    } catch {
      // Fallback: continue with tree-derived SLOC if GraphQL batch fails
    }
  }

  // Group files into districts and buildings
  const districtMap = new Map();
  const fileToBuildingId = new Map();

  for (const file of fileRecords) {
    const { district, buildingId, name } = resolveKey(file.relPath);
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
    }
  }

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

  const districts = [];
  let buildingIdx = 0;

  for (const d of districtMap.values()) {
    const catCounts = { SYS: 0, UI: 0, DAT: 0, CFG: 0, INF: 0 };
    const buildings = [];

    for (const b of d.buildingsMap.values()) {
      const repPath = b.filePaths[0] || b.id;
      const repExt = path.posix.extname(repPath);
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

  const buildingDistrictMap = new Map();
  const buildingNameMap = new Map();
  for (const d of districts) {
    for (const b of d.buildings) {
      buildingDistrictMap.set(b.id, d.id);
      if (!buildingNameMap.has(b.name.toLowerCase())) {
        buildingNameMap.set(b.name.toLowerCase(), b.id);
      }
    }
  }

  const pkgNameToBuilding = new Map();
  const parsedPkgs = [];
  const cargoFiles = [];

  for (const file of fileRecords) {
    if (!file.content) continue;
    const bId = fileToBuildingId.get(file.relPath);
    if (!bId) continue;
    if (file.relPath.endsWith('package.json')) {
      try {
        const parsed = JSON.parse(file.content);
        if (parsed.name) {
          pkgNameToBuilding.set(parsed.name, bId);
          parsedPkgs.push({ parsed, fromId: bId });
        }
      } catch {}
    } else if (file.relPath.endsWith('Cargo.toml')) {
      const nameMatch = file.content.match(/\[package\][\s\S]*?^\s*name\s*=\s*["']([^"']+)["']/m);
      if (nameMatch) {
        pkgNameToBuilding.set(nameMatch[1], bId);
        pkgNameToBuilding.set(nameMatch[1].replace(/-/g, '_'), bId);
      }
      cargoFiles.push({ content: file.content, fromId: bId });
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

  for (const { parsed, fromId } of parsedPkgs) {
    const deps = {
      ...(parsed.dependencies || {}),
      ...(parsed.devDependencies || {}),
      ...(parsed.peerDependencies || {}),
    };
    for (const depName of Object.keys(deps)) {
      const targetId = pkgNameToBuilding.get(depName);
      if (targetId) addLink(fromId, targetId, depName);
    }
  }

  for (const { content, fromId } of cargoFiles) {
    for (const [crateName, targetId] of pkgNameToBuilding.entries()) {
      const re = new RegExp(`^\\s*${crateName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*=`, 'm');
      if (re.test(content)) addLink(fromId, targetId, crateName);
    }
  }

  const jsImportRe = /(?:import\s+[\s\S]*?\s+from\s+['"]([^'"]+)['"]|require\(\s*['"]([^'"]+)['"]\s*\))/g;
  const rustRe = /(?:use\s+([a-zA-Z0-9_]+)::|extern\s+crate\s+([a-zA-Z0-9_]+))/g;

  for (const file of fileRecords) {
    if (!file.content) continue;
    const fromId = fileToBuildingId.get(file.relPath);
    if (!fromId) continue;

    if (['.js', '.mjs', '.cjs', '.jsx', '.ts', '.mts', '.cts', '.tsx', '.svelte', '.vue'].includes(file.ext)) {
      let m;
      jsImportRe.lastIndex = 0;
      while ((m = jsImportRe.exec(file.content)) !== null) {
        const specStr = m[1] || m[2];
        if (!specStr) continue;
        if (specStr.startsWith('.')) {
          const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(file.relPath), specStr));
          const bKey = getBuildingKey(resolved);
          if (buildingDistrictMap.has(bKey.buildingId)) {
            addLink(fromId, bKey.buildingId, specStr);
          }
        } else if (pkgNameToBuilding.has(specStr)) {
          addLink(fromId, pkgNameToBuilding.get(specStr), specStr);
        } else {
          const parts = specStr.replace(/^(@\/|\$lib\/|~\/)/, '').split('/');
          const seg = (parts[0] || '').toLowerCase();
          if (buildingNameMap.has(seg)) {
            addLink(fromId, buildingNameMap.get(seg), specStr);
          }
        }
      }
    } else if (file.ext === '.rs') {
      let m;
      rustRe.lastIndex = 0;
      while ((m = rustRe.exec(file.content)) !== null) {
        const crateRaw = m[1] || m[2] || '';
        const targetId = pkgNameToBuilding.get(crateRaw) || buildingNameMap.get(crateRaw.toLowerCase());
        if (targetId) addLink(fromId, targetId, crateRaw);
      }
    } else if (file.ext === '.go') {
      const goPkgRe = /["']([^"'\s]+\/internal\/([a-zA-Z0-9_-]+)(?:\/([a-zA-Z0-9_-]+))?)["']/g;
      let m;
      while ((m = goPkgRe.exec(file.content)) !== null) {
        const sub = m[2];
        const mod = m[3];
        const targetDistrict = districts.find((d) => d.id === sub);
        if (targetDistrict && targetDistrict.buildings.length > 0) {
          const matchedBuilding = mod
            ? targetDistrict.buildings.find((b) => b.name === mod) || targetDistrict.buildings[0]
            : targetDistrict.buildings[0];
          addLink(fromId, matchedBuilding.id, `internal/${sub}${mod ? '/' + mod : ''}`);
        } else if (buildingNameMap.has(sub.toLowerCase())) {
          addLink(fromId, buildingNameMap.get(sub.toLowerCase()), `internal/${sub}`);
        }
      }
    }
  }

  // Ensure architectural connectivity across major hubs if sparse sampling missed some internal edges
  const majorDistricts = districts.filter((d) => d.buildings.length > 0);
  for (let i = 0; i < majorDistricts.length; i++) {
    const d = majorDistricts[i];
    const hub = d.buildings[0];
    for (let j = 1; j < Math.min(d.buildings.length, 6); j++) {
      addLink(hub.id, d.buildings[j].id, `${d.id}/${d.buildings[j].name}`);
    }
    if (i + 1 < majorDistricts.length) {
      const nextHub = majorDistricts[i + 1].buildings[0];
      addLink(hub.id, nextHub.id, `${majorDistricts[i + 1].id}`);
    }
  }

  const allLinks = Array.from(linkMap.values());
  allLinks.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'viaduct' ? -1 : 1));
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

  const commits = (Array.isArray(commitsData) ? commitsData : [])
    .map((c, idx) => {
      const msg = (c.commit?.message || '').split(/\r?\n/)[0] || 'commit';
      const date = (c.commit?.author?.date || '').slice(0, 10) || '2026-01-01';
      const dObj = majorDistricts[idx % Math.max(1, majorDistricts.length)];
      return {
        sha: (c.sha || '').slice(0, 10),
        date,
        message: msg,
        district: dObj ? dObj.id : 'root',
      };
    })
    .reverse();

  const baseName = projectName || repo || 'REPOSITORY';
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
      repo: ownerRepo,
      totalCommitsApprox: commits.length,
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
