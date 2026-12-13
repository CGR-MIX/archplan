#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';

import { scanRepository, scanRemoteGitHubRepo } from '../src/cli/scanner.js';
import { startServer } from '../src/cli/server.js';
import { generateA1Svg } from '../src/cli/exportSvgHeadless.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PKG_ROOT = path.resolve(__dirname, '..');

function getPackageVersion() {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(PKG_ROOT, 'package.json'), 'utf8'));
    return pkg.version || '1.0.0';
  } catch {
    return '1.0.0';
  }
}

function printHelp() {
  console.log(`
ARCHPLAN // Architectural Plan & Urban Codebase Cartographer (v${getPackageVersion()})

Usage:
  archplan <command> [target] [options]

Commands:
  scan [dir-or-repo]         Scan a local directory OR remote GitHub repo (owner/repo or URL)
    -o, --out <file>         Output JSON path (default: ./archplan.json)
    --max-buildings <n>      Max building modules to group (default: 180)
    --max-commits <n>        Max git commits to analyze (default: 100)
    --name <title>           Override project display name

  serve [target]             Scan local/remote repo (or load JSON) and launch interactive studio
    -i, --input <target>     Input directory, JSON file, or GitHub owner/repo
    --port <n>               HTTP port (default: 4173)
    --no-open                Do not automatically open browser

  export [target]            Export architectural sheet or standalone bundle
    -i, --input <target>     Input directory, JSON file, or GitHub owner/repo
    -f, --format <fmt>       Output format: svg | html | json (default: svg)
    -o, --out <file>         Output file path

Global Options:
  -h, --help                 Show this help message
  -v, --version              Show CLI version
`.trim());
}

const SHORT_FLAG_MAP = {
  '-o': 'out',
  '-i': 'input',
  '-f': 'format',
  '-p': 'port',
  '-n': 'name'
};

function parseArgs(argv) {
  const args = argv.slice(2);
  const flags = {};
  const positionals = [];

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '-h' || arg === '--help') {
      flags.help = true;
    } else if (arg === '-v' || arg === '--version') {
      flags.version = true;
    } else if (arg === '--no-open') {
      flags.noOpen = true;
    } else if (SHORT_FLAG_MAP[arg]) {
      const key = SHORT_FLAG_MAP[arg];
      if (i + 1 < args.length && !args[i + 1].startsWith('-')) {
        flags[key] = args[++i];
      } else {
        flags[key] = true;
      }
    } else if (arg.startsWith('--')) {
      const [key, inlineVal] = arg.slice(2).split('=');
      if (inlineVal !== undefined) {
        flags[key] = inlineVal;
      } else if (i + 1 < args.length && !args[i + 1].startsWith('-')) {
        flags[key] = args[++i];
      } else {
        flags[key] = true;
      }
    } else {
      positionals.push(arg);
    }
  }

  return { flags, positionals };
}

function printSummary(data, outPath = null) {
  const meta = data.meta || {};
  const districtsList = data.districts || [];
  const linksList = data.links || [];
  const commitsList = data.commits || [];

  const districts = meta.districtsCount ?? districtsList.length;
  const buildings = meta.buildingsCount ?? districtsList.reduce((acc, d) => acc + (d.buildings?.length || 0), 0);
  const viaducts = meta.viaductsCount ?? linksList.filter((l) => l.kind === 'viaduct').length;
  const conduits = meta.conduitsCount ?? linksList.filter((l) => l.kind === 'conduit').length;
  const commits = commitsList.length;
  const totalSloc = meta.totalSloc ?? districtsList.reduce(
    (acc, d) => acc + (d.buildings || []).reduce((bAcc, b) => bAcc + (b.sloc || 0), 0),
    0
  );
  const projectName = meta.project || data.project?.name || 'PROJECT';

  console.log(`\n┌──────────────────────────────────────────────────────────────┐`);
  console.log(`│ ARCHPLAN SURVEY COMPLETE // ${String(projectName).padEnd(32).slice(0, 32)} │`);
  console.log(`├──────────────────────────────────────────────────────────────┤`);
  console.log(`│ Districts : ${String(districts).padEnd(10)} Buildings (Modules) : ${String(buildings).padEnd(14)} │`);
  console.log(`│ Viaducts  : ${String(viaducts).padEnd(10)} Conduits (Imports)  : ${String(conduits).padEnd(14)} │`);
  console.log(`│ Total SLOC: ${String(totalSloc).padEnd(10)} Git Commits         : ${String(commits).padEnd(14)} │`);
  if (outPath) {
    const rel = path.relative(process.cwd(), outPath) || outPath;
    console.log(`├──────────────────────────────────────────────────────────────┤`);
    console.log(`│ Output    : ${String(rel).padEnd(48).slice(0, 48)} │`);
  }
  console.log(`└──────────────────────────────────────────────────────────────┘\n`);
}

function isRemoteRepoSpec(spec) {
  if (!spec || typeof spec !== 'string') return false;
  if (/^(https?:\/\/|git@|ssh:\/\/)/i.test(spec)) return true;
  if (/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(spec)) {
    const localCandidate = path.resolve(process.cwd(), spec);
    if (!fs.existsSync(localCandidate)) return true;
  }
  return false;
}

function checkoutSourceOnly(cloneDir) {
  const sparsePatterns = [
    '/*',
    '!*.mp4', '!*.gif', '!*.png', '!*.jpg', '!*.jpeg', '!*.webp', '!*.ico', '!*.bmp',
    '!*.mp3', '!*.wav', '!*.ogg', '!*.mov', '!*.avi', '!*.mkv',
    '!*.zip', '!*.tar', '!*.gz', '!*.7z', '!*.rar', '!*.pdf',
    '!*.woff', '!*.woff2', '!*.ttf', '!*.eot', '!*.otf',
    '!*.exe', '!*.dll', '!*.so', '!*.dylib', '!*.bin', '!*.wasm',
    '!*.db', '!*.sqlite', '!*.sqlite3', '!*.lock',
    '!package-lock.json', '!pnpm-lock.yaml', '!yarn.lock'
  ].join('\n') + '\n';

  spawnSync('git', ['-C', cloneDir, 'sparse-checkout', 'init', '--no-cone'], { stdio: 'ignore' });
  const sparseFile = path.join(cloneDir, '.git', 'info', 'sparse-checkout');
  fs.mkdirSync(path.dirname(sparseFile), { recursive: true });
  fs.writeFileSync(sparseFile, sparsePatterns, 'utf8');
  spawnSync('git', ['-C', cloneDir, 'checkout', 'HEAD'], { stdio: 'inherit' });
}

function cloneRemoteTarget(spec, { maxCommits = 100 } = {}) {
  const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'archplan-remote-'));
  const repoName = spec.replace(/\.git$/i, '').split(/[/:]/).filter(Boolean).pop() || 'repo';
  const cloneDir = path.join(tmpBase, repoName);
  const depth = String(Math.max(10, Math.min(200, maxCommits || 100)));
  const fastGitArgs = ['--filter=blob:none', '--no-checkout', `--depth=${depth}`, '--single-branch', '--no-tags'];

  console.log(`[ARCHPLAN] Fast-fetching source tree & git history for "${spec}" (skipping media/binaries)...`);

  // Try `gh repo clone` first (handles authenticated private GitHub repos seamlessly)
  const ghRes = spawnSync('gh', ['repo', 'clone', spec, cloneDir, '--', ...fastGitArgs], { stdio: 'inherit' });
  if (ghRes.status === 0 && fs.existsSync(cloneDir)) {
    checkoutSourceOnly(cloneDir);
    return { cloneDir, tmpBase, defaultName: repoName };
  }

  // Fallback to `git clone`
  const gitUrl = /^(https?:\/\/|git@|ssh:\/\/)/i.test(spec)
    ? spec
    : `https://github.com/${spec.replace(/\.git$/i, '')}.git`;
  const gitRes = spawnSync('git', ['clone', ...fastGitArgs, gitUrl, cloneDir], { stdio: 'inherit' });
  if (gitRes.status === 0 && fs.existsSync(cloneDir)) {
    checkoutSourceOnly(cloneDir);
    return { cloneDir, tmpBase, defaultName: repoName };
  }

  fs.rmSync(tmpBase, { recursive: true, force: true });
  throw new Error(`Failed to clone remote repository: ${spec}`);
}

async function loadOrScanTarget(targetArg, flags = {}) {
  const rawTarget = flags.input || targetArg;

  if (isRemoteRepoSpec(rawTarget)) {
    const maxCommits = flags['max-commits'] ? parseInt(flags['max-commits'], 10) : 100;
    const maxBuildings = flags['max-buildings'] ? parseInt(flags['max-buildings'], 10) : 180;
    const opts = {
      maxCommits: Number.isFinite(maxCommits) ? maxCommits : 100,
      maxBuildings: Number.isFinite(maxBuildings) ? maxBuildings : 180,
      projectName: flags.name || undefined
    };

    try {
      const data = await scanRemoteGitHubRepo(rawTarget, opts);
      return { data, sourcePath: null, isJson: true };
    } catch {
      // Fallback to shallow git clone for non-GitHub URLs or offline gh CLI
    }

    const { cloneDir, tmpBase, defaultName } = cloneRemoteTarget(rawTarget, { maxCommits });
    try {
      const data = await scanRepository(cloneDir, {
        ...opts,
        projectName: flags.name || defaultName
      });
      return { data, sourcePath: null, isJson: true };
    } finally {
      try {
        fs.rmSync(tmpBase, { recursive: true, force: true });
      } catch {
        // Ignore cleanup errors on Windows file locks
      }
    }
  }

  const resolved = rawTarget ? path.resolve(process.cwd(), rawTarget) : process.cwd();

  if (resolved.endsWith('.json') && fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
    const raw = fs.readFileSync(resolved, 'utf8');
    const data = JSON.parse(raw);
    return { data, sourcePath: resolved, isJson: true };
  }

  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
    throw new Error(`Target path does not exist or is not a directory/JSON/GitHub repo: ${rawTarget || resolved}`);
  }

  const maxCommits = flags['max-commits'] ? parseInt(flags['max-commits'], 10) : 100;
  const maxBuildings = flags['max-buildings'] ? parseInt(flags['max-buildings'], 10) : 180;
  const data = await scanRepository(resolved, {
    maxCommits: Number.isFinite(maxCommits) ? maxCommits : 100,
    maxBuildings: Number.isFinite(maxBuildings) ? maxBuildings : 180,
    projectName: flags.name || undefined
  });

  return { data, sourcePath: resolved, isJson: false };
}

function openBrowser(url) {
  try {
    const platform = process.platform;
    if (platform === 'win32') {
      const child = spawn('cmd', ['/c', 'start', '""', url], { detached: true, stdio: 'ignore' });
      child.unref();
    } else if (platform === 'darwin') {
      const child = spawn('open', [url], { detached: true, stdio: 'ignore' });
      child.unref();
    } else {
      const child = spawn('xdg-open', [url], { detached: true, stdio: 'ignore' });
      child.unref();
    }
  } catch {
    // Ignore browser launch failures in headless environments
  }
}

function stripModuleSyntax(code) {
  return code
    .replace(/^\s*import\s+[\s\S]*?from\s+['"][^'"]+['"]\s*;?\s*$/gm, '')
    .replace(/^\s*import\s+['"][^'"]+['"]\s*;?\s*$/gm, '')
    .replace(/^\s*export\s+default\s+/gm, '')
    .replace(/^\s*export\s+\{[^}]*\}\s*;?\s*$/gm, '')
    .replace(/^\s*export\s+(const|let|var|function|class|async\s+function)\s+/gm, '$1 ');
}

function buildStandaloneHtml(archData) {
  const indexHtmlPath = path.join(PKG_ROOT, 'index.html');
  const stylesPath = path.join(PKG_ROOT, 'styles.css');

  const htmlTemplate = fs.readFileSync(indexHtmlPath, 'utf8');
  const cssContent = fs.existsSync(stylesPath) ? fs.readFileSync(stylesPath, 'utf8') : '';

  const srcOrder = [
    'src/layout.js',
    'src/renderer.js',
    'src/exportA1.js',
    'src/app.js'
  ];

  const bundledJsParts = [
    `window.__T3CODE_ARCH_DATA__ = ${JSON.stringify(archData)};`
  ];

  for (const relFile of srcOrder) {
    const fullPath = path.join(PKG_ROOT, relFile);
    if (fs.existsSync(fullPath)) {
      let srcCode = fs.readFileSync(fullPath, 'utf8');
      srcCode = stripModuleSyntax(srcCode);
      srcCode = srcCode
        .replace(
          /fetch\(\s*['"]\/api\/arch['"][^)]*\)/g,
          'Promise.resolve({ ok: true, json: async () => window.__T3CODE_ARCH_DATA__ })'
        )
        .replace(
          /fetch\(\s*['"]\.\/data\/t3code-arch\.json['"][^)]*\)/g,
          'Promise.resolve({ ok: true, json: async () => window.__T3CODE_ARCH_DATA__ })'
        );
      bundledJsParts.push(`// --- ${relFile} ---\n${srcCode}`);
    }
  }

  const inlineScript = `<script>\n(function() {\n${bundledJsParts.join('\n\n')}\n})();\n</script>`;

  let outputHtml = htmlTemplate
    .replace(/<link[^>]+href=["']\.?\/?styles\.css["'][^>]*>/i, `<style>\n${cssContent}\n</style>`)
    .replace(/<script[^>]+src=["']\.?\/?src\/app\.js["'][^>]*><\/script>/i, inlineScript);

  return outputHtml;
}

async function run() {
  const { flags, positionals } = parseArgs(process.argv);

  if (flags.version) {
    console.log(getPackageVersion());
    process.exit(0);
  }

  const command = positionals[0];
  if (flags.help || !command) {
    printHelp();
    process.exit(0);
  }

  if (command === 'scan') {
    const targetDir = flags.input || positionals[1] || process.cwd();
    const outFile = path.resolve(process.cwd(), flags.out || './archplan.json');
    const { data } = await loadOrScanTarget(targetDir, flags);

    fs.mkdirSync(path.dirname(outFile), { recursive: true });
    fs.writeFileSync(outFile, JSON.stringify(data, null, 2), 'utf8');
    printSummary(data, outFile);
    return;
  }

  if (command === 'serve') {
    const targetArg = flags.input || positionals[1] || process.cwd();
    const port = flags.port ? parseInt(flags.port, 10) : 4173;
    const { data, sourcePath, isJson } = await loadOrScanTarget(targetArg, flags);

    printSummary(data);

    const serverInfo = await startServer({
      webRoot: PKG_ROOT,
      port: Number.isFinite(port) ? port : 4173,
      initialData: data,
      targetDir: isJson ? null : sourcePath
    });

    console.log(`ARCHPLAN Studio running at: ${serverInfo.url}`);
    console.log(`Press Ctrl+C to stop.\n`);

    if (!flags.noOpen) {
      openBrowser(serverInfo.url);
    }

    const shutdown = () => {
      console.log('\nShutting down ARCHPLAN server...');
      serverInfo.server.close(() => {
        process.exit(0);
      });
      setTimeout(() => process.exit(0), 500).unref();
    };

    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
    return;
  }

  if (command === 'export') {
    const targetArg = flags.input || positionals[1] || process.cwd();
    const format = String(flags.format || 'svg').toLowerCase();
    const { data } = await loadOrScanTarget(targetArg, flags);

    const slug = String(data.meta?.project || 'project')
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'project';

    if (format === 'svg') {
      const outPath = path.resolve(process.cwd(), flags.out || `./${slug}-arch-a1.svg`);
      const svg = generateA1Svg(data);
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      fs.writeFileSync(outPath, svg, 'utf8');
      printSummary(data, outPath);
    } else if (format === 'html') {
      const outPath = path.resolve(process.cwd(), flags.out || `./${slug}-arch-standalone.html`);
      const html = buildStandaloneHtml(data);
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      fs.writeFileSync(outPath, html, 'utf8');
      printSummary(data, outPath);
    } else if (format === 'json') {
      const outPath = path.resolve(process.cwd(), flags.out || `./${slug}-arch.json`);
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      fs.writeFileSync(outPath, JSON.stringify(data, null, 2), 'utf8');
      printSummary(data, outPath);
    } else {
      console.error(`Unknown export format "${format}". Supported formats: svg, html, json.`);
      process.exit(1);
    }
    return;
  }

  console.error(`Unknown command: "${command}"\n`);
  printHelp();
  process.exit(1);
}

run().catch((err) => {
  console.error(`\n[ARCHPLAN ERROR] ${err.message || err}`);
  process.exit(1);
});
