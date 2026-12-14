import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const desktopDir = path.resolve(__dirname, '..');

// Clear ELECTRON_RUN_AS_NODE if launched from inside VS Code / Electron-based IDEs
const cleanEnv = { ...process.env };
delete cleanEnv.ELECTRON_RUN_AS_NODE;

const electronExe = require('electron');
const extraArgs = process.argv.slice(2);

const child = spawn(electronExe, ['.', ...extraArgs], {
  cwd: desktopDir,
  env: cleanEnv,
  stdio: 'inherit',
});

child.on('exit', (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code ?? 0);
});
