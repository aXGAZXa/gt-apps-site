"""Import public release names from Pulse's manifest and per-song metadata."""
import json
import subprocess
import sys
from pathlib import Path

source = Path(sys.argv[1])
root = Path(__file__).resolve().parents[1]
manifest = json.loads((source / 'game/content/manifest.json').read_text(encoding='utf-8'))
images = dict(zip(['electric_dreams', 'storytelling', 'heart_and_soul', 'misspent_youth', 'epic'],
                  ['neon_mist', 'lemonade_stand', 'somewhere_out_there', 'kickflip_summer', 'gods_of_the_aftermath']))
packs = []
for pack in manifest['packs']:
    if pack['state'] != 'release':
        continue
    folder = source / 'game/content/packs' / pack['id']
    names = [json.loads((folder / 'songs' / song['song_id'] / 'song.json').read_text(encoding='utf-8'))['title']
             for song in pack['songs'] if song['state'] == 'release']
    packs.append({'name': json.loads((folder / 'pack.json').read_text(encoding='utf-8'))['name'],
                  'songs': names, 'image': images[pack['id']], 'free': pack['id'] == 'electric_dreams'})
data = {'source_commit': subprocess.check_output(['git', '-C', str(source), 'rev-parse', 'HEAD'], text=True).strip(),
        'source': 'game/content/manifest.json; game/content/packs/*/pack.json; songs/*/song.json', 'packs': packs}
(root / '_tools/pulse-catalogue.json').write_text(json.dumps(data, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
print(f'Imported {len(packs)} packs / {sum(len(p["songs"]) for p in packs)} songs from {data["source_commit"]}')
