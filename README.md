# gt-apps.co.uk

GT Apps' static studio website: plain HTML, CSS and small JavaScript files,
served by GitHub Pages from `main`. No CMS, framework, visitor analytics or
runtime build dependency. DNS is on Cloudflare; the contact form runs on a
Cloudflare Worker and sends through Microsoft 365.

## Editing and shared content

This repository owns the home, product, support, website privacy and press pages.
Since the 9 December 2026 review, it also owns the Who Goes First? web pages;
the old app-repo sync entry is retired so a sync cannot overwrite the reviewed
controller wording, release state or shared shell. Changes to app behaviour
still need review against the app's source and release configuration.

`_tools/site.json` holds company details and product routes/release states.
`_tools/build-site.py` writes the common header/footer, canonical and sharing
metadata, and sitemap into the static pages:

```text
python _tools/build-site.py
```

Run it after editing a title, description, company detail or adding a page.
It preserves each page's line endings. All public pages, including the 404 and
historical policy, receive the same footer. The office is deliberately small,
muted footer text: never add it to headers, contact sections, schema or social
metadata (Gaz, 9 December; D1395). Company details were checked directly at
https://find-and-update.company-information.service.gov.uk/company/17556706.

The Pulse pack list is generated from `_tools/pulse-catalogue.json`, a public
snapshot of the game's release manifest, pack names and exact song titles.
Refresh it from the Pulse checkout, then regenerate the site:

```text
python _tools/import-pulse-catalogue.py F:/Pulse
python _tools/build-site.py
```

The snapshot records its source commit. Pricing/free access must also be checked
against Pulse's store catalogue. Do not infer song names from IDs or add guessed
tracks. Do not publish store badges until the corresponding listing is public.
Both apps currently say coming soon; Who Goes First? is not yet released under
GT Apps and its announced UK price is free with ads / £3.99 one-off Remove ads.

## Pulse policy

The policy text remains sourced from `F:/Pulse/docs/legal/privacy-policy.md`.
The initial T950 review preserved the policy text. Gaz subsequently approved four
corrections at 18:13 on 9 December 2026: local progress/platform sharing,
pseudonymous RevenueCat identifiers, purchase entitlement references and startup
purchase checks. These were published from the release-905 public handoff,
preserving the established effective date of 8 December 2026, ICO number and
shared navigation/footer. Changes to policy content need to be reconciled in the
Pulse repository before rebuilding:

```text
python _tools/build-pulse-privacy.py F:/Pulse/docs/legal/privacy-policy.md --effective "8 December 2026"
```

The builder removes internal evidence keys and stops before internal appendices,
then applies the shared shell. Never publish draft placeholders or the ICO
security number. The public ICO registration is ZC320977.

`/who-goes-first/privacy.html` covers the forthcoming GT Apps edition. The previous
individual-developer policy is preserved at `/who-goes-first/privacy-previous.html`
with a historical label and noindex; its contents are not retroactively relabelled.

## Assets and privacy

Pulse's six gameplay/results images come from the selected T938 store captures,
resized to 1280×720 WebP without cropping targets. Pack art and key art are approved
Pulse assets; the soundtrack cover is from `game/branding/listen/`. Who Goes First?
screenshots are resized copies of its `store/google_play/` screenshots. Sharing
images in `assets/img/` are 1200×630 JPEGs using the existing studio/game assets.

The trailer is click-to-load (`assets/js/trailer.js`): no YouTube connection before
the visitor asks to load it. Its warning links to the full on-page safety notice.
No autoplay carousel or automatic sound. Music links on `/pulse/listen/` come from
Pulse's `game/branding/listen/listen.json`; artist: Gareth Taylor. Apple Music and
iTunes remain unlinked until their album URLs are supplied and verified.

The home form (`assets/js/contact.js`) loads Turnstile on interaction and only
reports acceptance after the backend responds successfully. Its labels retain
the Worker's accepted subject values. The Worker has no message database and
request observability is disabled. See `_docs/contact-form-worker.md` for backend
configuration. The website notice at `/privacy/` explains hosting, contact handling,
spam prevention and external services. Real mail delivery tests need explicit
authorisation; browser regression tests always intercept delivery.

## Preview and targeted checks

```text
python -m http.server 8000
python -m unittest discover -s tests/site -v
```

The six static checks cover local links/fragments across every page, stable routes,
metadata, company footer, release state, soundtrack destinations and click-to-load
trailer. Browser QA uses installed Edge headlessly and permissively licensed tools:

```text
npm install --prefix .out/qa --no-save --package-lock=false playwright-core lighthouse axe-core
node tests/site/browser-qa.cjs after <topic-workings>/after
node tests/site/browser-qa.cjs lighthouse <topic-workings>/after
```

It checks 320/390/768/1440px layouts, images, keyboard skip/focus, accessibility,
storage/network and mocked form success/failure/expiry. Lighthouse is mobile lab
diagnostics, not proof of real-user INP. Keep screenshots and QA reports in topic
workings; `.out` is temporary. Run targeted checks once, not on every deploy retry.

## Deployment and protected routes

Record the run handover before handing off. The merge gate is off for this repo;
`bash tools/deploy/live/deploy.sh` fast-forward pushes the clean worktree's HEAD to
`origin/main`, waits for live files to match byte-for-byte, and checks protected
URLs. Never force push. `DRY=1` checks without publishing a new commit. A push to
main publishes. For rollback, revert the relevant commit(s), check and redeploy.

Never move or remove:

- `/pulse/`, `/pulse/support/`, `/pulse/privacy/`, `/pulse/listen/` and their
  slashless forms (store/app links).
- `/who-goes-first/`, `/who-goes-first/index.html`, `/who-goes-first/privacy.html`,
  `/who-goes-first/support.html`.
- `/app-ads.txt`, app icons, favicons and touch icons.

`robots.txt` and `sitemap.xml` expose public product/support/privacy pages.
GitHub Pages excludes `_tools`, `_docs`, `tools`, `tests`, `docs` and build-log
configuration. The canonical build log is `_docs/build-log.md`, declared by
`build-log.json`; append with Calder's `build_log` tool and commit the entry.
