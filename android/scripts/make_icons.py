from PIL import Image, ImageDraw
import os, math

BASE = os.path.join(os.path.dirname(__file__), '..', 'res')
NAVY = (11, 31, 58, 255)
GREEN = (22, 163, 106, 255)
WHITE = (255, 255, 255, 255)

def make_icon(size):
    S = 512
    img = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([0, 0, S - 1, S - 1], radius=112, fill=NAVY)
    # Awning (roof) with scallops
    roof = [(112, 192), (152, 112), (360, 112), (400, 192)]
    d.polygon(roof, fill=GREEN)
    d.rectangle([112, 192, 400, 248], fill=GREEN)
    for i in range(6):
        cx = 112 + 24 + i * 48
        d.ellipse([cx - 24, 216, cx + 24, 264], fill=GREEN)
    # Shop body
    d.rounded_rectangle([152, 272, 360, 416], radius=8, fill=None, outline=WHITE, width=28)
    # Door / window
    d.rectangle([232, 332, 280, 416], fill=WHITE)
    # small sign bar at bottom of awning
    d.line([(140, 248), (372, 248)], fill=WHITE, width=10)
    return img.resize((size, size), Image.LANCZOS)

densities = {'mdpi': 48, 'hdpi': 72, 'xhdpi': 96, 'xxhdpi': 144, 'xxxhdpi': 192}
for name, px in densities.items():
    out_dir = os.path.join(BASE, 'mipmap-' + name)
    os.makedirs(out_dir, exist_ok=True)
    icon = make_icon(px)
    icon.save(os.path.join(out_dir, 'ic_launcher.png'))
    # Round icon
    mask = Image.new('L', (px, px), 0)
    ImageDraw.Draw(mask).ellipse([0, 0, px - 1, px - 1], fill=255)
    round_icon = Image.new('RGBA', (px, px), (0, 0, 0, 0))
    round_icon.paste(icon, (0, 0), mask)
    round_icon.save(os.path.join(out_dir, 'ic_launcher_round.png'))

# Play Store / web preview icon
os.makedirs(os.path.join(BASE, '..', 'store'), exist_ok=True)
make_icon(512).save(os.path.join(BASE, '..', 'store', 'icon-512.png'))
print('icons ok')
