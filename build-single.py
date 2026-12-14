#!/usr/bin/env python3
"""Generează pontaj-offline.html: toată aplicația într-un singur fișier (CSS, JS, iconiță incluse)."""
import base64, re, pathlib
root = pathlib.Path(__file__).parent; d = root / 'public'
h = (d / 'index.html').read_text(encoding='utf8')
css = (d / 'styles.css').read_text(encoding='utf8')
icon = 'data:image/png;base64,' + base64.b64encode((d / 'icon-192.png').read_bytes()).decode()
h = re.sub(r'<link rel="(manifest|icon|apple-touch-icon)"[^>]*>\n?', '', h)
h = h.replace('<link rel="stylesheet" href="styles.css">', '<link rel="icon" href="%s">\n<style>\n%s\n</style>' % (icon, css))
for name in ('config.js', 'calc.js', 'app.js'):
    js = (d / name).read_text(encoding='utf8').replace('icon-192.png', icon)
    assert '</script' not in js
    h = h.replace('<script src="%s"></script>' % name, '<script>\n%s\n</script>' % js)
(root / 'dist').mkdir(exist_ok=True); (root / 'dist' / 'pontaj-offline.html').write_text(h, encoding='utf8')
print('OK', len(h) // 1024, 'KB')
