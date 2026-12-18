import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startBridge } from './host.mjs';

const desktop = process.argv.includes('--desktop');
const port = Number(process.env.COMMANDWORK_PORT ?? 8787);
const devOrigin = 'http://localhost:5173';
const root = fileURLToPath(new URL('..', import.meta.url));

let bridge;
try {
  bridge = await startBridge({ port, devOrigin });
} catch (error) {
  console.error('CommandWork could not start its local bridge on port ' + port + ': ' + error.message);
  process.exit(1);
}

const env = {
  ...process.env,
  VITE_CW_TOKEN: bridge.token,
  COMMANDWORK_DEV_ORIGIN: devOrigin,
};

// Run the project's own binaries directly: no npx/pnpm wrapper, no shell, works with any package manager.
const vite = spawn(process.execPath, [path.join(root, 'node_modules', 'vite', 'bin', 'vite.js'), '--port', '5173', '--strictPort'], {
  cwd: root,
  env,
  stdio: 'inherit',
});

async function waitForVite() {
  for (let attempt = 0; attempt < 120; attempt += 1) {
    try {
      const response = await fetch(devOrigin);
      if (response.ok) return true;
    } catch {
      // not listening yet
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return false;
}

let electron;
if (desktop) {
  if (await waitForVite()) {
    electron = spawn(createRequire(import.meta.url)('electron'), ['server/electron-main.mjs'], {
      cwd: root,
      env: { ...env, COMMANDWORK_DEV_URL: devOrigin },
      stdio: 'inherit',
    });
    electron.once('exit', () => shutdown());
  } else {
    console.error('CommandWork could not reach the Vite dev server.');
    shutdown(1);
  }
}

let stopping = false;
function shutdown(code = 0) {
  if (stopping) return;
  stopping = true;
  electron?.kill();
  vite.kill();
  bridge.close();
  process.exit(code);
}

for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => shutdown());
vite.once('exit', (code) => shutdown(code ?? 0));
