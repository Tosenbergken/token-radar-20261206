// Token launch radar entry point. Node 22, standard library only.
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { basename, isAbsolute, join, resolve } from 'node:path';
import {
  SnapshotError,
  boardIssue,
  buildRadar,
  dataScript,
  parseSnapshot,
} from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const DOSSIER_CAPS = {
  text_max_bytes: 65536,
  screenshots: { max: 4, max_bytes: 524288 },
  dashboard: { max_files: 400, max_bytes: 4194304 },
};

function argValue(flag: string, fallback: string): string {
  const argv = process.argv;
  const i = argv.indexOf(flag);
  if (i !== -1 && i + 1 < argv.length) return argv[i + 1] as string;
  return fallback;
}

/** Every file under `dir`, skipping dotfiles and anything that is not a regular file. */
function listFiles(dir: string): string[] {
  const out: string[] = [];
  const stack = [''];
  while (stack.length > 0) {
    const rel = stack.pop() as string;
    const abs = rel === '' ? dir : join(dir, rel);
    for (const e of readdirSync(abs, { withFileTypes: true })) {
      if (e.name.startsWith('.')) continue;
      const p = rel === '' ? e.name : `${rel}/${e.name}`;
      const full = join(dir, p);
      if (e.isDirectory()) {
        stack.push(p);
      } else if (e.isFile()) {
        out.push(p);
      }
    }
  }
  return out;
}

function copyTree(src: string, dest: string): void {
  if (!existsSync(src)) return;
  for (const rel of listFiles(src)) {
    const target = join(dest, rel);
    mkdirSync(target.slice(0, target.lastIndexOf('/')), { recursive: true });
    copyFileSync(join(src, rel), target);
  }
}

/** A 1x1 transparent PNG, written as the dossier cover when no screenshots exist. */
const PLACEHOLDER_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

function ensureScreenshots(outputDir: string): void {
  const dir = join(outputDir, 'screenshots');
  if (existsSync(dir) && readdirSync(dir).some((f) => !f.startsWith('.'))) return;
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'cover.png'), PLACEHOLDER_PNG);
}

function resolveInput(spec: string): string {
  if (isAbsolute(spec)) return spec;
  return resolve(process.cwd(), spec);
}

function main(): void {
  const inputSpec = argValue('--input', '/input');
  const outputDir = argValue('--output', process.env.MAKEFUN_OUTPUT_DIR || '/output');
  let inputPath = resolveInput(inputSpec);
  if (statSync(inputPath).isDirectory()) {
    inputPath = join(inputPath, 'snapshot.json');
  }
  const text = readFileSync(inputPath, 'utf8');
  const snapshot = parseSnapshot(text);
  const { board, radar } = buildRadar(snapshot);
  const issue = boardIssue(board, snapshot);
  if (issue !== null) {
    console.error(`board issue: ${issue}`);
    process.exit(1);
  }
  mkdirSync(outputDir, { recursive: true });
  writeFileSync(join(outputDir, 'board.json'), JSON.stringify({ rows: board.rows }, null, 2));
  writeFileSync(join(outputDir, 'data.js'), dataScript(radar));
  const repoRoot = new URL('.', import.meta.url).pathname;
  copyTree(join(repoRoot, 'dashboard'), join(outputDir, 'dashboard'));
  copyTree(join(repoRoot, 'screenshots'), join(outputDir, 'screenshots'));
  ensureScreenshots(outputDir);
  const dossier = buildDossier(outputDir, DOSSIER_CAPS);
  writeFileSync(join(outputDir, 'dossier.json'), dossier);
  console.log(
    `radar ${radar.model_version}: ${board.rows.length} rows (${radar.watchlist_size} watchlist), ${radar.live_size} live, market ${radar.market_multiple}x, output ${outputDir}`,
  );
}

try {
  main();
} catch (err) {
  if (err instanceof SnapshotError) {
    console.error(`snapshot error: ${err.message}`);
    process.exit(1);
  }
  throw err;
}
