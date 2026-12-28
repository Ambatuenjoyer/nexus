# Draws ui/orbit.ico from ui/orbit.svg. Needs Playwright with Chromium, and Pillow. Run from the project folder.
from io import BytesIO
from pathlib import Path
from PIL import Image
from playwright.sync_api import sync_playwright

svg=Path('ui/orbit.svg').read_text(encoding='utf-8')
# Small sizes fill the whole square and drop the plate's edge, so the gamepad stays readable.
small=svg.replace('viewBox="0 0 64 64"','viewBox="3.5 3.5 57 57"').replace('stroke-opacity=".22"','stroke-opacity="0"')\
    .replace('translate(9.2 9.2) scale(1.9)','translate(5.6 5.6) scale(2.2)').replace('stroke-width="1.7"','stroke-width="2"').replace('stroke-width="2.4"','stroke-width="3"')
pictures=[]
with sync_playwright() as p:
    browser=p.chromium.launch()
    for size in (16,20,24,32,40,48,64,128,256):
        page=browser.new_page(viewport={'width':size,'height':size})
        page.set_content(f'<style>body{{margin:0}}svg{{display:block;width:{size}px;height:{size}px}}</style>{small if size<=32 else svg}')
        pictures.append(Image.open(BytesIO(page.screenshot(omit_background=True))).convert('RGBA'))
    browser.close()
pictures[-1].save('ui/orbit.ico',sizes=[i.size for i in pictures],append_images=pictures[:-1])
