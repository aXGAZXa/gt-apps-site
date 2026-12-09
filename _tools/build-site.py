"""Refresh static shared chrome and discovery files. No server/framework required."""
import json
import re
from html import escape
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SITE = "https://gt-apps.co.uk"
DATA = json.loads((ROOT / '_tools/site.json').read_text(encoding='utf-8'))
HEADER = '''<a class="skip" href="#main">Skip to content</a>
<header class="studio-header"><div class="studio-nav"><a class="studio-brand" href="/">GT Apps</a><nav aria-label="Main"><a href="/#apps">Games &amp; apps</a><a href="/#about">About</a><a href="/support/">Support</a><a href="/#contact">Contact</a></nav></div></header>'''


def footer():
    c = DATA['company']
    return f'''<footer class="company-footer"><div>
<p>© 2026 {escape(c['name'])}. All rights reserved.</p>
<p class="company-details">{escape(c['name'])} · Registered in {escape(c['jurisdiction'])} · Company number {c['number']} · Registered office: {escape(c['office'])}</p>
<nav aria-label="Footer"><a href="/#contact">Contact</a><a href="/privacy/">Website privacy</a><a href="/support/">App support</a><a href="/press/">Press kit</a></nav>
</div></footer>'''


def pages():
    return [p for p in ROOT.rglob('*.html') if not any(x.startswith(('.', '_')) or x in ('tools', 'tests', 'node_modules') for x in p.relative_to(ROOT).parts)]


def route(path):
    name = '/' + path.relative_to(ROOT).as_posix()
    return name.removesuffix('index.html')


def decorate(path):
    with path.open(encoding='utf-8', newline='') as f:
        html = f.read()
    newline = '\r\n' if '\r\n' in html else '\n'
    html = html.replace('\r\n', '\n')
    if path == ROOT / 'pulse/index.html':
        catalogue = json.loads((ROOT / '_tools/pulse-catalogue.json').read_text(encoding='utf-8'))
        tiles = []
        for pack in catalogue['packs']:
            name = escape(pack['name'])
            tracks = ' · '.join(escape(song) for song in pack['songs'])
            label = 'Free to play' if pack['free'] else 'Optional song and pack purchases'
            tiles.append(f'<article class="world"><img src="images/{pack["image"]}.webp" srcset="images/{pack["image"]}-640.webp 640w, images/{pack["image"]}.webp 1000w" sizes="(max-width: 640px) calc(100vw - 40px), 45vw" alt="{name} scene artwork" width="1000" height="563" loading="lazy"><div class="world-copy"><p class="eyebrow">{label}</p><h3>{name}</h3><p class="track-names">{tracks}</p></div></article>')
        html = re.sub(r'(<div class="world-grid">).*?(</div></section>)', lambda m: m[1] + ''.join(tiles) + m[2], html, count=1, flags=re.S)
    html = re.sub(r'<footer\b.*?</footer>', footer(), html, flags=re.S)
    html = re.sub(r'<a class="skip".*?</a>\s*', '', html)
    html = re.sub(r'<header class="(?:site-header|studio-header)".*?</header>\s*', '', html, flags=re.S)
    # WGF keeps its colourful product hero, with the studio navigation above it.
    html = re.sub(r'<nav>.*?</nav>\s*', '', html, flags=re.S)
    html = re.sub(r'(<body[^>]*>)\s*', r'\1\n' + HEADER + '\n', html, count=1)
    html = html.replace('<main>', '<main id="main">')
    if '/assets/site.css' not in html:
        html = html.replace('</head>', '  <link rel="stylesheet" href="/assets/site.css">\n</head>')
    url = SITE + route(path)
    title = re.search(r'<title>(.*?)</title>', html)[1]
    desc = re.search(r'<meta name="description" content="([^"]*)"', html)
    desc = desc[1] if desc else 'Explore games, support and news from GT Apps, an independent British studio.'
    image = 'og-pulse.jpg' if '/pulse/' in url else 'og-who-goes-first.jpg' if '/who-goes-first/' in url else 'og-gt-apps.jpg'
    html = re.sub(r'\s*<link rel="canonical"[^>]*>', '', html)
    html = re.sub(r'\s*<meta (?:property="og:[^"]+"|name="twitter:[^"]+")[^>]*>', '', html)
    meta = f'''  <link rel="canonical" href="{url}">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="GT Apps">
  <meta property="og:title" content="{title}">
  <meta property="og:description" content="{desc}">
  <meta property="og:url" content="{url}">
  <meta property="og:image" content="{SITE}/assets/img/{image}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="{ 'Pulse gameplay and title' if image == 'og-pulse.jpg' else 'Who Goes First? app icon and title' if image == 'og-who-goes-first.jpg' else 'GT Apps independent games and apps' }">
  <meta name="twitter:card" content="summary_large_image">
'''
    html = html.replace('</head>', meta + '</head>')
    with path.open('w', encoding='utf-8', newline='') as f:
        f.write(html.replace('\n', newline))


def main():
    public = pages()
    for path in public:
        decorate(path)
    urls = sorted(SITE + route(p) for p in public if 'name="robots" content="noindex"' not in p.read_text(encoding='utf-8'))
    (ROOT / 'sitemap.xml').write_text('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + ''.join(f'  <url><loc>{u}</loc></url>\n' for u in urls) + '</urlset>\n', encoding='utf-8')
    print(f'Updated shared header, footer, metadata and sitemap for {len(public)} pages.')


if __name__ == '__main__':
    main()
