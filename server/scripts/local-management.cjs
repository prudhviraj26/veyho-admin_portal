// Only start the sibling checkout for an explicitly configured development URL.
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const config = require('dotenv').parse(fs.readFileSync('.env'));
const origin = process.env.CAMPUS_API_ORIGIN || config.CAMPUS_API_ORIGIN;
if (origin !== 'http://127.0.0.1:3010') process.exit(0);

async function running() {
  try {
    const res = await fetch(origin + '/v1/internal/platform/schools', {
      redirect: 'manual',
      signal: AbortSignal.timeout(1500),
    });
    await res.body?.cancel();
    if (res.status !== 401) throw new Error('Unexpected service on port 3010');
    return true;
  } catch (error) {
    if (error.cause?.code === 'ECONNREFUSED') return false;
    throw error;
  }
}

async function start() {
  if (await running()) return;
  const cwd = path.resolve(__dirname, '../../../veyho-school_web_app/apps/api');
  const entry = 'dist/platform-bridge/local.js';
  if (!fs.existsSync(path.join(cwd, entry))) {
    throw new Error('Run npm run build in the Campus API directory first.');
  }
  const env = {};
  for (const key of [
    'PATH',
    'SystemRoot',
    'HOME',
    'USERPROFILE',
    'TEMP',
    'TMP',
    'LOCALAPPDATA',
    'APPDATA',
  ]) {
    if (process.env[key]) env[key] = process.env[key];
  }
  const child = spawn(process.execPath, [entry], {
    cwd,
    env,
    detached: true,
    windowsHide: true,
    stdio: 'ignore',
  });
  child.unref();
  for (let i = 0; i < 60; i++) {
    await new Promise((resolve) => setTimeout(resolve, 250));
    if (await running()) {
      console.log('Local Campus management ready on port 3010');
      return;
    }
    if (child.exitCode !== null) break;
  }
  throw new Error(
    'Campus management startup failed. Run npm run start:management in the Campus API directory for diagnostics.',
  );
}
start().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
