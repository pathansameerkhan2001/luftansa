"""Draws the Luftansa flowering branches for the site-wide hummingbird (BotanicalBranch.tsx),
in the colour bird's source-pixel space (draw-hummingbird-colour.py / draw-hummingbird-perch.py):

  spray   a large, full branch: a bronze trunk rising from the lower left, boughs of gold and
          ivory blossoms, buds and emerald leaves (desktop and tablet)
  sprig   a compact branch for phones

Every branch ends in the SAME twig the perched bird's feet were drawn on (the perch script's
stem, unchanged), so the bird lands on any branch with its toes closed over the twig. A
`feed` blossom in open air is where the bird hovers to feed before it hops onto the twig.

Usage: python scripts/draw-botanical-branches.py <out-dir>   (prints the geometry as JSON)
"""
import json, math, os, runpy, sys, tempfile

OUT = sys.argv[1]
os.makedirs(OUT, exist_ok=True)

_argv = sys.argv
sys.argv = ["draw-hummingbird-perch.py", tempfile.mkdtemp()]
P = runpy.run_path(os.path.join(os.path.dirname(__file__), "draw-hummingbird-perch.py"))
sys.argv = _argv
fmt, tapered, leaf, bud = P["fmt"], P["tapered"], P["leaf"], P["bud"]
PERCH_STEM = P["stem_svg"]          # the twig under the bird's feet (300,992) -> (852,792), 16 -> 6.5 wide
DEFS = P["DEFS"] + P["EXTRA_DEFS"] + """
<radialGradient id="petal2" cx="0.5" cy="0.95" r="1">
  <stop offset="0" stop-color="#fffdf6"/><stop offset="0.4" stop-color="#fbefcf"/><stop offset="0.8" stop-color="#ecc87e"/><stop offset="1" stop-color="#d2a04c"/>
</radialGradient>
<radialGradient id="petalBack" cx="0.5" cy="0.95" r="1">
  <stop offset="0" stop-color="#f6e6bf"/><stop offset="0.7" stop-color="#dcb066"/><stop offset="1" stop-color="#b8863a"/>
</radialGradient>
<linearGradient id="trunk" x1="0" y1="1" x2="1" y2="0">
  <stop offset="0" stop-color="#4c321a"/><stop offset="0.5" stop-color="#6e4c2a"/><stop offset="1" stop-color="#8f6838"/>
</linearGradient>
<linearGradient id="leafLight" x1="0" y1="0" x2="1" y2="1">
  <stop offset="0" stop-color="#6cc79a"/><stop offset="0.5" stop-color="#2f9a6e"/><stop offset="1" stop-color="#16684f"/>
</linearGradient>
"""


def flower(c, r, rot=0, petals=5, back=False):
    """A blossom: rounded, veined petals (ivory to warm gold), a second ring of smaller petals behind,
    an amber heart with fine gold stamens on filaments."""
    # Lean output: each ring's petals, all of a flower's veins, filaments and anthers are one path each (same look).
    out = []
    rings = [(r * 0.82, rot + 180 / petals, "url(#petalBack)", 0.9), (r, rot, "url(#petal2)", 1.0)]
    veins = []
    for rr, rrot, fill, op in rings:
        ring = []
        for k in range(petals):
            a = math.radians(rrot + k * 360 / petals - 90)
            ux, uy, nx, ny = math.cos(a), math.sin(a), -math.sin(a), math.cos(a)
            tip = (c[0] + ux * rr, c[1] + uy * rr)
            p = lambda f, s: (c[0] + ux * rr * f + nx * rr * s, c[1] + uy * rr * f + ny * rr * s)
            ring.append(f"M {fmt(p(0.1, 0))} C {fmt(p(0.32, 0.56), p(1.04, 0.52), tip)} C {fmt(p(1.04, -0.52), p(0.32, -0.56), p(0.1, 0))} Z")
            if fill == "url(#petal2)":
                veins += [f"M {fmt(p(0.28, s * 0.3))} Q {fmt(p(0.6, s * 0.9), p(0.84, s))}" for s in (-0.22, 0, 0.22)]
        out.append(f'<path d="{" ".join(ring)}" fill="{fill}" opacity="{op}" stroke="#a0722b" stroke-width="{1.3 if rr < 30 else 1.6}" stroke-linejoin="round"/>')
    out.append(f'<path d="{" ".join(veins)}" fill="none" stroke="#c4913f" stroke-opacity="0.45" stroke-width="1" stroke-linecap="round"/>')
    if not back:
        fil, dots = [], []
        ar = max(1.8, r * 0.065)
        for k in range(9):
            a = math.radians(rot + k * 40 + 10)
            fx, fy = c[0] + math.cos(a) * r * 0.42, c[1] + math.sin(a) * r * 0.42
            fil.append(f"M {fmt(c)} L {fx:.1f} {fy:.1f}")
            dots.append(f"M {fx - ar:.1f} {fy:.1f} a {ar:.1f} {ar:.1f} 0 1 0 {2 * ar:.1f} 0 a {ar:.1f} {ar:.1f} 0 1 0 {-2 * ar:.1f} 0 Z")
        out.append(f'<path d="{" ".join(fil)}" stroke="#b07f2e" stroke-width="0.9" stroke-opacity="0.8"/>')
        out.append(f'<path d="{" ".join(dots)}" fill="#f6d77e" stroke="#7d5016" stroke-width="0.8"/>')
    out.append(f'<circle cx="{c[0]:.1f}" cy="{c[1]:.1f}" r="{r * 0.22:.1f}" fill="url(#heart)"/>')
    out.append(f'<circle cx="{c[0] - r * 0.06:.1f}" cy="{c[1] - r * 0.07:.1f}" r="{r * 0.07:.1f}" fill="#f2c56e" opacity="0.7"/>')
    return "".join(out)


def stem(curves, w0, w1, fill="url(#stem)"):
    """A tapered stem; its base is capped with a solid disc so joints never show a gap."""
    x, y = curves[0][0]
    cap = "#5a3c20" if fill == "url(#trunk)" else "#6f4d2b"
    return tapered(curves, w0, w1, fill)[0] + f'<circle cx="{x}" cy="{y}" r="{w0 / 2 + 0.6:.1f}" fill="{cap}"/>'


# The perch twig's own base (300, 992) gets the same disc, under the trunk that joins it.
JOINT = '<circle cx="300" cy="992" r="8.6" fill="#6f4d2b"/>'


def write(name, box, inner):
    x, y, w, h = box
    s = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{x} {y} {w} {h}" width="{w}" height="{h}"><title>Luftansa flowering branch</title><defs>{DEFS}</defs>{inner}</svg>\n'
    open(os.path.join(OUT, name + ".svg"), "w").write(s)


geometry = {}

# ---- SPRAY (desktop / tablet) ------------------------------------------------------
# Trunk from the lower left into the perch twig; an upper bough arching up and left; sprigs.
spray_back = "".join([
    stem([((-150, 1150), (-60, 1110), (40, 1062), (150, 1028)), ((150, 1028), (210, 1010), (260, 998), (300, 992))], 26, 16, "url(#trunk)"),
    # upper bough, up and to the left
    stem([((70, 1048), (30, 960), (-30, 880), (-80, 790)), ((-80, 790), (-110, 735), (-122, 690), (-118, 640))], 12, 4.5),
    # a twig off the bough, to the right
    stem([((-38, 860), (10, 820), (60, 790), (110, 760))], 6, 3),
    # mid sprig, up from the trunk
    stem([((380, 942), (372, 868), (350, 800), (318, 726))], 8.5, 3.6),
    # upper-right sprig ending in the feeding blossom
    stem([((476, 888), (488, 824), (506, 768), (526, 712))], 6.5, 3),
    # drooping twig below the trunk
    stem([((-60, 1112), (-96, 1150), (-130, 1176), (-176, 1196))], 8, 3.5),
    # short low sprig
    stem([((210, 1012), (238, 1056), (250, 1090), (246, 1130))], 6, 3),
])
spray_leaves = "".join([
    leaf((-10, 1080), 150, 92, 26, "url(#leafDark)"), leaf((60, 1050), -100, 84, 24), leaf((130, 1032), 100, 80, 23, "url(#leafLight)"),
    leaf((30, 960), -160, 76, 22, "url(#leafLight)"), leaf((-20, 900), -20, 70, 21, "url(#leafDark)"), leaf((-70, 810), 190, 66, 20),
    leaf((-100, 740), -10, 60, 18, "url(#leafLight)"), leaf((60, 792), -60, 56, 17), leaf((240, 1003), -70, 78, 22, "url(#leafDark)"),
    leaf((330, 974), 70, 74, 21), leaf((376, 880), -150, 66, 19, "url(#leafLight)"), leaf((362, 820), -30, 60, 18, "url(#leafDark)"),
    leaf((470, 900), 60, 66, 19, "url(#leafLight)"), leaf((500, 790), -150, 56, 17), leaf((560, 852), -60, 62, 18, "url(#leafDark)"),
    leaf((640, 826), 80, 56, 16), leaf((-120, 1160), 120, 58, 18, "url(#leafLight)"), leaf((240, 1080), 20, 52, 16, "url(#leafDark)"),
    leaf((-150, 1180), -150, 50, 15),
    leaf((-150, 640), -150, 54, 16, "url(#leafDark)"), leaf((-40, 660), -40, 52, 16, "url(#leafLight)"), leaf((150, 740), -60, 48, 15, "url(#leafDark)"),
    leaf((290, 760), 160, 50, 15), leaf((350, 740), -20, 50, 15, "url(#leafLight)"), leaf((520, 740), -10, 46, 14, "url(#leafDark)"),
    leaf((90, 1040), 60, 62, 18, "url(#leafDark)"), leaf((420, 940), 110, 56, 17, "url(#leafLight)"), leaf((-96, 1150), 70, 46, 14, "url(#leafDark)"),
    leaf((600, 820), -100, 44, 13, "url(#leafLight)"), leaf((-60, 1100), -140, 56, 17, "url(#leafLight)"),
    leaf((10, 840), -110, 54, 16, "url(#leafDark)"), leaf((180, 720), 150, 50, 15, "url(#leafLight)"), leaf((400, 760), -120, 48, 14),
    leaf((150, 1090), 40, 50, 15, "url(#leafLight)"), leaf((-170, 1060), -120, 46, 14, "url(#leafDark)"), leaf((-130, 780), 160, 48, 14, "url(#leafLight)"),
])
spray_flowers = "".join([
    flower((-172, 664), 30, 30, 5, back=True), flower((-58, 604), 36, -16, 5, back=True), flower((-40, 708), 26, 50, 5),
    flower((364, 676), 32, 26, 5, back=True), flower((272, 744), 26, -30, 5, back=True), flower((152, 720), 24, 10, 5, back=True),
    flower((-140, 1226), 24, 0, 5, back=True), flower((210, 1162), 22, 40, 5, back=True), flower((600, 806), 18, 10, 5, back=True),
    flower((-124, 622), 50, 8, 5), flower((-78, 760), 30, 40, 5, back=True), flower((116, 748), 34, -20, 5),
    flower((314, 704), 46, 14, 6), flower((-190, 1204), 30, 20, 5), flower((248, 1146), 28, -10, 5),
    flower((-10, 880), 24, 30, 5, back=True),
    # fuller: clusters along the bough and the mid sprig, and under the trunk
    flower((-6, 816), 28, 12, 5), flower((58, 700), 26, -24, 5, back=True), flower((196, 690), 30, 34, 5),
    flower((418, 724), 28, 4, 5, back=True), flower((436, 806), 24, -12, 5), flower((-176, 1080), 24, 18, 5, back=True),
    flower((-60, 1180), 22, -6, 5), flower((120, 1110), 24, 26, 5, back=True), flower((-150, 760), 24, -30, 5),
])
spray_buds = "".join([bud((534, 700), -75, 30), bud((-150, 690), -160, 26), bud((40, 780), -120, 22), bud((170, 1000), 120, 22), bud((300, 760), -150, 22),
                     bud((230, 664), -60, 20), bud((-40, 790), -150, 18), bud((450, 770), -40, 18), bud((-190, 1050), 160, 18)])
SPRAY_FEED = (536, 668)      # the bud-tip blossom the bird feeds at (open air, above and left of the perch)
spray_feed = flower(SPRAY_FEED, 34, -8, 5)
SPRAY_BOX = (-210, 560, 1120, 670)
write("branch-spray", SPRAY_BOX, spray_back + spray_leaves + JOINT + PERCH_STEM + spray_flowers + spray_buds + spray_feed)
geometry["spray"] = {"box": SPRAY_BOX, "feed": SPRAY_FEED}

# ---- SPRIG (phones) --------------------------------------------------------------------
sprig_back = "".join([
    stem([((180, 1030), (220, 1012), (262, 998), (300, 992))], 18, 16, "url(#trunk)"),
    stem([((340, 975), (320, 900), (286, 830), (262, 760))], 8, 3.4),
    stem([((470, 892), (482, 830), (500, 776), (520, 720))], 6.5, 3),
    stem([((236, 1006), (210, 1040), (196, 1060), (176, 1080))], 6, 3),
    # fuller: a twig rising at the left, and one drooping under the perch
    stem([((206, 1020), (182, 980), (168, 930), (172, 870))], 7, 3),
    stem([((420, 950), (440, 1000), (470, 1040), (520, 1070))], 6, 3),
])
sprig_leaves = "".join([
    leaf((300, 990), 110, 70, 21, "url(#leafDark)"), leaf((330, 930), -150, 62, 19, "url(#leafLight)"), leaf((300, 850), -20, 56, 17),
    leaf((420, 910), 70, 62, 18, "url(#leafLight)"), leaf((560, 852), -60, 58, 17, "url(#leafDark)"), leaf((496, 800), -150, 52, 16),
    leaf((210, 1040), 160, 50, 15, "url(#leafLight)"), leaf((640, 826), 80, 52, 15),
    leaf((270, 790), 170, 46, 14, "url(#leafDark)"), leaf((310, 760), -10, 44, 13, "url(#leafLight)"), leaf((380, 950), 100, 52, 16, "url(#leafDark)"),
    leaf((178, 930), -160, 50, 15, "url(#leafLight)"), leaf((176, 960), -20, 46, 14, "url(#leafDark)"), leaf((450, 1010), 150, 50, 15),
    leaf((480, 1040), 20, 48, 14, "url(#leafLight)"), leaf((240, 760), -110, 42, 13), leaf((520, 760), -20, 40, 12, "url(#leafDark)"),
])
SPRIG_FEED = (532, 676)
sprig_flowers = "".join([flower((300, 712), 30, 30, 5, back=True), flower((226, 772), 24, -20, 5, back=True), flower((200, 1100), 20, 10, 5, back=True), flower((258, 738), 42, 12, 6), flower((172, 1088), 26, 20, 5), flower(SPRIG_FEED, 32, -8, 5),
                         # fuller: clusters at the new twigs' ends and along the upper sprig
                         flower((174, 858), 32, 18, 6), flower((196, 900), 20, -30, 5, back=True), flower((206, 712), 26, 40, 5),
                         flower((524, 1072), 26, 6, 5), flower((472, 1052), 20, -20, 5, back=True), flower((432, 790), 24, 20, 5, back=True), flower((380, 760), 22, -10, 5)])     + bud((524, 706), -75, 26) + bud((240, 800), -150, 20) + bud((160, 900), -170, 18) + bud((190, 840), -100, 16) + bud((556, 1080), 20, 18)
SPRIG_BOX = (140, 640, 790, 470)
write("branch-sprig", SPRIG_BOX, sprig_back + sprig_leaves + JOINT + PERCH_STEM + sprig_flowers)
geometry["sprig"] = {"box": SPRIG_BOX, "feed": SPRIG_FEED}

# A preview of each branch with the perched bird (review only).
bird = P["feet"] + P["C"]["body"] + P["C"]["head"] + P["fold"]
for name, box, inner in [("spray", SPRAY_BOX, spray_back + spray_leaves + JOINT + PERCH_STEM + spray_flowers + spray_buds + spray_feed),
                         ("sprig", SPRIG_BOX, sprig_back + sprig_leaves + JOINT + PERCH_STEM + sprig_flowers)]:
    x, y, w, h = box
    bx0, by0 = min(x, 556), min(y, 560)
    bx1, by1 = max(x + w, 900), max(y + h, 965)
    write(f"preview-{name}", (bx0, by0, bx1 - bx0, by1 - by0), inner + bird)

print(json.dumps(geometry))
