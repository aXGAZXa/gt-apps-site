/* Maintenance: responsive hero delivery and the homepage's real portrait preview. */
const { chromium } = require('../../.out/qa/node_modules/playwright-core');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../..');
const server = http.createServer((req, res) => {
  let file = path.join(root, new URL(req.url, 'http://local').pathname);
  if (!file.startsWith(root + path.sep) && file !== root) { res.writeHead(403).end(); return; }
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
  if (!fs.existsSync(file)) { res.writeHead(404).end(); return; }
  res.setHeader('Content-Type', ({'.html':'text/html','.css':'text/css','.js':'text/javascript','.webp':'image/webp'})[path.extname(file)] || 'application/octet-stream');
  res.end(fs.readFileSync(file));
});
(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch({ executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless:true });
  try {
    for (const width of [320, 1440]) {
      const page = await browser.newPage({viewport:{width,height:900},deviceScaleFactor:1});
      await page.goto(`http://127.0.0.1:${server.address().port}/`);
      const hero = page.locator('.feature-image img');
      assert.ok((await hero.getAttribute('srcset')).includes('-640.webp 640w'));
      if (width === 320) assert.ok((await hero.evaluate(el=>el.currentSrc)).endsWith('-640.webp'));
      const preview = page.locator('.game-preview');
      await preview.scrollIntoViewIfNeeded();
      await preview.evaluate(el=>el.decode());
      const bounds = await preview.boundingBox();
      assert.ok(bounds.width > 0 && bounds.x >= 0 && bounds.x + bounds.width <= width);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth > innerWidth),false);
      if(process.argv[2]) await page.screenshot({path:path.join(process.argv[2],`home-final-${width}.png`),fullPage:true});
      await page.close();
    }
    console.log('PASS: 320px hero uses 640px asset; real portrait preview fits at 320 and 1440px.');
  } finally { await browser.close(); await new Promise(r=>server.close(r)); }
})().catch(e=>{console.error(e);process.exitCode=1;server.close();});
