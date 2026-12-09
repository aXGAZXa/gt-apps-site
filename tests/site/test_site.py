"""Maintenance: public page links and store-critical routes, without external calls."""
import re
import unittest
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parents[2]


class References(HTMLParser):
    def __init__(self, html):
        super().__init__()
        self.urls = []
        self.ids = set()
        self.feed(html)

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if 'id' in attrs:
            self.ids.add(attrs['id'])
        for name in ('href', 'src'):
            if name in attrs:
                self.urls.append(attrs[name])


class SiteRoutes(unittest.TestCase):
    def test_deploy_contract_and_listen_route_exist(self):
        deploy = (ROOT / 'tools/deploy/live/deploy.sh').read_text(encoding='utf-8')
        routes = re.search(r'MUST_WORK=\((.*?)\)', deploy, re.S)[1].split()
        self.assertEqual(15, len(routes))
        for route in routes + ['/pulse/listen/', '/pulse/listen']:
            with self.subTest(route=route):
                path = ROOT / route.lstrip('/')
                if path.is_dir():
                    path /= 'index.html'
                self.assertTrue(path.is_file(), route)

    def test_refreshed_pages_have_resolvable_local_links_and_fragments(self):
        for page in ('index.html', 'pulse/index.html', 'pulse/listen/index.html'):
            source = ROOT / page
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

    def test_listen_links_are_album_destinations_and_apple_is_pending(self):
        html = (ROOT / 'pulse/listen/index.html').read_text(encoding='utf-8')
        external = [url for url in References(html).urls if url.startswith('https://') and 'gt-apps.co.uk' not in url]
        self.assertEqual({
            'https://open.spotify.com/album/0b5LZHPErWqw8YqTcJeVSQ',
            'https://music.youtube.com/playlist?list=OLAK5uy_nw3wX9CBQz6rw0-u9ccmbsqdwecOKLhI4',
            'https://music.amazon.co.uk/albums/B0HV74SMR5',
        }, set(external))
        self.assertEqual(2, html.count('Coming soon'))
        self.assertNotRegex(html.lower(), r'\bbuy\b|\bpurchase\b')


if __name__ == '__main__':
    unittest.main()
