"""Draws the Luftansa colour hummingbird as two SVG layers (body, wing) in the logo's
source-pixel space (1183x1600): same pose, beak tip (563,583) and wing hinge (806,694)
as the logo bird, so it drops into the existing flight engine and the Our Story scene."""
import math, os, random, sys

OUT = sys.argv[1]
os.makedirs(OUT, exist_ok=True)
random.seed(7)

BODY_BOX = (556, 570, 340, 392)   # x, y, w, h
WING_BOX = (752, 508, 276, 222)   # hinge at (806, 694)

DEFS = """
<linearGradient id="back" x1="0.1" y1="0" x2="0.9" y2="1">
  <stop offset="0" stop-color="#2fae7f"/><stop offset="0.35" stop-color="#17866b"/>
  <stop offset="0.7" stop-color="#0d6459"/><stop offset="1" stop-color="#0a4547"/>
</linearGradient>
<radialGradient id="backLight" cx="0.35" cy="0.25" r="0.6">
  <stop offset="0" stop-color="#9df0c9" stop-opacity="0.55"/><stop offset="1" stop-color="#9df0c9" stop-opacity="0"/>
</radialGradient>
<radialGradient id="crown" cx="0.45" cy="0.25" r="0.8">
  <stop offset="0" stop-color="#5fdcae"/><stop offset="0.45" stop-color="#1f9b77"/><stop offset="1" stop-color="#0c5d54"/>
</radialGradient>
<linearGradient id="gorget" x1="0" y1="0" x2="1" y2="1">
  <stop offset="0" stop-color="#8ff6e6"/><stop offset="0.3" stop-color="#2ccfc6"/>
  <stop offset="0.65" stop-color="#1293a3"/><stop offset="1" stop-color="#0b6e86"/>
</linearGradient>
<linearGradient id="breast" x1="0" y1="0" x2="1" y2="0.7">
  <stop offset="0" stop-color="#fbf7ea"/><stop offset="0.5" stop-color="#e7e8d8"/><stop offset="1" stop-color="#b9cbb7"/>
</linearGradient>
<linearGradient id="flank" x1="0" y1="0" x2="1" y2="0.3">
  <stop offset="0" stop-color="#3fb98d" stop-opacity="0"/><stop offset="0.55" stop-color="#2a9e7d" stop-opacity="0.7"/>
  <stop offset="1" stop-color="#0f6a5e" stop-opacity="0.95"/>
</linearGradient>
<linearGradient id="underShade" x1="0" y1="0" x2="1" y2="1">
  <stop offset="0" stop-color="#0b3c3c" stop-opacity="0"/><stop offset="1" stop-color="#0b3c3c" stop-opacity="0.45"/>
</linearGradient>
<linearGradient id="tail" x1="0" y1="0" x2="0.15" y2="1">
  <stop offset="0" stop-color="#12695f"/><stop offset="0.55" stop-color="#0b4848"/><stop offset="0.8" stop-color="#072f33"/>
  <stop offset="0.9" stop-color="#8a6a2c"/><stop offset="1" stop-color="#e9cf86"/>
</linearGradient>
<linearGradient id="beak" x1="0" y1="0" x2="0" y2="1">
  <stop offset="0" stop-color="#3c342b"/><stop offset="1" stop-color="#151210"/>
</linearGradient>
<linearGradient id="gold" x1="0" y1="0" x2="1" y2="1">
  <stop offset="0" stop-color="#f6e2a4"/><stop offset="0.5" stop-color="#d7ab52"/><stop offset="1" stop-color="#a27a2c"/>
</linearGradient>
<linearGradient id="primary" x1="0" y1="1" x2="0.9" y2="0">
  <stop offset="0" stop-color="#1b6f63"/><stop offset="0.4" stop-color="#22525a"/><stop offset="1" stop-color="#33424a"/>
</linearGradient>
<linearGradient id="primaryEdge" x1="0" y1="1" x2="1" y2="0">
  <stop offset="0" stop-color="#7fe0cf" stop-opacity="0.65"/><stop offset="1" stop-color="#d9b866" stop-opacity="0.8"/>
</linearGradient>
<linearGradient id="covert" x1="0" y1="1" x2="1" y2="0">
  <stop offset="0" stop-color="#1c9a76"/><stop offset="0.55" stop-color="#27b7a1"/><stop offset="1" stop-color="#7fe8d8"/>
</linearGradient>
"""

def P(*pts):
    return " ".join(f"{x:.1f} {y:.1f}" for x, y in pts)

def feather(base, tip, w, fill, op=1.0, edge="url(#primaryEdge)", curve=0.12, rachis=True):
    """An elongated, slightly curved feather (vane) from base to a ROUNDED tip, max half-width w."""
    (x0, y0), (x1, y1) = base, tip
    dx, dy = x1 - x0, y1 - y0
    L = math.hypot(dx, dy); ux, uy = dx / L, dy / L; nx, ny = -uy, ux
    bend = curve * L
    r = w * 0.62                                  # tip radius
    cx, cy = x1 - ux * r + nx * bend * 0.25, y1 - uy * r + ny * bend * 0.25   # tip centre
    tl = (cx + nx * r, cy + ny * r); tr = (cx - nx * r, cy - ny * r)
    c1 = (x0 + dx * 0.3 + nx * (w + bend), y0 + dy * 0.3 + ny * (w + bend))
    c2 = (tl[0] - ux * L * 0.25 + nx * w * 0.15, tl[1] - uy * L * 0.25 + ny * w * 0.15)
    c3 = (tr[0] - ux * L * 0.25 - nx * w * 0.1, tr[1] - uy * L * 0.25 - ny * w * 0.1)
    c4 = (x0 + dx * 0.3 - nx * (w * 0.75 - bend), y0 + dy * 0.3 - ny * (w * 0.75 - bend))
    d = (f"M {P(base)} C {P(c1, c2, tl)} A {r:.1f} {r:.1f} 0 0 0 {P(tr)} C {P(c3, c4, base)} Z")
    s = f'<path d="{d}" fill="{fill}" opacity="{op}"/>'
    s += f'<path d="{d}" fill="none" stroke="{edge}" stroke-width="1.2" opacity="{op}"/>'
    if rachis:
        m = (x0 + dx * 0.5 + nx * bend * 0.5, y0 + dy * 0.5 + ny * bend * 0.5)
        s += f'<path d="M {P(base)} Q {P(m, (cx, cy))}" fill="none" stroke="#c9f3ea" stroke-opacity="0.3" stroke-width="1"/>'
    return s

def scales(clip_id, x0, y0, x1, y1, step, color, op, r):
    """Overlapping feather scallops (tiny arcs) inside a clip: plumage texture."""
    out = [f'<g clip-path="url(#{clip_id})" fill="none" stroke="{color}" stroke-opacity="{op}" stroke-width="1.2" stroke-linecap="round">']
    row = 0
    y = y0
    while y < y1:
        x = x0 + (step / 2 if row % 2 else 0)
        while x < x1:
            jx, jy = random.uniform(-1.5, 1.5), random.uniform(-1.5, 1.5)
            out.append(f'<path d="M {x - r + jx:.1f} {y + jy:.1f} q {r:.1f} {r * 0.9:.1f} {2 * r:.1f} 0"/>')
            x += step
        y += step * 0.62; row += 1
    out.append("</g>")
    return "".join(out)

# ---- BODY -------------------------------------------------------------------
# Traced from the logo's silhouette (source px), with a fuller chest.
BODY_SHAPE = ("M 662 597 C 676 584, 694 577, 710 578 C 730 579, 746 590, 753 607 "
              "C 760 625, 767 643, 781 657 C 801 680, 826 712, 841 743 "
              "C 855 773, 865 811, 870 846 C 872 862, 866 872, 856 870 "
              "C 830 852, 800 828, 772 808 C 744 788, 714 762, 697 728 "
              "C 683 700, 682 670, 677 648 C 672 630, 664 617, 660 607 Z")
BREAST_SHAPE = ("M 668 640 C 680 668, 684 700, 698 728 C 714 762, 742 788, 772 808 C 796 826, 822 846, 846 864 "
                "C 830 836, 806 800, 784 770 C 760 738, 742 706, 726 680 C 712 660, 694 648, 676 640 Z")
FLANK = ("M 712 672 C 734 704, 760 742, 788 782 C 806 808, 826 838, 850 866 C 860 846, 852 816, 838 786 "
         "C 818 748, 790 712, 760 684 C 744 670, 728 664, 712 664 Z")
HEAD = ("M 660 607 C 664 590, 684 578, 708 578 C 732 579, 748 591, 754 609 C 758 626, 750 640, 734 646 "
        "C 712 652, 684 646, 668 630 C 662 622, 659 614, 660 607 Z")
GORGET = ("M 662 611 C 676 622, 694 628, 714 628 C 730 628, 744 632, 752 640 C 748 660, 730 672, 710 672 "
          "C 690 670, 676 656, 668 640 C 664 630, 662 620, 662 611 Z")

tail = []
for base, tip, w in [((806, 830), (790, 918), 12), ((818, 838), (810, 936), 12.5), ((830, 842), (832, 950), 13),
                     ((842, 846), (854, 954), 13), ((852, 846), (874, 938), 12.5), ((862, 842), (888, 910), 12)]:
    tail.append(feather(base, tip, w, "url(#tail)", 0.96, edge="#3f9f90", curve=0.03, rachis=False))
tail_tips = "".join(
    f'<path d="M {x - 8:.1f} {y - 10:.1f} Q {x:.1f} {y + 1:.1f} {x + 6:.1f} {y - 9:.1f}" fill="none" stroke="url(#gold)" stroke-width="2.8" stroke-linecap="round"/>'
    for x, y in [(790, 918), (810, 936), (832, 950), (854, 954), (874, 938), (888, 910)])

_rb = random.Random(11)  # its own generator: the rest of the drawing is unchanged
_barbs = []
for i in range(46):
    t = i / 45
    bx, by = 772 + 86 * t + _rb.uniform(-6, 6), 650 + 200 * t + _rb.uniform(-6, 6)
    _barbs.append(f'<path d="M {bx:.1f} {by:.1f} q 5 6 7 13" stroke="#b8f3da" stroke-opacity="{_rb.uniform(0.18, 0.32):.2f}" stroke-width="1" stroke-linecap="round" fill="none"/>')
for i in range(30):
    t = i / 29
    bx, by = 724 + 100 * t + _rb.uniform(-5, 5), 700 + 140 * t + _rb.uniform(-5, 5)
    _barbs.append(f'<path d="M {bx:.1f} {by:.1f} q 4 5 5 11" stroke="#0e5a4e" stroke-opacity="{_rb.uniform(0.14, 0.24):.2f}" stroke-width="1" stroke-linecap="round" fill="none"/>')
barbs = '<g clip-path="url(#bodyClip)">' + "".join(_barbs) + "</g>"

body = f"""
<defs>
  <clipPath id="bodyClip"><path d="{BODY_SHAPE}"/></clipPath>
  <clipPath id="headClip"><path d="{HEAD}"/></clipPath>
  <clipPath id="gorgetClip"><path d="{GORGET}"/></clipPath>
</defs>
<g>{''.join(tail)}</g>
<path d="{BODY_SHAPE}" fill="url(#back)"/>
<path d="{BODY_SHAPE}" fill="url(#backLight)"/>
{scales('bodyClip', 740, 600, 880, 870, 9, '#86e6c2', 0.16, 3.2)}
<path d="{BREAST_SHAPE}" fill="url(#breast)"/>
<path d="{FLANK}" fill="url(#flank)"/>
{scales('bodyClip', 676, 650, 820, 860, 8, '#a9c2b2', 0.18, 2.8)}
<path d="{BODY_SHAPE}" fill="url(#underShade)" opacity="0.55"/>
<path d="M 796 706 q 8 12 12 24 M 820 752 q 6 12 9 24" stroke="url(#gold)" stroke-width="2" stroke-linecap="round" fill="none" opacity="0.85"/>
{barbs}
"""
# The head (crown, throat, eye, beak) is its own piece too, so the perched bird can turn its head (draw-hummingbird-perch.py).
head = f"""<path d="{HEAD}" fill="url(#crown)"/>
{scales('headClip', 666, 580, 756, 640, 7, '#b4f5dc', 0.22, 2.6)}
<path d="{GORGET}" fill="url(#gorget)"/>
{scales('gorgetClip', 660, 614, 756, 676, 4.6, '#e8fffb', 0.34, 1.8)}
<path d="M 684 664 C 700 674, 724 676, 744 662" stroke="url(#gold)" stroke-width="2.2" stroke-linecap="round" fill="none"/>
<path d="M 680 586 C 694 579, 716 578, 734 585" stroke="#c9fbe8" stroke-opacity="0.55" stroke-width="2.6" stroke-linecap="round" fill="none"/>
<circle cx="701" cy="606" r="10.4" fill="#0b4a40" opacity="0.55"/>
<circle cx="701" cy="606" r="8.6" fill="url(#gold)" opacity="0.8"/>
<circle cx="701" cy="606" r="7" fill="#0c0a08"/>
<circle cx="701" cy="606" r="4.2" fill="#2a1d12" opacity="0.9"/>
<circle cx="703.6" cy="603.4" r="2.3" fill="#ffffff"/>
<circle cx="698.4" cy="609" r="1" fill="#ffffff" opacity="0.7"/>
<path d="{GORGET}" fill="none" stroke="#0b5e6e" stroke-opacity="0.35" stroke-width="1.2"/>
<path d="M 694 640 q 8 -3 15 1 M 716 646 q 7 -2 13 2 M 700 655 q 6 -2 12 1" stroke="#e9fffb" stroke-opacity="0.75" stroke-width="1.6" stroke-linecap="round" fill="none"/>
<ellipse cx="716" cy="610" rx="3.6" ry="2.4" fill="#fbf7ec" opacity="0.9" transform="rotate(20 716 610)"/>
<path d="M 664 596 C 636 590, 600 586, 561 582 C 598 590, 634 600, 662 610 Z" fill="url(#beak)"/>
<path d="M 656 598 C 630 594, 604 590, 578 587" stroke="#a08e72" stroke-opacity="0.5" stroke-width="1.1" fill="none" stroke-linecap="round"/>
<path d="M 660 603 C 632 597, 600 590, 566 583" stroke="#050403" stroke-opacity="0.55" stroke-width="0.9" fill="none" stroke-linecap="round"/>
<path d="M 652 594 q -6 -0.5 -10 0.4" stroke="#6d5d48" stroke-opacity="0.7" stroke-width="1.2" fill="none" stroke-linecap="round"/>
"""

# ---- WING -------------------------------------------------------------------
# A broad fan, as in the logo: leading edge rising steeply from the shoulder to (944,523),
# the long outer primaries ending along the top edge to (1018,530), the trailing edge
# sweeping back down to the body. Feathers radiate from near the hinge (806,694).
wing_parts = []
fan = [  # (base, tip, half-width): inner secondaries first, outer primaries last (on top)
    ((820, 706), (862, 708), 11), ((818, 702), (890, 684), 13), ((816, 698), (918, 658), 14),
    ((814, 694), (944, 632), 15), ((814, 690), (968, 604), 15.5), ((814, 686), (990, 576), 16),
    ((814, 682), (1008, 552), 16), ((814, 678), (1018, 530), 16), ((812, 674), (998, 518), 15),
    ((810, 670), (972, 516), 14), ((806, 666), (944, 522), 12.5),
]
for base, tip, w in fan:
    wing_parts.append(feather(base, tip, w, "url(#primary)", 0.97, curve=0.035))
COVERT = ("M 762 676 C 760 660, 776 652, 790 652 C 822 616, 868 580, 912 552 "
          "C 900 574, 888 594, 896 604 C 884 616, 874 630, 880 642 C 866 652, 856 664, 860 676 "
          "C 846 684, 836 694, 838 706 C 826 714, 814 722, 800 722 C 780 722, 764 700, 762 676 Z")
wing = f"""
<defs><clipPath id="covertClip"><path d="{COVERT}"/></clipPath></defs>
{''.join(wing_parts)}
<path d="{COVERT}" fill="url(#covert)"/>
{scales('covertClip', 756, 548, 916, 726, 6.5, '#dafff6', 0.24, 2.4)}
<path d="M 790 652 C 828 612, 878 570, 944 522" stroke="url(#gold)" stroke-width="3" stroke-linecap="round" fill="none"/>
<path d="M 768 690 C 776 706, 790 716, 804 716" stroke="#bff7ec" stroke-opacity="0.5" stroke-width="2" stroke-linecap="round" fill="none"/>
"""

def svg(box, inner, title):
    x, y, w, h = box
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{x} {y} {w} {h}" width="{w}" height="{h}"><title>{title}</title><defs>{DEFS}</defs>{inner}</svg>\n'

HEAD_DEFS = f'<defs><clipPath id="headClip"><path d="{HEAD}"/></clipPath><clipPath id="gorgetClip"><path d="{GORGET}"/></clipPath></defs>'
open(os.path.join(OUT, "body.svg"), "w").write(svg(BODY_BOX, body + head, "Luftansa hummingbird: body"))
open(os.path.join(OUT, "wing.svg"), "w").write(svg(WING_BOX, wing, "Luftansa hummingbird: wing"))
BIRD = (556, 508, 472, 454)
open(os.path.join(OUT, "bird.svg"), "w").write(svg(BIRD, wing + body + head, "Luftansa hummingbird"))
print("ok", os.path.getsize(os.path.join(OUT, "body.svg")), os.path.getsize(os.path.join(OUT, "wing.svg")))
