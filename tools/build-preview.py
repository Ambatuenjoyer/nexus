from pathlib import Path
import base64,sys
hybrid = '--hybrid' in sys.argv
root=Path(__file__).parent.parent
ui=root/'ui'
html=(ui/('browser.html' if hybrid else 'index.html')).read_text(encoding='utf-8')
for name in ['style','hybrid','web','library','discovery','reviews','luma','pages'] if hybrid else ['style','discovery','reviews']:
    html=html.replace(f'<link rel="stylesheet" href="{name}.css">','<style>'+(ui/(name+'.css')).read_text(encoding='utf-8')+'</style>')
if hybrid:
    html=html.replace('Nexus · Library','Nexus · Hybrid')
for n in ['icons','hybrid','stage','app','catalog','reviews','settings','trends','accounts','sorting','moving','sync','my-stats','updates','steam','web'] if hybrid else ['icons','app','catalog','reviews','settings']:
    source=(ui/(n+'.js')).read_text(encoding='utf-8')
    html=html.replace(f'<script src="{n}.js"></script>','<script>'+source+'</script>')
logo = base64.b64encode((ui/'orbit.svg').read_bytes()).decode()
html = html.replace('"orbit.svg', f'"data:image/svg+xml;base64,{logo}')
(root/('Nexus-Hybrid.html' if hybrid else 'Nexus-Preview.html')).write_text(html,encoding='utf-8')

