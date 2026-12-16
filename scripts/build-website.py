"""YourHealthIQ website builder.

Wraps each page body in website-src/pages/*.html with the shared head, header
and footer taken from YourHealthIQWeb/index.html, and writes the finished page
to YourHealthIQWeb/. Each body starts with <!-- title: ... --> and <!-- desc: ... -->.

Usage: python scripts/build-website.py [site_dir] [pages_dir]
"""
import html, re, sys, pathlib
ROOT = pathlib.Path(__file__).resolve().parent.parent
SITE = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / 'YourHealthIQWeb'
SRC = pathlib.Path(sys.argv[2]) if len(sys.argv) > 2 else ROOT / 'website-src' / 'pages'
index = (SITE / 'index.html').read_text(encoding='utf-8')
header = index[index.index('  <a class="skip-link"'):index.index('  <main id="main">')]
footer = index[index.index('  <footer class="site-footer">'):index.index('</body>')]
HEAD = '''<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{title}</title>
  <meta name="description" content="{desc}">
  <link rel="canonical" href="https://yourhealthiq.health/{file}">
  <meta property="og:site_name" content="YourHealthIQ">
  <meta property="og:type" content="{ogtype}">
  <meta property="og:title" content="{ogtitle}">
  <meta property="og:description" content="{desc}">
  <meta property="og:url" content="https://yourhealthiq.health/{file}">
  <meta property="og:image" content="https://yourhealthiq.health/{image}">
{imagesize}  <meta name="twitter:card" content="{card}">
  <meta name="theme-color" content="#2e7d32">
  <link rel="icon" href="assets/favicon.ico" sizes="32x32">
  <link rel="icon" href="assets/favicon-64.png" type="image/png">
  <link rel="apple-touch-icon" href="assets/apple-touch-icon.png">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Nunito:wght@400;600;700;800;900&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="assets/site.css">
</head>
<body>
'''
for page in sorted(SRC.glob('*.html')):
    text = page.read_text(encoding='utf-8')
    meta = dict(re.findall(r'<!--\s*(title|desc):\s*(.*?)\s*-->', text))
    meta = {k: html.escape(html.unescape(v), quote=True) for k, v in meta.items()}
    body = re.sub(r'<!--\s*(title|desc):.*?-->\n?', '', text)
    h = header.replace(' aria-current="page"', '').replace(f'<a href="{page.name}">', f'<a href="{page.name}" aria-current="page">')
    share = SITE / 'assets' / 'share' / f'{page.stem}.png'
    big = share.exists()
    out = HEAD.format(
        title=meta['title'], desc=meta['desc'], file=page.name,
        ogtitle=meta['title'].split(' | ')[0],
        ogtype='article' if page.stem.startswith('whats-behind-') else 'website',
        image=f'assets/share/{page.stem}.png' if big else 'assets/app-icon-560.png',
        imagesize='  <meta property="og:image:width" content="1200">\n  <meta property="og:image:height" content="630">\n' if big else '',
        card='summary_large_image' if big else 'summary') + h + '  <main id="main">\n' + body.rstrip() + '\n  </main>\n\n' + footer + '</body>\n</html>\n'
    (SITE / page.name).write_text(out, encoding='utf-8')
    print('wrote', page.name)
