import { spawn } from 'node:child_process';

const PY = process.env.PYTHON ?? 'python3';
const VENV = 'venv';

function run(command, args, opts = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: 'inherit', ...opts });
    child.on('error', reject);
    child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`${command} exited ${code}`))));
  });
}

async function venvExists() {
  try {
    await run(`${VENV}/bin/python`, ['-c', 'import yt_dlp'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

if (!(await venvExists())) {
  console.log('> creating venv/');
  await run(PY, ['-m', 'venv', VENV]);
  console.log('> installing yt-dlp (keep this fresh: a stale yt-dlp 403s on every media URL)');
  await run(`${VENV}/bin/pip`, ['install', '--upgrade', 'pip', 'yt-dlp[default]']);
} else {
  console.log('> updating yt-dlp in venv/');
  await run(`${VENV}/bin/pip`, ['install', '--upgrade', 'yt-dlp[default]']);
}

console.log('> done');
