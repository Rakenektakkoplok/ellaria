import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const MAX_COMMAND_LENGTH = 2000;
const MAX_FILES = 5000;
const MAX_OUTPUT_BYTES = 500 * 1024 * 1024;
const deploymentId = process.env.ELLARIA_DEPLOYMENT_ID || '';
const workspace = process.env.GITHUB_WORKSPACE || process.cwd();

function fail(message) {
  console.error('Ellaria Cloud build: ' + message);
  process.exit(1);
}

function safeRelative(value, label, allowDot = false) {
  const raw = String(value || '').trim();
  if (allowDot && (raw === '' || raw === '.')) return '.';
  if (!raw || raw.includes('\0') || path.isAbsolute(raw) || /^[a-zA-Z]:/.test(raw) || /[*?[\]!]/.test(raw)) {
    fail(label + ' must be a safe relative path inside the repository.');
  }
  const normalized = path.posix.normalize(raw.replaceAll('\\', '/'));
  if (normalized === '..' || normalized.startsWith('../') || normalized.split('/').includes('..')) {
    fail(label + ' cannot escape the project directory.');
  }
  return normalized;
}

function childEnvironment() {
  const allowed = [
    'PATH', 'HOME', 'CI', 'NODE_ENV', 'TMPDIR', 'TMP', 'TEMP',
    'LANG', 'LC_ALL', 'SYSTEMROOT', 'WINDIR', 'COMSPEC', 'PATHEXT',
    'npm_config_cache',
  ];
  const result = {};
  for (const key of allowed) {
    if (process.env[key]) result[key] = process.env[key];
  }
  result.CI = 'true';
  result.NODE_ENV = 'production';
  return result;
}

function run(command, cwd, label) {
  if (!command) return;
  if (command.length > MAX_COMMAND_LENGTH) fail(label + ' is too long.');
  console.log('\n--- ' + label + ' ---\n' + command + '\n');
  const result = spawnSync('bash', ['--noprofile', '--norc', '-e', '-o', 'pipefail', '-c', command], {
    cwd,
    env: childEnvironment(),
    stdio: 'inherit',
    timeout: 20 * 60 * 1000,
    maxBuffer: 10 * 1024 * 1024,
  });
  if (result.error) fail(label + ' failed: ' + result.error.message);
  if (result.signal) fail(label + ' stopped with signal ' + result.signal + '.');
  if (result.status !== 0) fail(label + ' exited with code ' + (result.status ?? 'unknown') + '.');
}

async function collectFiles(directory, relative = '') {
  const entries = await fs.readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const absolute = path.join(directory, entry.name);
    const rel = path.posix.join(relative, entry.name);
    if (entry.isSymbolicLink()) fail('Build output contains a symbolic link: ' + rel);
    if (entry.isDirectory()) files.push(...await collectFiles(absolute, rel));
    else if (entry.isFile()) files.push({ absolute, relative: rel });
    if (files.length > MAX_FILES) fail('Build output exceeds the ' + MAX_FILES + ' file limit.');
  }
  return files;
}

async function main() {
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(deploymentId)) fail('Invalid deployment ID.');
  const rootRelative = safeRelative(process.env.ELLARIA_ROOT_DIRECTORY || '.', 'Root directory', true);
  const outputRelative = safeRelative(process.env.ELLARIA_OUTPUT_DIRECTORY || 'dist', 'Output directory');
  const root = path.resolve(workspace, rootRelative);
  const workspaceReal = await fs.realpath(workspace);
  const rootReal = await fs.realpath(root).catch(() => fail('Project root does not exist.'));
  if (rootReal !== workspaceReal && !rootReal.startsWith(workspaceReal + path.sep)) {
    fail('Project root resolves outside the checked-out repository.');
  }
  const output = path.resolve(rootReal, outputRelative);
  if (output === rootReal || !output.startsWith(rootReal + path.sep)) {
    fail('Output directory must be inside the project root and cannot be the project root.');
  }

  run(process.env.ELLARIA_INSTALL_COMMAND || '', rootReal, 'Install');
  run(process.env.ELLARIA_BUILD_COMMAND || 'npm run build', rootReal, 'Build');

  const outputReal = await fs.realpath(output).catch(() => fail('Build output directory was not created.'));
  if (!outputReal.startsWith(rootReal + path.sep)) fail('Build output resolves outside the project root.');

  const files = await collectFiles(outputReal);
  if (!files.length) fail('Build output is empty.');
  let totalBytes = 0;
  const hash = createHash('sha256');
  for (const file of files.sort((a, b) => a.relative.localeCompare(b.relative))) {
    const stat = await fs.stat(file.absolute);
    totalBytes += stat.size;
    if (totalBytes > MAX_OUTPUT_BYTES) fail('Build output exceeds the 500 MiB artifact limit.');
    hash.update(file.relative);
    hash.update('\0');
    hash.update(await fs.readFile(file.absolute));
    hash.update('\0');
  }
  const digest = hash.digest('hex');
  const git = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: workspace, encoding: 'utf8' });
  const commit = git.status === 0 ? git.stdout.trim() : 'unknown';
  const manifest = {
    platform: 'Ellaria Cloud',
    deploymentId,
    sourceCommit: commit,
    artifactSha256: digest,
    fileCount: files.length,
    totalBytes,
    createdAt: new Date().toISOString(),
  };
  await fs.writeFile(path.join(outputReal, 'ellaria-cloud-manifest.json'), JSON.stringify(manifest, null, 2) + '\n', {
    encoding: 'utf8',
    flag: 'wx',
  });

  const outputPath = path.relative(workspace, outputReal).split(path.sep).join('/');
  const githubOutput = process.env.GITHUB_OUTPUT;
  if (!githubOutput) fail('GitHub Actions output channel is unavailable.');
  await fs.appendFile(githubOutput, 'artifact_path=' + outputPath + '\nartifact_sha256=' + digest + '\nsource_commit=' + commit + '\n');
  console.log('Build artifact prepared: ' + files.length + ' files, ' + totalBytes + ' bytes, sha256 ' + digest);
}

main().catch((error) => fail(error instanceof Error ? error.message : 'Unexpected build error.'));
