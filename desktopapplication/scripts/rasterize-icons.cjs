const fs = require('node:fs');
const path = require('node:path');
const { app, BrowserWindow, ipcMain } = require('electron');

const desktopDir = path.resolve(__dirname, '..');
const repoRoot = path.resolve(desktopDir, '..');
const webFaviconPath = path.join(repoRoot, 'web/public/favicon.svg');
const desktopAssetsDir = path.join(desktopDir, 'assets');
const mobileAssetsDir = path.join(repoRoot, 'MYbill_app/assets');

function buildSvgVariants(sourceSvg) {
  // Use the exact Web favicon SVG verbatim for full icons
  const fullSvg = sourceSvg;

  // Extract inner receipt path + ₹ text so Android adaptive foreground fits inside safe zone (68%)
  const innerSvg = sourceSvg
    .replace(/<svg[^>]*>/i, '')
    .replace(/<\/svg>/i, '')
    .replace(/<rect[^>]*width="32"[^>]*\/>/i, '');

  const foregroundSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
  <g transform="translate(16 16) scale(0.72) translate(-16 -16)">
    ${innerSvg}
  </g>
</svg>`;

  const backgroundSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
  <rect width="32" height="32" fill="#dc2626" />
</svg>`;

  const monochromeSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
  <defs>
    <mask id="cut">
      <rect width="32" height="32" fill="#000" />
      <g transform="translate(16 16) scale(0.72) translate(-16 -16)">
        <path d="M9 4h14v23l-3.5-2-3.5 2-3.5-2L9 27V4Z" fill="#fff" />
        <text x="16" y="21" fill="#000" font-family="Arial, sans-serif" font-size="15" font-weight="700" text-anchor="middle">₹</text>
      </g>
    </mask>
  </defs>
  <rect width="32" height="32" fill="#fff" mask="url(#cut)" />
</svg>`;

  return { fullSvg, foregroundSvg, backgroundSvg, monochromeSvg };
}

function buildMultiSizeIco(entries) {
  // entries: [{ size, pngBuf }]
  const count = entries.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2); // ICO
  header.writeUInt16LE(count, 4);

  let offset = 6 + count * 16;
  const dirEntries = [];
  const bodies = [];

  for (const { size, pngBuf } of entries) {
    const entry = Buffer.alloc(16);
    entry[0] = size >= 256 ? 0 : size;
    entry[1] = size >= 256 ? 0 : size;
    entry[2] = 0;
    entry[3] = 0;
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(pngBuf.length, 8);
    entry.writeUInt32LE(offset, 12);
    dirEntries.push(entry);
    bodies.push(pngBuf);
    offset += pngBuf.length;
  }

  return Buffer.concat([header, ...dirEntries, ...bodies]);
}

async function rasterizeBatch(win, tasks) {
  return win.webContents.executeJavaScript(`
    (async () => {
      const tasks = ${JSON.stringify(tasks)};
      const out = {};
      for (const t of tasks) {
        const img = new Image();
        const svgDataUrl = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(t.svg);
        await new Promise((resolve, reject) => {
          img.onload = resolve;
          img.onerror = reject;
          img.src = svgDataUrl;
        });
        const canvas = document.createElement('canvas');
        canvas.width = t.size;
        canvas.height = t.size;
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, t.size, t.size);
        ctx.drawImage(img, 0, 0, t.size, t.size);
        out[t.key] = canvas.toDataURL('image/png').split(',')[1];
      }
      return out;
    })()
  `);
}

app.whenReady().then(async () => {
  try {
    const sourceSvg = fs.readFileSync(webFaviconPath, 'utf-8');
    const { fullSvg, foregroundSvg, backgroundSvg, monochromeSvg } = buildSvgVariants(sourceSvg);

    const win = new BrowserWindow({
      width: 512,
      height: 512,
      show: false,
      webPreferences: { offscreen: true },
    });

    await win.loadURL('data:text/html;charset=utf-8,<html><body></body></html>');

    const tasks = [
      { key: 'ico16', svg: fullSvg, size: 16 },
      { key: 'ico32', svg: fullSvg, size: 32 },
      { key: 'ico48', svg: fullSvg, size: 48 },
      { key: 'ico256', svg: fullSvg, size: 256 },
      { key: 'favicon64', svg: fullSvg, size: 64 },
      { key: 'icon1024', svg: fullSvg, size: 1024 },
      { key: 'fg1024', svg: foregroundSvg, size: 1024 },
      { key: 'bg1024', svg: backgroundSvg, size: 1024 },
      { key: 'mono1024', svg: monochromeSvg, size: 1024 },
    ];

    const results = await rasterizeBatch(win, tasks);
    const buf = (k) => Buffer.from(results[k], 'base64');

    fs.mkdirSync(desktopAssetsDir, { recursive: true });
    fs.writeFileSync(path.join(desktopAssetsDir, 'icon.png'), buf('ico256'));
    fs.writeFileSync(
      path.join(desktopAssetsDir, 'icon.ico'),
      buildMultiSizeIco([
        { size: 16, pngBuf: buf('ico16') },
        { size: 32, pngBuf: buf('ico32') },
        { size: 48, pngBuf: buf('ico48') },
        { size: 256, pngBuf: buf('ico256') },
      ])
    );

    if (fs.existsSync(path.dirname(mobileAssetsDir))) {
      fs.mkdirSync(mobileAssetsDir, { recursive: true });
      fs.writeFileSync(path.join(mobileAssetsDir, 'icon.png'), buf('icon1024'));
      fs.writeFileSync(path.join(mobileAssetsDir, 'favicon.png'), buf('favicon64'));
      fs.writeFileSync(path.join(mobileAssetsDir, 'android-icon-foreground.png'), buf('fg1024'));
      fs.writeFileSync(path.join(mobileAssetsDir, 'android-icon-background.png'), buf('bg1024'));
      fs.writeFileSync(path.join(mobileAssetsDir, 'android-icon-monochrome.png'), buf('mono1024'));
      fs.writeFileSync(path.join(mobileAssetsDir, 'splash-icon.png'), buf('fg1024'));
    }

    console.log('[Icon Sync] Generated Desktop & Mobile icons directly from web/public/favicon.svg');
    win.destroy();
    app.exit(0);
  } catch (err) {
    console.error('[Icon Sync Error]', err);
    app.exit(1);
  }
});
