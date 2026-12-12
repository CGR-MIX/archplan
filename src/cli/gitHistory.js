import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';

const EXEC_OPTS = {
  timeout: 8000,
  maxBuffer: 10 * 1024 * 1024,
};

function runGit(args, cwd) {
  return new Promise((resolve, reject) => {
    execFile('git', args, { ...EXEC_OPTS, cwd }, (err, stdout) => {
      if (err) {
        reject(err);
        return;
      }
      resolve(stdout.trim());
    });
  });
}

function parseRepoName(remoteUrl, fallbackName) {
  if (!remoteUrl) return fallbackName;
  const match = remoteUrl.match(/(?:github\.com|gitlab\.com)[:/]([^/]+\/[^/]+?)(?:\.git)?\/?$/i);
  return match ? match[1] : fallbackName;
}

function inferDistrict(filePath) {
  if (!filePath) return 'root';
  const normalized = filePath.replace(/\\/g, '/').replace(/^\/+/, '');
  const slashIdx = normalized.indexOf('/');
  return slashIdx > 0 ? normalized.slice(0, slashIdx) : 'root';
}

function sampleEvenly(items, limit) {
  if (items.length <= limit) return items;
  if (limit <= 1) return items.slice(0, limit);
  const result = [];
  const step = (items.length - 1) / (limit - 1);
  for (let i = 0; i < limit; i++) {
    result.push(items[Math.round(i * step)]);
  }
  return result;
}

export async function extractGitHistory(repoDir, { maxCommits = 100 } = {}) {
  const fallbackName = path.basename(path.resolve(repoDir));

  try {
    const stat = await fs.stat(repoDir);
    if (!stat.isDirectory()) {
      return { isGit: false, repoName: fallbackName, totalCommitsApprox: 0, commits: [] };
    }
    const inside = await runGit(['rev-parse', '--is-inside-work-tree'], repoDir);
    if (inside !== 'true') {
      return { isGit: false, repoName: fallbackName, totalCommitsApprox: 0, commits: [] };
    }
  } catch {
    return { isGit: false, repoName: fallbackName, totalCommitsApprox: 0, commits: [] };
  }

  let repoName = fallbackName;
  try {
    const remoteUrl = await runGit(['config', '--get', 'remote.origin.url'], repoDir);
    repoName = parseRepoName(remoteUrl, fallbackName);
  } catch {
    // No remote origin configured; keep fallbackName
  }

  let rawLog = '';
  try {
    rawLog = await runGit(
      ['log', `-n`, String(maxCommits), '--date=short', '--pretty=format:%H%x09%ad%x09%s', '--name-only'],
      repoDir
    );
  } catch {
    return { isGit: true, repoName, totalCommitsApprox: 0, commits: [] };
  }

  const parsedCommits = [];
  let current = null;

  for (const line of rawLog.split(/\r?\n/)) {
    const headerMatch = line.match(/^([0-9a-f]{40})\t(\d{4}-\d{2}-\d{2})\t(.*)$/);
    if (headerMatch) {
      if (current) parsedCommits.push(current);
      current = {
        sha: headerMatch[1].slice(0, 10),
        date: headerMatch[2],
        message: headerMatch[3],
        district: null,
      };
    } else if (current && current.district === null) {
      const trimmed = line.trim();
      if (trimmed) {
        current.district = inferDistrict(trimmed);
      }
    }
  }
  if (current) parsedCommits.push(current);

  for (const c of parsedCommits) {
    if (c.district === null) c.district = 'root';
  }

  // Reverse to chronological order (oldest -> HEAD) and sample if needed
  const chronological = parsedCommits.reverse();
  const commits = sampleEvenly(chronological, maxCommits);

  let totalCommitsApprox = commits.length;
  try {
    const countStr = await runGit(['rev-list', '--count', 'HEAD'], repoDir);
    const parsedCount = Number.parseInt(countStr, 10);
    if (Number.isFinite(parsedCount) && parsedCount >= 0) {
      totalCommitsApprox = parsedCount;
    }
  } catch {
    // Fallback to commits.length
  }

  return {
    isGit: true,
    repoName,
    totalCommitsApprox,
    commits,
  };
}
