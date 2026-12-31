"""Package only static routes and the public assets listed below, never the checkout."""
from pathlib import Path
import re
import shutil
import subprocess
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / 'dist'
ORIGIN = 'https://apizhongzhuanzhan.github.io/'
PUBLIC = {
    '.nojekyll',
    '404.html',
    '60c5cf51aba74b05ad54d28dc67efe28.txt',
    'BingSiteAuth.xml',
    'ByteDanceVerify.html',
    'assets/favicon.svg',
    'assets/og-image.png',
    'assets/og-image.svg',
    'assets/site.js',
    'assets/styles.css',
    'assets/styles.min.css',
    'llms.txt',
    'robots.txt',
    'sitemap.xml',
}

tracked = subprocess.check_output(['git', 'ls-files', '-z'], cwd=ROOT).decode().split('\0')
for name in tracked:
    if name != 'package.json' and re.search(r'\.(json|jsonl|bundle)(\.|$)', name, re.I):
        raise SystemExit(f'Unexpected snapshot in Git: {name}')

# Only publish current sitemap routes and pagination linked by the current directory.
routes = set()
for loc in ET.parse(ROOT / 'sitemap.xml').findall('{*}url/{*}loc'):
    url = loc.text or ''
    path = url.removeprefix(ORIGIN)
    if not url.startswith(ORIGIN) or not re.fullmatch(r'(?:[a-zA-Z0-9_-]+/)*', path):
        raise SystemExit('Unexpected sitemap URL')
    routes.add(path + 'index.html')
if 'index.html' not in routes or 'directory/index.html' not in routes:
    raise SystemExit('Missing homepage or directory')


def public_file(name):
    source = ROOT / name
    if source.resolve() != source or not source.is_file():
        raise SystemExit(f'Invalid public file: {name}')
    return source


directory = public_file('directory/index.html').read_text(encoding='utf-8')
for page in re.findall(r'href="/page/([2-9]|[1-9][0-9]+)/"', directory):
    routes.add(f'page/{page}/index.html')

OUTPUT.mkdir()  # Never mix artifacts from different builds.
for name in sorted(PUBLIC | routes):
    source = public_file(name)
    if re.search(rb'EXPORT_DATA_API_KEY|/api/exports/|"(?:requestedModelId|latencyHistory|lastTestResult|measurementWindow|establishedDate|paymentMethods)"\s*:', source.read_bytes()):
        raise SystemExit(f'Private export markers found: {name}')
    target = OUTPUT / name
    target.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(source, target)
print(f'Packaged {len(routes)} routes and {len(PUBLIC)} public assets')
