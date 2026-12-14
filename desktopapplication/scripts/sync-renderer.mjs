import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const desktopDir = path.resolve(__dirname, '..');
const webDir = path.resolve(desktopDir, '../web');
const webDistDir = path.join(webDir, 'dist');
const targetDir = path.join(desktopDir, 'dist-renderer');

console.log('[Desktop Renderer] Building latest Web bundle from ../web ...');
execSync('npm run build', { cwd: webDir, stdio: 'inherit' });

if (!fs.existsSync(path.join(webDistDir, 'index.html'))) {
  throw new Error(`Expected Web build output at ${webDistDir}`);
}

fs.rmSync(targetDir, { recursive: true, force: true });
fs.cpSync(webDistDir, targetDir, { recursive: true });
console.log(`[Desktop Renderer] Synced web/dist -> ${targetDir}`);
