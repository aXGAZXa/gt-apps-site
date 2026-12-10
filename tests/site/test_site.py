"""Maintenance: public page links and store-critical routes, without external calls."""
import re
import json
import unittest
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parents[2]

def public_pages():
    return [p for p in ROOT.rglob('*.html') if not any(x.startswith(('.', '_')) or x in ('tools', 'tests', 'node_modules') for x in p.relative_to(ROOT).parts)]


class References(HTMLParser):
    def __init__(self, html):
        super().__init__()
        self.urls = []
        self.ids = set()
        self.elements = []
        self.feed(html)

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        self.elements.append((tag, attrs))
        if 'id' in attrs:
            self.ids.add(attrs['id'])
        for name in ('href', 'src'):
            if name in attrs:
                self.urls.append(attrs[name])


class SiteRoutes(unittest.TestCase):
    def test_trailer_only_loads_on_request_and_is_allowed_by_page_policy(self):
        page = References((ROOT / 'pulse/index.html').read_text(encoding='utf-8'))
        frames = [attrs for tag, attrs in page.elements if tag == 'iframe']
        self.assertEqual([], frames)
        self.assertIn('play-trailer', page.ids)
        self.assertIn('safety', page.ids)
        script = (ROOT / 'assets/js/trailer.js').read_text(encoding='utf-8')
        self.assertIn("button.addEventListener('click'", script)
        self.assertIn('https://www.youtube-nocookie.com/embed/hnV8d7WoIqQ', script)
        policy = next(attrs['content'] for tag, attrs in page.elements
                      if tag == 'meta' and attrs.get('http-equiv') == 'Content-Security-Policy')
        directives = dict(part.strip().split(' ', 1) for part in policy.split(';') if part.strip())
        self.assertEqual('https://www.youtube-nocookie.com', directives['frame-src'])
        self.assertIn('ZC320977', (ROOT / 'pulse/privacy/index.html').read_text(encoding='utf-8'))

    def test_deploy_contract_and_listen_route_exist(self):
        deploy = (ROOT / 'tools/deploy/live/deploy.sh').read_text(encoding='utf-8')
        routes = re.search(r'MUST_WORK=\((.*?)\)', deploy, re.S)[1].split()
        self.assertTrue({'/pulse/privacy/', '/pulse/support/', '/pulse/listen/', '/pulse/listen'}.issubset(routes))
        for route in routes:
            with self.subTest(route=route):
                path = ROOT / route.lstrip('/')
                if path.is_dir():
                    path /= 'index.html'
                self.assertTrue(path.is_file(), route)

    def test_refreshed_pages_have_resolvable_local_links_and_fragments(self):
        for source in public_pages():
            page = source.relative_to(ROOT)
            for ref in References(source.read_text(encoding='utf-8')).urls:
                url = urlsplit(ref)
                if url.scheme or url.netloc:
                    continue
                with self.subTest(page=page, ref=ref):
                    target = ((ROOT / url.path.lstrip('/')) if url.path.startswith('/')
                              else (source.parent / unquote(url.path))) if url.path else source
                    if target.is_dir():
                        target /= 'index.html'
                    self.assertTrue(target.is_file(), str(target))
                    if url.fragment:
                        self.assertIn(unquote(url.fragment), References(target.read_text(encoding='utf-8')).ids)

    def test_listen_links_are_album_destinations(self):
        html = (ROOT / 'pulse/listen/index.html').read_text(encoding='utf-8')
        external = [url for url in References(html).urls if url.startswith('https://') and 'gt-apps.co.uk' not in url]
        self.assertEqual({
            'https://open.spotify.com/album/0b5LZHPErWqw8YqTcJeVSQ',
            'https://music.youtube.com/playlist?list=OLAK5uy_nw3wX9CBQz6rw0-u9ccmbsqdwecOKLhI4',
            'https://music.amazon.co.uk/albums/B0HV74SMR5',
            'https://music.apple.com/album/pulse-soundtrack/6845272167',
            'https://music.apple.com/album/pulse-soundtrack/6845272167?app=itunes',
        }, set(external))
        self.assertNotIn('Coming soon', html)
        self.assertNotRegex(html.lower(), r'\bbuy\b|\bpurchase\b')

    def test_public_pages_share_company_details_and_unique_metadata(self):
        titles, canonicals = set(), set()
        for path in public_pages():
            html = path.read_text(encoding='utf-8')
            page = References(html)
            with self.subTest(page=path.relative_to(ROOT)):
                self.assertEqual(1, sum(tag == 'h1' for tag, _ in page.elements))
                self.assertIn('17556706', html)
                self.assertIn('Registered office: 16 Stone Street, Milnrow, Rochdale, OL16 4JA', html)
                self.assertIn('/privacy/', page.urls)
                self.assertIn('#main', page.urls)
                title = re.search(r'<title>(.*?)</title>', html)[1]
                self.assertNotIn(title, titles)
                titles.add(title)
                canonical = [a['href'] for t, a in page.elements if t == 'link' and a.get('rel') == 'canonical']
                self.assertEqual(1, len(canonical))
                self.assertNotIn(canonical[0], canonicals)
                canonicals.add(canonical[0])
                meta = {a['property']: a['content'] for t, a in page.elements if t == 'meta' and 'property' in a}
                self.assertEqual(canonical[0], meta['og:url'])
                self.assertEqual('1200', meta['og:image:width'])
                self.assertNotIn('Stone Street', str(meta))
                self.assertTrue((ROOT / urlsplit(meta['og:image']).path.lstrip('/')).is_file())

    def test_release_states_and_catalogue_match_published_content(self):
        data = json.loads((ROOT / '_tools/site.json').read_text(encoding='utf-8'))
        for product in data['products']:
            html = (ROOT / product['url'].strip('/') / 'index.html').read_text(encoding='utf-8')
            self.assertEqual('coming soon', product['ios'])
            self.assertEqual('coming soon', product['android'])
            self.assertNotRegex(html, r'href="https://(?:apps.apple.com|play.google.com/store)')
            self.assertNotIn('aria-disabled="true"', html)
        sitemap = (ROOT / 'sitemap.xml').read_text(encoding='utf-8')
        self.assertNotIn('privacy-previous', sitemap)
        self.assertNotIn('404.html', sitemap)
        self.assertIn('https://gt-apps.co.uk/pulse/listen/', sitemap)


if __name__ == '__main__':
    unittest.main()
