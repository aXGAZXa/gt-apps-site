/* Maintenance: responsive pages, keyboard access and contact-form failure paths.
 * npm install --prefix .out/qa --no-save --package-lock=false playwright-core lighthouse axe-core
 * node tests/site/browser-qa.cjs before|after|lighthouse <output-folder>
 * Uses installed Edge headlessly; form delivery is always intercepted.
 */
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { pathToFileURL } = require('node:url');
const { chromium } = require('../../.out/qa/node_modules/playwright-core');
const root = path.resolve(__dirname, '../..');
const edge = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const mode = process.argv[2] || 'after';
const output = path.resolve(process.argv[3] || '.out/qa-results');
fs.mkdirSync(output, { recursive: true });
const errors = [];
const check = (condition, description) => { if (!condition) errors.push(description); };
const mime = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.xml': 'application/xml' };
function publicPages(folder = root) {
  return fs.readdirSync(folder, { withFileTypes: true }).flatMap(entry => {
    if (/^[._]/.test(entry.name) || ['tools', 'tests', 'node_modules'].includes(entry.name)) return [];
    const full = path.join(folder, entry.name);
    if (entry.isDirectory()) return publicPages(full);
    return entry.name.endsWith('.html') ? ['/' + path.relative(root, full).replaceAll('\\', '/').replace(/index\.html$/, '')] : [];
  });
}
async function localServer() {
  const server = http.createServer((req, res) => {
    let file = path.join(root, decodeURIComponent(new URL(req.url, 'http://local').pathname));
    if (!file.startsWith(root + path.sep) && file !== root) { res.writeHead(403).end(); return; }
    try {
      if (fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
      res.setHeader('Content-Type', mime[path.extname(file)] || 'application/octet-stream');
      res.end(fs.readFileSync(file));
    } catch { res.writeHead(404).end('Not found'); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return { server, base: `http://127.0.0.1:${server.address().port}` };
}
async function formChecks(browser, base) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const sent = [];
  let response = 200;
  await page.route('https://forms.gt-apps.co.uk/**', route => {
    sent.push(route.request().postDataJSON());
    return route.fulfill({ status: response, contentType: 'application/json', body: JSON.stringify({ ok: response === 200 }) });
  });
  await page.route('https://challenges.cloudflare.com/**', route => route.fulfill({
    contentType: 'application/javascript',
    body: `window.turnstile = { render: function(slot, config) { window.testTurnstile = config; config.callback('test-token'); return 1; }, reset: function() {} };`
  }));
  await page.goto(base);
  const before = await page.evaluate(() => ({ local: Object.keys(localStorage), session: Object.keys(sessionStorage) }));
  await page.locator('button[type=submit]').click();
  check(await page.locator('#cf-name').getAttribute('aria-invalid') === 'true', 'Form: empty name flagged');
  check(sent.length === 0, 'Form: invalid submission must not send');
  check(await page.locator('#cf-name').evaluate(el => el === document.activeElement), 'Form: focus first invalid field');
  const fill = async () => {
    await page.locator('#cf-name').fill('Website QA');
    await page.locator('#cf-email').fill('qa@example.invalid');
    await page.locator('#cf-message').fill('Mock-only website QA. This must never be delivered.');
    await page.waitForFunction(() => Boolean(window.testTurnstile));
    await page.evaluate(() => window.testTurnstile.callback('test-token'));
  };
  await fill();
  await page.locator('#cf-topic').selectOption('App support');
  await page.locator('button[type=submit]').click();
  await page.waitForFunction(() => /Thank you/.test(document.querySelector('.form-status').textContent));
  check(sent.length === 1 && sent[0].topic === 'App support', 'Form: successful accepted request and support routing');
  check(await page.locator('#cf-message').inputValue() === '', 'Form: clear after accepted response');
  await fill();
  response = 503;
  await page.locator('button[type=submit]').click();
  await page.locator('.form-fallback').waitFor({ state: 'visible' });
  check((await page.locator('.form-status').textContent()).includes('didn'), 'Form: backend failure explains failure');
  check((await page.locator('#cf-message').inputValue()).length > 0, 'Form: preserves failed message');
  response = 429;
  await page.evaluate(() => window.testTurnstile.callback('test-token'));
  await page.locator('button[type=submit]').click();
  await page.waitForFunction(() => /wait a minute/.test(document.querySelector('.form-status').textContent));
  await page.evaluate(() => window.testTurnstile['expired-callback']());
  const countBeforeExpiry = sent.length;
  await page.locator('button[type=submit]').click();
  await page.evaluate(() => window.testTurnstile['error-callback']());
  await page.waitForFunction(() => /spam check/.test(document.querySelector('.form-status').textContent));
  check(sent.length === countBeforeExpiry, 'Form: expired token cannot send');
  check(await page.locator('.form-fallback button').isVisible(), 'Form: expiry offers email fallback');
  const after = await page.evaluate(() => ({ local: Object.keys(localStorage), session: Object.keys(sessionStorage) }));
  const cookies = await context.cookies();
  check(cookies.length === 0 && after.local.length === 0 && after.session.length === 0, 'Form: first-party script adds no storage');
  await context.close();
  return { mockedRequests: sent.length, storageBefore: before, storageAfter: after, cookies, note: 'Turnstile and delivery mocked; no real mail sent. Third-party live behaviour is outside this deterministic check.' };
}
async function trailerChecks(browser, base) {
  const page = await browser.newPage();
  const requests = [];
  page.on('request', req => { if (!req.url().startsWith(base)) requests.push(req.url()); });
  await page.route('https://www.youtube-nocookie.com/**', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Mock trailer</title><p>Video intercepted; not played.</p>' }));
  await page.goto(base + '/pulse/');
  check(requests.length === 0, 'Trailer: no external requests before play');
  check(await page.locator('iframe').count() === 0, 'Trailer: no iframe before play');
  await page.locator('#play-trailer').click();
  await page.locator('iframe').waitFor();
  check(await page.locator('iframe').getAttribute('title') === 'Pulse GT | Official Trailer', 'Trailer: accessible iframe title');
  check((await page.locator('iframe').getAttribute('src')).includes('hnV8d7WoIqQ'), 'Trailer: expected official video');
  check(requests.length === 1, 'Trailer: only one intercepted player request');
  await page.close();
  return { externalBeforeClick: 0, interceptedAfterClick: requests, actualVideoPlayed: false };
}
async function liveFormFocus(browser) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const requests = new Set();
  const blockedPosts = [];
  await page.route('https://forms.gt-apps.co.uk/**', route => { blockedPosts.push(route.request().method()); return route.abort(); });
  page.on('request', req => { requests.add(new URL(req.url()).origin); });
  await page.goto('https://gt-apps.co.uk/');
  const before = { origins: [...requests], cookies: await context.cookies() };
  await page.locator('#cf-name').focus();
  await page.waitForTimeout(8000);
  const result = { before, after: { origins: [...requests], cookies: await context.cookies(), storage: await page.evaluate(() => ({ local: Object.keys(localStorage), session: Object.keys(sessionStorage) })) }, blockedPosts, note: 'Live home: focus only, no fields filled and no form submitted; delivery endpoint blocked defensively.' };
  await context.close();
  return result;
}
async function main() {
  let server;
  let browser;
  try {
    let base = 'https://gt-apps.co.uk';
    if (mode !== 'before') ({ server, base } = await localServer());
    if (mode === 'lighthouse') {
      const { default: lighthouse } = await import(pathToFileURL(path.join(root, '.out/qa/node_modules/lighthouse/core/index.js')));
      const chromeLauncher = await import(pathToFileURL(path.join(root, '.out/qa/node_modules/chrome-launcher/dist/index.js')));
      const chrome = await chromeLauncher.launch({ chromePath: edge, chromeFlags: ['--headless=new', '--no-first-run', '--disable-extensions'] });
      try {
        const result = await lighthouse(base + '/pulse/', { port: chrome.port, output: ['html', 'json'], logLevel: 'error', onlyCategories: ['performance', 'accessibility', 'best-practices', 'seo'] });
        fs.writeFileSync(path.join(output, 'lighthouse-mobile.html'), result.report[0]);
        fs.writeFileSync(path.join(output, 'lighthouse-mobile.json'), result.report[1]);
        console.log(JSON.stringify({ scores: Object.fromEntries(Object.entries(result.lhr.categories).map(([k,v]) => [k,v.score])), metrics: result.lhr.audits.metrics.details.items[0] }, null, 2));
      } finally { await chrome.kill(); }
      return;
    }
    browser = await chromium.launch({ executablePath: edge, headless: true });
    const results = [];
    const routes = mode === 'before' ? ['/', '/pulse/', '/who-goes-first/'] : publicPages();
    const widths = mode === 'before' ? [390, 1440] : [320, 390, 768, 1440];
    for (const width of widths) for (const route of routes) {
      const context = await browser.newContext({ viewport: { width, height: 1000 }, reducedMotion: 'reduce' });
      const page = await context.newPage();
      const consoleErrors = [];
      const browserConsoleErrors = [];
      const external = new Set();
      page.on('pageerror', error => consoleErrors.push(error.message));
      page.on('console', message => { if (message.type() === 'error') browserConsoleErrors.push(message.text()); });
      page.on('request', request => { if (!request.url().startsWith(base) && /^https?:/.test(request.url())) external.add(new URL(request.url()).origin); });
      const response = await page.goto(base + route, { waitUntil: 'domcontentloaded' });
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(750);
      // Visit the full page so native lazy images enter the viewport before
      // checking them or capturing a full-page screenshot.
      await page.evaluate(async () => {
        for (let top = 0; top < document.documentElement.scrollHeight; top += innerHeight) {
          scrollTo(0, top);
          await new Promise(resolve => setTimeout(resolve, 80));
        }
        scrollTo(0, 0);
      });
      await page.waitForFunction(() => [...document.images].every(img => img.complete), null, { timeout: 10000 });
      const measurements = await page.evaluate(() => ({
        overflow: document.documentElement.scrollWidth > window.innerWidth,
        overflowElements: [...document.querySelectorAll('body *')].filter(el => el.getBoundingClientRect().right > innerWidth + 1 && getComputedStyle(el).position !== 'absolute').slice(0, 8).map(el => `${el.tagName}.${el.className}`),
        brokenImages: [...document.images].filter(img => img.complete && !img.naturalWidth).map(img => img.src),
        missingAlt: [...document.images].filter(img => !img.hasAttribute('alt')).map(img => img.src),
        headings: document.querySelectorAll('h1').length,
        localStorage: Object.keys(localStorage), sessionStorage: Object.keys(sessionStorage)
      }));
      await page.keyboard.press('Tab');
      const firstFocus = await page.evaluate(() => ({ text: document.activeElement.textContent.trim(), href: document.activeElement.getAttribute('href'), outline: getComputedStyle(document.activeElement).outlineStyle }));
      let accessibility = [];
      if (mode !== 'before' && width === 390) {
        await page.evaluate(fs.readFileSync(path.join(root, '.out/qa/node_modules/axe-core/axe.min.js'), 'utf8'));
        accessibility = await page.evaluate(async () => (await axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] } })).violations.map(v => ({ id: v.id, impact: v.impact, description: v.description, nodes: v.nodes.map(n => ({ target: n.target, summary: n.failureSummary })) })));
        check(accessibility.length === 0, `${route}: accessibility violations ${accessibility.map(v => v.id).join(', ')}`);
      }
      const name = (route === '/' ? 'home' : route.replace(/^\//, '').replaceAll('/', '-').replace(/-$/, '').replace('.html', '')) + '-' + width;
      if (mode === 'before' || [390, 1440].includes(width)) await page.screenshot({ path: path.join(output, name + '.png'), fullPage: true });
      if (mode !== 'before') {
        check(response.status() === 200, `${name}: HTTP ${response.status()}`);
        check(!measurements.overflow, `${name}: horizontal overflow ${measurements.overflowElements.join(', ')}`);
        check(!measurements.brokenImages.length, `${name}: broken images`);
        check(!measurements.missingAlt.length, `${name}: missing image alt`);
        check(measurements.headings === 1, `${name}: expected one h1`);
        check(!consoleErrors.length, `${name}: script errors ${consoleErrors.join(', ')}`);
        check(firstFocus.href === '#main', `${name}: first keyboard target should skip to main`);
        check(firstFocus.outline !== 'none', `${name}: first keyboard target lacks visible outline`);
      }
      results.push({ route, width, status: response.status(), ...measurements, firstFocus, consoleErrors, browserConsoleErrors, accessibility, externalOrigins: [...external], cookies: await context.cookies() });
      await context.close();
    }
    const form = mode === 'before' ? null : await formChecks(browser, base);
    const trailer = mode === 'before' ? null : await trailerChecks(browser, base);
    const liveFocus = mode === 'before' ? null : await liveFormFocus(browser);
    fs.writeFileSync(path.join(output, 'browser-results.json'), JSON.stringify({ mode, results, form, trailer, liveFocus, errors }, null, 2));
    console.log(JSON.stringify({ mode, pages: results.length, form, trailer, liveFocus, errors }, null, 2));
    if (errors.length) process.exitCode = 1;
  } finally {
    if (browser) await browser.close();
    if (server) await new Promise(resolve => server.close(resolve));
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
