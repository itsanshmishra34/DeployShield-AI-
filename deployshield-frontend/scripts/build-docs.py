"""Rebuild the public reader from the reviewed Markdown. Requires Python 3 and Pandoc."""
from pathlib import Path
from urllib.parse import urlsplit
import hashlib
import html
import json
import os
import re
import shutil
import subprocess

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'public' / 'docs'
GROUPS = {
    'Evaluation': ['START_HERE', 'README', 'COMPETITION_SUBMISSION', 'DEMO_GUIDE', 'TEST_RESULTS', 'JUDGES_FAQ'],
    'Product': ['PROJECT_ABSTRACT', 'PROBLEM_STATEMENT', 'PROPOSED_SOLUTION', 'INNOVATION', 'BUSINESS_IMPACT', 'COMPETITOR_ANALYSIS'],
    'Engineering': ['ARCHITECTURE', 'TECH_STACK', 'INSTALLATION', 'USER_GUIDE', 'API_REFERENCE', 'DATABASE_SCHEMA', 'AWS_INTEGRATION', 'DEVOPS_PIPELINE', 'COST_ESTIMATION'],
    'Project record': ['SECURITY', 'PRIVACY_POLICY', 'TERMS_AND_CONDITIONS', 'KNOWN_LIMITATIONS', 'FUTURE_SCOPE', 'CHANGELOG', 'CONTRIBUTING', 'TEAM', 'REFERENCES'],
}
EXTRAS = []
GROUPS['Release candidate'] = ['ACCEPTABLE_USE_POLICY','RELEASE_CHECKLIST','DEPLOYMENT','ENVIRONMENT_VARIABLES','FINAL_VERIFICATION']
FILES = [name for group in GROUPS.values() for name in group] + EXTRAS
PAGES = {name: ('index' if name == 'START_HERE' else name.lower().replace('/', '-')) + '.html' for name in FILES}
TITLES = {name: (ROOT / (name+'.md')).read_text().splitlines()[0].lstrip('# ') for name in FILES}
LABELS = {
    'START_HERE':'Start here','README':'Project overview','COMPETITION_SUBMISSION':'Competition submission',
    'DEMO_GUIDE':'Live demo','TEST_RESULTS':'Test evidence','JUDGES_FAQ':'Judges’ FAQ',
    'PROJECT_ABSTRACT':'Project abstract','PROBLEM_STATEMENT':'Problem statement','PROPOSED_SOLUTION':'Proposed solution',
    'INNOVATION':'Innovation','BUSINESS_IMPACT':'Business impact','COMPETITOR_ANALYSIS':'Platform comparison',
    'ARCHITECTURE':'Architecture','TECH_STACK':'Technology choices','INSTALLATION':'Installation','USER_GUIDE':'User guide',
    'API_REFERENCE':'API reference','DATABASE_SCHEMA':'Database schema','AWS_INTEGRATION':'AWS integration','DEVOPS_PIPELINE':'DevOps pipeline',
    'COST_ESTIMATION':'Cost estimate','SECURITY':'Security','PRIVACY_POLICY':'Privacy','TERMS_AND_CONDITIONS':'Terms',
    'KNOWN_LIMITATIONS':'Known limitations','FUTURE_SCOPE':'Roadmap','CHANGELOG':'Change record','CONTRIBUTING':'Contributing',
    'TEAM':'Team','REFERENCES':'References',
}
for name in GROUPS['Release candidate']: LABELS[name] = name.replace('_',' ').title()
for name in EXTRAS:
    part, file = name.split('/')
    LABELS[name] = part.removeprefix('deployshield-').capitalize() + (' setup' if file=='SETUP' else ' overview')

def render_diagram(match):
    source = match[1].strip()
    digest = hashlib.sha256(source.encode()).hexdigest()[:16]
    relative = 'diagrams/' + digest + '.svg'
    target = OUT / relative
    if not target.exists():
        if not shutil.which('mmdc'):
            raise RuntimeError('Changed diagram needs Mermaid CLI (mmdc) to generate ' + relative)
        subprocess.run(['mmdc','-i','-','-o',str(target),'-b','transparent'],input=source,text=True,check=True)
    return '\n\n![Architecture diagram. The adjacent text explains the relationships.]('+relative+')\n\n'

def resolve_link(match, name):
    attr, url = match.groups()
    parts = urlsplit(html.unescape(url))
    if parts.scheme or url.startswith(('/', '#')): return match.group()
    source_path = (ROOT / name).parent / parts.path
    if parts.path.endswith('.md'):
        key = source_path.resolve().relative_to(ROOT).with_suffix('').as_posix()
        url = PAGES[key] + ('#'+parts.fragment if parts.fragment else '')
    elif parts.path.startswith('public/docs/'):
        url = parts.path.removeprefix('public/docs/')
    return f'{attr}="{html.escape(url,quote=True)}"'

def markup(name, article, headings):
    esc = html.escape
    nav = []
    for group, ids in GROUPS.items():
        nav.append('<section><h2>'+esc(group)+'</h2>')
        for key in ids:
            current = ' aria-current="page"' if key == name else ''
            nav.append(f'<a href="{PAGES[key]}"{current}>{esc(LABELS[key])}</a>')
        nav.append('</section>')
    toc = ''.join(f'<a href="#{esc(anchor)}">{esc(title)}</a>' for anchor,title in headings)
    raw = name+'.md'
    return f'''<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>{esc(TITLES[name])} · DeployShield AI</title><link href="../fonts/fonts.css" rel="stylesheet"><link href="reader.css" rel="stylesheet">
<script src="search-index.js" defer></script><script src="reader.js" defer></script></head><body>
<a href="#article" class="skip">Skip to article</a>
<header class="mast"><a class="brand" href="index.html">DeployShield <span>AI</span></a><span class="edition">Engineering documentation</span>
<div class="search"><label for="doc-search">Search documentation</label><input id="doc-search" type="search" autocomplete="off" placeholder="Search documentation" aria-controls="search-results">
<div id="search-results" hidden aria-label="Search results"></div></div><a class="openapp" href="/">Open app ↗</a></header>
<div class="frame"><aside class="sidebar"><button class="menubtn" aria-controls="doc-nav" aria-expanded="false">Browse documentation</button><nav id="doc-nav" aria-label="Documentation">{''.join(nav)}</nav></aside>
<main id="article" tabindex="-1"><div class="article-tools"><a href="source/{raw}" download>Download Markdown</a><button class="print" type="button">Print</button></div><article>{article}</article>
<footer><a href="index.html">Judges’ guide</a> · <a href="test_results.html">Test evidence</a> · <a href="known_limitations.html">Known limitations</a></footer></main>
<aside class="toc"><p>On this page</p><nav aria-label="Article contents">{toc}</nav></aside></div></body></html>'''

if __name__ == '__main__':
    sources = OUT/'source'
    sources.mkdir(parents=True,exist_ok=True)
    for stale in sources.rglob('*.md'):
        if stale.relative_to(sources).with_suffix('').as_posix() not in FILES:
            stale.unlink()
    (OUT/'diagrams').mkdir(exist_ok=True)
    entries = []
    for name in FILES:
        source = (ROOT/(name+'.md')).read_text()
        raw = sources/(name+'.md')
        raw.parent.mkdir(parents=True, exist_ok=True)
        media = os.path.relpath(OUT/'media', raw.parent)
        raw.write_text(source.replace('](public/docs/media/', ']('+media+'/'))
        expanded = re.sub(r'```mermaid\n(.*?)\n```',render_diagram,source,flags=re.S)
        article = subprocess.run(['pandoc','-f','gfm','-t','html5','--wrap=none','--no-highlight'],input=expanded,capture_output=True,text=True,check=True).stdout
        article = re.sub(r'\b(href|src)="([^"]+)"',lambda m:resolve_link(m,name),article)
        headings = [(anchor,html.unescape(re.sub('<[^>]+>','',caption))) for anchor,caption in re.findall(r'<h2 id="([^"]+)">(.*?)</h2>',article,re.S)]
        article = article.replace('<table>','<div class="table-scroll" tabindex="0"><table>').replace('</table>','</table></div>')
        (OUT/PAGES[name]).write_text(markup(name,article,headings))
        plain = html.unescape(re.sub('<[^>]+>',' ',article))
        entries.append({'title':LABELS[name], 'page':PAGES[name], 'text':' '.join(plain.split())})
    (OUT/'search-index.js').write_text('window.docIndex = '+json.dumps(entries,ensure_ascii=False)+';\n')
    print(f'Rendered {len(entries)} public articles from Markdown.')
