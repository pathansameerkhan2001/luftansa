"""Draws the perched pieces of the Luftansa colour hummingbird and its flowering branch
(the site-wide landing animation, HummingbirdPerch.tsx), in the same source-pixel space
and palette as the colour bird (draw-hummingbird-colour.py):

  perch-body   the body without its head (tail, back, breast)
  perch-head   crown, throat, eye and beak: turns on its own about the neck
  perch-wing   the wing folded along the back (the raised wing is the flight wing)
  perch-feet   legs and toes, gripping the branch
  branch       the botanical branch: bronze stem, emerald leaves, gold blossoms

The perched bird IS the colour bird's pose (offset 0): the twig is drawn under its
belly, and each foot is placed from the twig's own centre line, so the toes close
round the top of the twig: never floating above it, never sunk into it.

Usage: python scripts/draw-hummingbird-perch.py <out-dir>   (prints the geometry)
"""
import json, math, os, runpy, sys, tempfile

OUT = sys.argv[1]
os.makedirs(OUT, exist_ok=True)

# The colour bird's palette, helpers and body/head markup (its own files go to a scratch dir).
_argv = sys.argv
sys.argv = ["draw-hummingbird-colour.py", tempfile.mkdtemp()]
C = runpy.run_path(os.path.join(os.path.dirname(__file__), "draw-hummingbird-colour.py"))
sys.argv = _argv
DEFS, svg, feather, scales = C["DEFS"], C["svg"], C["feather"], C["scales"]

EXTRA_DEFS = """
<linearGradient id="stem" x1="0" y1="1" x2="1" y2="0">
  <stop offset="0" stop-color="#5d3f22"/><stop offset="0.55" stop-color="#7d5832"/><stop offset="1" stop-color="#9a7140"/>
</linearGradient>
<linearGradient id="leaf" x1="0" y1="0" x2="1" y2="1">
  <stop offset="0" stop-color="#3cae7e"/><stop offset="0.5" stop-color="#1d815f"/><stop offset="1" stop-color="#0e5443"/>
</linearGradient>
<linearGradient id="leafDark" x1="0" y1="0" x2="1" y2="1">
  <stop offset="0" stop-color="#23835f"/><stop offset="1" stop-color="#0a4337"/>
</linearGradient>
<radialGradient id="petal" cx="0.5" cy="0.9" r="0.95">
  <stop offset="0" stop-color="#fffaf0"/><stop offset="0.45" stop-color="#f7e5b8"/><stop offset="1" stop-color="#dcae5a"/>
</radialGradient>
<radialGradient id="heart" cx="0.4" cy="0.35" r="0.7">
  <stop offset="0" stop-color="#c58a2e"/><stop offset="0.6" stop-color="#7a4b16"/><stop offset="1" stop-color="#4a2c0c"/>
</radialGradient>
<linearGradient id="bud" x1="0" y1="1" x2="0" y2="0">
  <stop offset="0" stop-color="#2b8a62"/><stop offset="0.5" stop-color="#d7b25e"/><stop offset="1" stop-color="#f6e2a4"/>
</linearGradient>
"""
ALL_DEFS = DEFS + EXTRA_DEFS


def fmt(*pts):
    return " ".join(f"{x:.1f} {y:.1f}" for x, y in pts)


def bez(p0, p1, p2, p3, t):
    u = 1 - t
    return (u**3 * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t**3 * p3[0],
            u**3 * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t**3 * p3[1])


def tapered(curves, w0, w1, fill="url(#stem)", n=28):
    """A stem along cubic Béziers whose width tapers from w0 to w1 (filled outline, round ends)."""
    pts = []
    for ci, c in enumerate(curves):
        for i in range(n + (1 if ci == len(curves) - 1 else 0)):
            pts.append(bez(*c, i / n))
    left, right = [], []
    for i, (x, y) in enumerate(pts):
        a, b = pts[max(0, i - 1)], pts[min(len(pts) - 1, i + 1)]
        dx, dy = b[0] - a[0], b[1] - a[1]
        L = math.hypot(dx, dy) or 1
        nx, ny = -dy / L, dx / L
        w = (w0 + (w1 - w0) * i / (len(pts) - 1)) / 2
        left.append((x + nx * w, y + ny * w)); right.append((x - nx * w, y - ny * w))
    d = "M " + " L ".join(fmt(p) for p in left)
    d += f" A {w1 / 2:.1f} {w1 / 2:.1f} 0 0 1 " + fmt(right[-1]) + " L " + " L ".join(fmt(p) for p in reversed(right))
    d += f" A {w0 / 2:.1f} {w0 / 2:.1f} 0 0 1 " + fmt(left[0]) + " Z"
    hl = "M " + " L ".join(fmt((x + (l[0] - x) * 0.45, y + (l[1] - y) * 0.45)) for (x, y), l in zip(pts[::3], left[::3]))
    return (f'<path d="{d}" fill="{fill}"/>'
            f'<path d="{hl}" fill="none" stroke="#d8b26a" stroke-opacity="0.45" stroke-width="1.6" stroke-linecap="round"/>'), pts


def leaf(base, angle, length, width, fill="url(#leaf)"):
    a = math.radians(angle)
    ux, uy, nx, ny = math.cos(a), math.sin(a), -math.sin(a), math.cos(a)
    tip = (base[0] + ux * length, base[1] + uy * length)
    m = lambda f, s: (base[0] + ux * length * f + nx * width * s, base[1] + uy * length * f + ny * width * s)
    d = f"M {fmt(base)} C {fmt(m(0.25, 0.9), m(0.7, 0.75), tip)} C {fmt(m(0.7, -0.6), m(0.25, -0.75), base)} Z"
    rib = f"M {fmt(base)} Q {fmt(m(0.5, 0.12), tip)}"
    return (f'<path d="{d}" fill="{fill}"/><path d="{d}" fill="none" stroke="#0a3a2f" stroke-opacity="0.35" stroke-width="1.2"/>'
            f'<path d="{rib}" fill="none" stroke="#e3cf8c" stroke-opacity="0.7" stroke-width="1.4" stroke-linecap="round"/>')


def blossom(c, r, rot=0):
    """Five rounded petals (ivory to gold), an amber heart and gold stamens."""
    out = []
    for k in range(5):
        a = math.radians(rot + k * 72 - 90)
        ux, uy, nx, ny = math.cos(a), math.sin(a), -math.sin(a), math.cos(a)
        tip = (c[0] + ux * r, c[1] + uy * r)
        p = lambda f, s: (c[0] + ux * r * f + nx * r * s, c[1] + uy * r * f + ny * r * s)
        d = f"M {fmt(p(0.12, 0))} C {fmt(p(0.35, 0.52), p(1.02, 0.5), tip)} C {fmt(p(1.02, -0.5), p(0.35, -0.52), p(0.12, 0))} Z"
        out.append(f'<path d="{d}" fill="url(#petal)" stroke="#a87a30" stroke-width="1.6" stroke-linejoin="round"/>')
        out.append(f'<path d="M {fmt(p(0.3, 0))} L {fmt(p(0.72, 0))}" stroke="#c99a4a" stroke-opacity="0.55" stroke-width="1.2" stroke-linecap="round"/>')
    for k in range(7):
        a = math.radians(rot + k * 51.4)
        out.append(f'<circle cx="{c[0] + math.cos(a) * r * 0.36:.1f}" cy="{c[1] + math.sin(a) * r * 0.36:.1f}" r="{max(1.6, r * 0.06):.1f}" fill="#f3d27a" stroke="#8a5a1c" stroke-width="0.8"/>')
    out.append(f'<circle cx="{c[0]:.1f}" cy="{c[1]:.1f}" r="{r * 0.24:.1f}" fill="url(#heart)"/>')
    return "".join(out)


def bud(c, angle, size):
    a = math.radians(angle)
    ux, uy, nx, ny = math.cos(a), math.sin(a), -math.sin(a), math.cos(a)
    tip = (c[0] + ux * size, c[1] + uy * size)
    p = lambda f, s: (c[0] + ux * size * f + nx * size * s, c[1] + uy * size * f + ny * size * s)
    d = f"M {fmt(c)} C {fmt(p(0.2, 0.55), p(0.85, 0.3), tip)} C {fmt(p(0.85, -0.3), p(0.2, -0.55), c)} Z"
    return f'<path d="{d}" fill="url(#bud)" stroke="#8f6a2a" stroke-width="1.3"/>'


# ---- BRANCH -------------------------------------------------------------------
# Main stem: rises from the lower left to the twig under the bird's belly, and runs on
# behind the body (its tip is hidden by the bird).
STEM = [((300, 992), (420, 900), (560, 834), (700, 810)), ((700, 810), (750, 801), (800, 797), (852, 792))]
stem_svg, stem_pts = tapered(STEM, 16, 6.5)


def twig_at(x):
    """The twig's centre line (y) and width at x (as tapered() draws it)."""
    best = min(range(len(stem_pts)), key=lambda i: abs(stem_pts[i][0] - x))
    w = 16 + (6.5 - 16) * best / (len(stem_pts) - 1)
    return stem_pts[best][1], w


sprigs = [
    (((452, 902), (420, 852), (360, 790), (334, 716)), 7.5, 3.5),
    (((566, 852), (566, 800), (548, 740), (532, 684)), 6.5, 3.2),
    (((624, 822), (630, 798), (640, 776), (648, 758)), 5, 2.6),
    (((392, 942), (350, 952), (318, 938), (292, 912)), 6, 3),
]
sprig_svg = "".join(tapered([c], w0, w1)[0] for c, w0, w1 in sprigs)
leaves = "".join([
    leaf((420, 872), -128, 74, 22), leaf((372, 812), -40, 62, 19, "url(#leafDark)"), leaf((350, 760), -150, 58, 17),
    leaf((508, 868), 70, 66, 19, "url(#leafDark)"), leaf((560, 790), -150, 60, 18), leaf((552, 744), -30, 54, 16, "url(#leafDark)"),
    leaf((610, 838), -70, 60, 17), leaf((672, 816), 80, 50, 15, "url(#leafDark)"), leaf((340, 948), 100, 56, 17),
    leaf((470, 892), 40, 50, 15),
])
blooms = blossom((330, 694), 44, 8) + blossom((528, 660), 37, -14) + blossom((288, 902), 28, 30)
buds = bud((649, 756), -78, 28) + bud((304, 742), -150, 24)
branch = stem_svg + sprig_svg + leaves + blooms + buds

# ---- FEET -----------------------------------------------------------------------
# Two small dark feet under the belly; the tops of the legs are hidden by the body (drawn in front).
feet_parts, grips = [], []
for x, top_y in [(733, 770), (749, 784)]:
    cy, w = twig_at(x)
    tw = cy - w / 2                      # top of the twig at this foot
    ankle = (x - 1, tw - 1.5)
    grips.append([round(x), round(tw, 1)])
    feet_parts.append(f'<path d="M {x + 1} {top_y} L {fmt(ankle)}" stroke="#2a1f17" stroke-width="3.6" stroke-linecap="round" fill="none"/>')
    # Front toes close forward over the top of the twig and round its front; the hind toe grips behind.
    feet_parts.append(f'<path d="M {fmt(ankle)} C {fmt((x - 6, tw - 1.5), (x - 9.5, tw + 0.5), (x - 10.5, tw + w * 0.42))}" stroke="#2a1f17" stroke-width="2.6" stroke-linecap="round" fill="none"/>')
    feet_parts.append(f'<path d="M {fmt(ankle)} C {fmt((x - 3, tw - 1), (x - 5.5, tw + 0.5), (x - 6.5, tw + w * 0.3))}" stroke="#3a2b1f" stroke-width="2.2" stroke-linecap="round" fill="none"/>')
    feet_parts.append(f'<path d="M {fmt(ankle)} C {fmt((x + 4, tw - 0.5), (x + 6.5, tw + 1), (x + 7, tw + w * 0.38))}" stroke="#2a1f17" stroke-width="2.4" stroke-linecap="round" fill="none"/>')
feet = "".join(feet_parts)

# ---- FOLDED WING ------------------------------------------------------------------
# Lies along the back from the shoulder to just short of the tail tips: dark primaries
# with gold-lit edges, emerald coverts at the shoulder, a gold leading edge.
WING_FOLD = ("M 782 660 C 806 682, 836 716, 853 755 C 869 793, 881 846, 889 905 "
             "C 880 901, 870 889, 862 873 C 846 843, 826 801, 808 767 C 794 741, 780 713, 776 690 "
             "C 774 676, 776 664, 782 660 Z")
COVERT_FOLD = ("M 782 660 C 806 682, 832 712, 847 744 C 838 760, 822 772, 806 766 "
               "C 794 742, 780 713, 776 690 C 774 676, 776 664, 782 660 Z")
fold = f"""
<defs><clipPath id="foldClip"><path d="{WING_FOLD}"/></clipPath><clipPath id="foldCovert"><path d="{COVERT_FOLD}"/></clipPath></defs>
<path d="{WING_FOLD}" fill="url(#primary)"/>
<g clip-path="url(#foldClip)" fill="none" stroke-linecap="round">
  <path d="M 800 720 C 826 772, 852 830, 872 900" stroke="#7fe0cf" stroke-opacity="0.35" stroke-width="1.4"/>
  <path d="M 812 736 C 836 786, 858 840, 878 902" stroke="#0a2f33" stroke-opacity="0.45" stroke-width="1.6"/>
  <path d="M 790 708 C 816 764, 842 826, 864 892" stroke="#0a2f33" stroke-opacity="0.4" stroke-width="1.4"/>
  <path d="M 822 748 C 846 796, 866 850, 884 904" stroke="#d9b866" stroke-opacity="0.5" stroke-width="1.2"/>
</g>
<path d="M 862 873 C 870 889, 880 901, 889 905" stroke="url(#gold)" stroke-width="2.6" stroke-linecap="round" fill="none"/>
<path d="{COVERT_FOLD}" fill="url(#covert)"/>
{scales('foldCovert', 772, 656, 852, 772, 6.5, '#dafff6', 0.24, 2.4)}
<path d="M 782 660 C 806 682, 836 716, 853 755 C 869 793, 881 846, 889 905" stroke="url(#gold)" stroke-width="2.4" stroke-linecap="round" fill="none" opacity="0.9"/>
"""

# ---- FILES --------------------------------------------------------------------------
def box_of(*bs):
    x0 = min(b[0] for b in bs); y0 = min(b[1] for b in bs)
    return (x0, y0, max(b[0] + b[2] for b in bs) - x0, max(b[1] + b[3] for b in bs) - y0)


BODY_BOX = C["BODY_BOX"]
HEAD_BOX = (556, 572, 206, 106)
FOLD_BOX = (770, 654, 124, 256)
FEET_BOX = (716, 766, 52, 52)
COMPOSITION = (246, 520, 664, 492)   # branch + perched bird, with air above for the raised wing in flight


def write(name, box, inner, title, defs=ALL_DEFS):
    x, y, w, h = box
    s = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{x} {y} {w} {h}" width="{w}" height="{h}"><title>{title}</title><defs>{defs}</defs>{inner}</svg>\n'
    open(os.path.join(OUT, name + ".svg"), "w").write(s)


write("perch-body", BODY_BOX, C["body"], "Luftansa hummingbird: body")
write("perch-head", HEAD_BOX, C["HEAD_DEFS"] + C["head"], "Luftansa hummingbird: head")
write("perch-wing", FOLD_BOX, fold, "Luftansa hummingbird: folded wing")
write("perch-feet", FEET_BOX, feet, "Luftansa hummingbird: feet")
write("branch", COMPOSITION, branch, "Luftansa flowering branch", DEFS + EXTRA_DEFS)
# A preview of the whole perched composition (for review only).
write("perched-preview", COMPOSITION, branch + feet + C["body"] + C["head"] + fold, "Luftansa hummingbird, perched")

print(json.dumps({"composition": COMPOSITION, "head": HEAD_BOX, "fold": FOLD_BOX, "feet": FEET_BOX, "grips": grips,
                  "twigAt745": twig_at(745)}))
