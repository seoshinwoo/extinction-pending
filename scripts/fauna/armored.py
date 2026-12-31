"""Glyptodon and Deinosuchus, including their articulated plates and tails."""

from itertools import combinations
from math import atan2, cos, dist, pi, sin, sqrt, tau

from rig import Animal, gait, limb_ik


def _unit(p):
    length = sqrt(sum(x * x for x in p))
    return tuple(round(x / length, 7) for x in p)


def _dome_cells():
    """Dual of a triangular geodesic sphere, giving pentagons and hexagons."""
    phi = (1 + sqrt(5)) / 2
    corners = []
    for i in (-1, 1):
        for j in (-phi, phi):
            corners.extend([(0, i, j), (i, j, 0), (j, 0, i)])

    cells = {}
    for a, b, c in combinations(corners, 3):
        if max(dist(a, b), dist(a, c), dist(b, c)) > 2.01:
            continue
        points = {
            (i, j): _unit(tuple((3-i-j)*u + i*v + j*w for u,v,w in zip(a,b,c)))
            for i in range(4) for j in range(4-i)
        }
        for i in range(3):
            for j in range(3-i):
                opposite = [points[i, j]]
                if i + j < 2:
                    opposite.append(points[i+1, j+1])
                for p in opposite:
                    tri = p, points[i+1, j], points[i, j+1]
                    center = _unit(tuple(map(sum, zip(*tri))))
                    for corner in tri:
                        cells.setdefault(corner, []).append(center)

    for (x, y, z), ring in cells.items():
        if z < -.08:
            continue

        def azimuth(p):
            u, v, w = p
            return atan2(w - z*(u*x+v*y+w*z), x*v-y*u)

        yield (x, y, z), sorted(ring, key=azimuth)


def _shell(a):
    # A dark seam between broad raised shields, a sand-coloured lip below.
    a.loft("Body", 0x685054, [
        (-1, 0, 6.9, 12.8, 9.3), (-1, 0, 8.5, 14.9, 10.45),
        (-1, 0, 9.7, 14.5, 10.1), (-1, 0, 13, 13.8, 9.65),
        (-1, 0, 16, 11.8, 8.3), (-1, 0, 18.6, 8.4, 5.9),
        (-1, 0, 20, 4.5, 3.1),
    ], 22, axis="z")
    a.loft("Body", 0xD5A26F, [
        (-1, 0, 6.8, 13.1, 9.55), (-1, 0, 7.4, 14.9, 10.66),
        (-1, 0, 8.25, 15.1, 10.75), (-1, 0, 8.6, 14, 10.1),
    ], 22, axis="z")

    shades = (0xA57A66, 0x936A60, 0xAB826D, 0x986D61, 0x9C7268)
    for i, (center, outline) in enumerate(_dome_cells()):
        def plate(factor, elevation):
            result = []
            for corner in outline:
                x, y, z = _unit(tuple(u + factor*(v-u) for u,v in zip(center,corner)))
                result.append((-1+x*(15.1+elevation), y*(10.8+elevation),
                               9.1+max(-.09, z)*(11.9+elevation)))
            return result

        edge = plate(.99, .05)
        crown = plate(.77, .48)
        mid = tuple(sum(values)/len(values) for values in zip(*crown))
        for j in range(len(outline)):
            a.tri("Body", 0x805952, edge[j-1], edge[j], crown[j])
            a.tri("Body", 0x805952, edge[j-1], crown[j], crown[j-1])
            a.tri("Body", shades[i % len(shades)], crown[j-1], crown[j], mid)


def _legs(a, croc):
    # The alligator's limbs spread sideways. The armadillo carries its weight
    # on short, thick pillars. Both use the same foot-lock calculation.
    legs = []
    for front in (False, True):
        direction = 1 if front else -1
        for side in (-1, 1):
            key = ("Front" if front else "Back") + ("_L" if side > 0 else "_R")
            upper, lower, paw = key+"_Upper", key+"_Lower", key+"_Paw"
            if croc:
                hip = (11*direction, 5*side, 6.8)
                knee = (6.8*direction, 9.7*side, 4.6)
                ankle = (11.4*direction, 10.6*side, 1.11)
                skin, shadow, nail = 0x517661, 0x426456, 0xD1B985
                radii = [2.05, 1.93, 1.61, 1.04]
                foot = (2.9, 1.76, .84)
            else:
                hip = (-1+7.9*direction, 5.58*side, 8.3)
                knee = (-1+5.17*direction, 5.98*side, 5.12)
                ankle = (-1+8.0*direction, 6.1*side, 1.63)
                skin, shadow, nail = 0xAC6F48, 0x84533C, 0xE4BB8A
                radii = [2.9, 2.86, 2.32, 1.73]
                foot = (2.42, 2.07, 1.32)
            a.bone(upper, "Body", hip)
            a.bone(lower, upper, knee)
            a.bone(paw, lower, ankle)
            a.tube(upper, skin, [hip, knee], radii[:2], 8)
            a.oval(upper, skin, knee, (radii[1],)*3, 8, 4)
            a.tube(lower, skin, [knee, ankle], radii[2:], 8)
            x, y, _ = ankle
            length, width, height = foot
            a.loft(paw, shadow, [
                (x+.55, y, .01, .86*length, .82*width),
                (x+.59, y, height*.72, length, width),
                (x+.18, y, height*1.41, length*.69, width*.86),
                (x, y, height*1.86, length*.46, width*.71),
            ], 8, axis="z")
            for j in (-1, 0, 1):
                toe_x = x+length*(.79-.12*abs(j))
                toe_y = y+width*j*.49
                a.loft(paw, nail, [
                    (toe_x-.43, toe_y, .57*height, .52, .51*height),
                    (toe_x+.63, toe_y, .44*height, .47, .37*height),
                    (toe_x+1.09, toe_y+.15*j, .14*height, .23, .12*height),
                ], 6)
            # Diagonally opposite feet lead one another by a fraction of a beat.
            phase = (0 if side > 0 else .5) + (.43 if front else 0)
            legs.append((upper, lower, paw, hip, knee, ankle, phase))
    return legs


def _plant(pose, legs, bounce, time=0, stride=0, lift=0, lean=0):
    for upper, lower, paw, hip, knee, ankle, phase in legs:
        x, z = gait(time+phase, stride, lift, .62) if stride else (0, 0)
        thigh, shin = limb_ik(hip, knee, ankle, x-lean, z-bounce)
        pose[upper] = (0, thigh, 0)
        pose[lower] = (0, shin, 0)
        pose[paw] = (0, -thigh-shin, 0)
    return pose


def _pulse(t, start, end):
    return sin(pi*min(1, max(0, (t-start)/(end-start))))**2


def _fall(t):
    u = min(1, max(0, (t-.08)/.67))
    return u*u*(3-2*u)


def glyptodon():
    a = Animal("Glyptodon")
    a.bone("Body", "Root", (-1, 0, 8.5))
    a.bone("Head", "Body", (10.3, 0, 9.4))
    a.oval("Body", 0xB87D52, (-.1, 0, 8.7), (13.3, 8.6, 5.1), 12, 6)
    a.oval("Body", 0xE2AE76, (10.2, 0, 8.3), (4.1, 4.9, 3.27))
    _shell(a)
    legs = _legs(a, False)

    a.loft("Head", 0xC88B56, [
        (10.1, 0, 9.8, 3.8, 3.9), (14, 0, 9.7, 4.98, 4.4),
        (16.1, 0, 9.01, 4.62, 4.16), (18.5, 0, 8.45, 3.37, 3.31),
        (20.55, 0, 7.66, 2.82, 2.36),
    ], 12)
    a.oval("Head", 0xEBC292, (18.97, 0, 6.83), (3.75, 3.12, 2.22))
    a.loft("Head", 0x614338, [
        (21.27, 0, 7.88, 2.63, 1.8), (22.78, 0, 7.68, 2.47, 1.56),
        (23.1, 0, 7.65, 2.24, 1.2),
    ], 10)
    # Short, down-sloping bony forehead plate and a small pair of rounded ears.
    a.loft("Head", 0x967267, [
        (11.15, 0, 13, 2.78, 1.08), (13.81, 0, 13.16, 4.26, 1.72),
        (16.31, 0, 12.73, 3.96, 1.4), (18.73, 0, 11.28, 2.21, .75),
        (19.66, 0, 10.56, 1.11, .32),
    ], 9)
    for side in (-1, 1):
        ear = "Ear_L" if side > 0 else "Ear_R"
        a.bone(ear, "Head", (13.8, 4.12*side, 10.27))
        a.oval(ear, 0x9E6044, (13.43, 4.6*side, 11.18), (1.24, .74, 1.57), 8, 4,
               (side*-15, -23, 0))
        a.oval(ear, 0xC98666, (13.49, 5.05*side, 11.37), (.73, .42, 1.02), 8, 4,
               (side*-15, -23, 0))
        eye = "Eye_L" if side > 0 else "Eye_R"
        a.bone(eye, "Head", (17.47, 3.78*side, 9.92))
        a.oval("Head", 0x55352F, (17.53, 3.84*side, 9.93), (.92, .34, .14), 8, 4,
               (0, 0, -side*23))
        a.oval(eye, 0x834C37, (17.47, 3.78*side, 9.92), (1.09, .53, 1.02), 9, 5,
               (0, 0, -side*23))
        a.oval(eye, 0x2D2325, (17.68, 4.08*side, 9.97), (.74, .39, .72), 9, 5,
               (0, 0, -side*23))
        a.oval("Head", 0x32262A, (23.05, 1.2*side, 7.96), (.17, .41, .42), 7, 4)
    segments = [(-13, 0, 8.4), (-16.8, 0, 6.78), (-20.1, 0, 5.19),
                (-23.2, 0, 4.15), (-26.15, 0, 3.72)]
    parent = "Body"
    for i, (p, q) in enumerate(zip(segments, segments[1:])):
        name = f"Tail_{i}"
        a.bone(name, parent, p)
        width = 2.49-.31*i
        a.tube(name, 0x80534A, [p, q], [width*.92, width*.78], 9)
        mid = tuple((u+v)/2 for u,v in zip(p,q))
        a.tube(name, 0xA47B69, [p, mid, q], [width, width*1.09, width*.74], 9)
        parent = name
    a.oval(parent, 0x936860, segments[-1], (1.24, 1.21, 1.16), 8, 4)

    def pose(t, walk=False, attack=False):
        phase = tau*t
        stride = 9.2
        windup = _pulse(t, 0, .46) if attack else 0
        thrust = _pulse(t, .34, .89) if attack else 0
        bounce = .26*cos(2*phase) if walk else .11*sin(phase)
        bounce += .53*thrust-.91*windup
        lean = 1.83*thrust-1.13*windup
        blink = _pulse(t, .57, .635) if not (walk or attack) else 0
        motion = {
            "Body": (0, 0, 0, lean, 0, bounce),
            "Eye_L": (0, 0, 0, -.5*blink, -1.18*blink, 0),
            "Eye_R": (0, 0, 0, -.5*blink, 1.18*blink, 0),
            "Head": (0, 3*sin(phase)-1-25*thrust+18*windup, 5*sin(phase)),
            "Ear_L": (17*_pulse(t, .35, .52), 0, 0),
            "Ear_R": (-14*_pulse(t, .46, .65), 0, 0),
        }
        for i in range(4):
            motion[f"Tail_{i}"] = (0, -bounce*1.35, 5*sin(phase-.62*i) + 7*windup-13*thrust)
        return _plant(motion, legs, bounce, t, stride if walk else 0, 1.38, lean)

    def death(t):
        u = _fall(t)
        sink = -3.12*u-.27*_pulse(t,.6,.91)
        motion = {
            "Body": (0, 0, 0, 0, 0, sink),
            "Head": (12*u, 5.3*u, 28*u),
            "Eye_L": (0, 0, 0, -.5*u, -1.18*u, 0),
            "Eye_R": (0, 0, 0, -.5*u, 1.18*u, 0),
            "Tail_1": (0, 12*u, 23*u),
        }
        return _plant(motion, legs, sink)

    a.clip("Idle", 3.4, pose)
    a.clip("Walk", 1.44, lambda t: pose(t, walk=True), stride=9.2)
    a.clip("Attack", 1.18, lambda t: pose(t, attack=True))
    a.clip("Death", 1.72, death)
    return a


def _scute(a, skin, x, center_y, z, length, width, height, shade):
    """One raised keellike scale with a swept rear edge."""
    a.loft(skin, shade, [
        (x+.49*length, center_y, z-.24, .22*width, .42*height),
        (x+.19*length, center_y, z, .52*width, .73*height),
        (x-.35*length, center_y, z+.14, .47*width, height),
        (x-.57*length, center_y, z-.08, .29*width, .39*height),
    ], 5)


def _croc_body(a):
    # The ridges, belly and outer skin all deform against the same spine.
    chain = [("Body", -9), ("Tail_1", -14), ("Tail_2", -23),
             ("Tail_3", -32), ("Tail_4", -40), ("Tail_5", -48), ("Tail_6", -56)]
    for (parent, _), (name, x) in zip(chain, chain[1:]):
        a.bone(name, parent, (x, 0, 5.1 if x > -30 else 3.1))

    def skin(point):
        x = point[0]
        for (prev, _), (bone, pivot) in zip(chain, chain[1:]):
            if x >= pivot+3:
                return {prev: 1.}
            if x > pivot-3:
                k = (x-pivot+3)/6
                return {prev: k, bone: 1-k}
        return {chain[-1][0]: 1.}

    sections = [
        (-61, 0, 2.4, .08, .18), (-56, 0, 2.08, 1.06, 1.14),
        (-51, 0, 2.21, 1.62, 1.64), (-46, 0, 2.57, 2.04, 2.04),
        (-41, 0, 2.92, 2.51, 2.32), (-36, 0, 3.24, 3.22, 2.55),
        (-31, 0, 3.75, 3.71, 3.11), (-26, 0, 4.34, 4.23, 3.43),
        (-21, 0, 5.1, 4.67, 3.81), (-16, 0, 6.12, 5.58, 4.1),
        (-11, 0, 6.68, 6.95, 4.7), (-6, 0, 6.79, 7.82, 5.12),
        (0, 0, 6.75, 8.3, 5.41), (6, 0, 6.82, 7.68, 5.19),
        (11, 0, 7.1, 6.6, 4.7), (15, 0, 7.45, 6.4, 4.31),
        (19, 0, 7.43, 5.7, 3.83),
    ]
    a.loft(skin, 0x638768, sections, 12)
    # Soft yellow flank grading into a paler belly.
    belly = [(x, y, z-.33*h, .96*w, .71*h) for x,y,z,w,h in sections]
    a.loft(skin, 0xC8BA79, belly, 12)
    for i, (x, _, z, w, h) in enumerate(sections[1:-1]):
        # A single row at the tip branches into two along the hips.
        shade = 0x395948 if i % 3 == 1 else 0x456A55
        if x <= -31:
            _scute(a, skin, x, 0, z+h-.2, 4.8, min(2.2, w), min(1.8, h*.61), shade)
        else:
            for side in (-1, 1):
                _scute(a, skin, x, w*.29*side, z+.91*h, 5.04, .48*w, 1.86, shade)
                if -15 <= x <= 11:
                    _scute(a, skin, x+.48, w*.685*side, z+.6*h, 4.45, .34*w, 1.42, 0x547353)
        if i and x <= -16:
            for side in (-1, 1):
                a.oval(skin, 0x406456, (x, side*w*.88, z+.18*h),
                       (1.16, w*.17, h*.52), 6, 4, rot=(0, -28, 0))


def _croc_snout(a):
    # Flat opposed biting surfaces keep the seam closed all along the snout.
    a.bone("Head", "Body", (14.5, 0, 7.42))
    a.bone("Jaw", "Head", (18.1, 0, 6.43))
    a.loft("Head", 0x608464, [
        (12.3, 0, 7.83, 5.65, 3.69), (17.22, 0, 8.21, 7.08, 4.58),
        (20.9, 0, 8.43, 6.66, 4.48), (23.5, 0, 8.02, 5.32, 3.22),
        (26, 0, 7.86, 3.57, 1.48),
    ], 12)
    upper = [
        (18, 6.75, 6.44, 4.92), (22, 6.26, 6.51, 4.61),
        (25.58, 5.13, 6.55, 3.83), (29.75, 4.47, 6.43, 3.27),
        (33.7, 4.27, 6.56, 2.93), (36.7, 4.54, 6.37, 3.39),
        (39, 3.9, 6.52, 3.3), (40.28, 2.12, 6.77, 2.54),
    ]
    lower = [(14.6, 4.8, 6.47, 2.2), (16.9, 5.8, 6.2, 3)]
    lower.extend((x-.18, width*.93, z-.49, h*.72) for x,width,z,h in upper)
    outline = [(1, 0), (.95, .53), (.64, .9), (0, 1), (-.64, .9), (-.95, .53), (-1, 0)]
    for is_top, sections in ((True, upper), (False, lower)):
        bone = "Head" if is_top else "Jaw"
        color = 0x78945E if is_top else 0xDEC788
        height_sign = 1 if is_top else -1
        rows = [[(x, u*w, z+height_sign*h*v) for u,v in outline]
                for x,w,z,h in sections]
        if not is_top:
            rows = [row[::-1] for row in rows]
        for first, second in zip(rows, rows[1:]):
            for j in range(len(outline)):
                shade = color if j else 0x8A4141
                a.tri(bone, shade, first[j-1], first[j], second[j])
                a.tri(bone, shade, first[j-1], second[j], second[j-1])
        for j in range(2, len(outline)):
            a.tri(bone, color, rows[-1][0], rows[-1][j-1], rows[-1][j])
            a.tri(bone, color, rows[0][0], rows[0][j], rows[0][j-1])
    a.oval("Jaw", 0xB25A4A, (30.23, 0, 5.79), (8.94, 3.38, .41), 12, 4)
    a.oval("Head", 0x3B3131, (30.15, 0, 6.3), (10, 4.21, .32), 10, 4)
    for side in (-1, 1):
        # Forward-set eyes and tall bony orbital rims.
        a.oval("Head", 0x527453, (20.3, side*4.3, 11.37), (3.09, 2.51, 2.47), 9, 6)
        eye = "Eye_L" if side > 0 else "Eye_R"
        a.bone(eye, "Head", (21.59, side*5.67, 11.59))
        a.oval("Head", 0x2C4135, (21.68, side*5.95, 11.59), (.98, .62, .13), 8, 4,
               rot=(0, 0, -side*37))
        a.oval(eye, 0xCF983B, (21.59, side*5.67, 11.59), (1.18, 1.06, 1.08), 9, 6)
        a.oval(eye, 0x242429, (22.15, side*6.17, 11.63), (.71, .63, .83), 8, 6)
        a.oval("Head", 0x739457, (20.74, side*4.95, 12.69),
               (2.83, 1.81, .86), 8, 4, rot=(0, 10, -side*13))
        a.oval("Head", 0x617D48, (37.65, side*1.79, 9.09), (1.94, 1.3, 1.18), 9, 4)
        a.oval("Head", 0x2B3832, (38.32, side*1.93, 9.88), (.8, .65, .44), 8, 4,
               rot=(0, 19, 0))
        for x, width, length in [(24.15, 5.49, 1.55), (27.38, 4.87, 2.1),
                                 (30.8, 4.28, 1.29), (33.7, 4.16, 1.38),
                                 (36.43, 4.27, 1.85), (38.98, 3.67, 1.19)]:
            a.tube("Head", 0xFFEAC0, [(x, side*width, 6.89),
                                     (x-.14, side*(width+.06), 6.62-length)],
                   [.66, .06], 6)
        a.tube("Head", 0xFFEAC0, [(40.08, side*1.43, 6.89),
                                  (40.11, side*1.43, 5.31)], [.55, .03], 6)
        for x, width in [(25.86, 4.74), (29.25, 4.1), (35.03, 3.96), (37.7, 3.94)]:
            a.tube("Jaw", 0xF1DAB2, [(x, side*width, 5.66), (x+.14, side*(width+.34), 7.45)],
                   [.49, .03], 6)


def deinosuchus():
    a = Animal("Deinosuchus")
    a.bone("Body", "Root", (0, 0, 6.9))
    _croc_body(a)
    _croc_snout(a)
    legs = _legs(a, True)

    def pose(t, walk=False, attack=False):
        phase = tau*t
        windup = _pulse(t, 0, .52) if attack else 0
        snap = _pulse(t, .35, .84) if attack else 0
        bounce = (.22*cos(2*phase) if walk else .12*sin(phase)) + .46*windup - .42*snap
        turn = (5.8 if walk else 3.31)*sin(phase)
        lean = 2.35*snap-1.23*windup
        blink = _pulse(t, .28, .38) if not (walk or attack) else 0
        motion = {
            "Body": (0, 0, 0, lean, 0, bounce),
            "Eye_L": (0, 0, 0, -1.16*blink, -1.55*blink, -.2*blink),
            "Eye_R": (0, 0, 0, -1.16*blink, 1.55*blink, -.2*blink),
            "Head": (0, -2-1.43*sin(phase)-24*windup+6*snap, turn-9*windup),
            "Jaw": (0, 1.1+.8*sin(phase)+34*windup, 0),
        }
        for i in range(1, 7):
            pitch = -2.1*bounce if i == 1 else 0
            motion[f"Tail_{i}"] = (0, pitch, (7 if walk else 4)*sin(phase-.54*i) + 6*windup-6*snap)
        return _plant(motion, legs, bounce, t, 15 if walk else 0, 1.25, lean)

    def death(t):
        u = _fall(t)
        motion = {
            "Body": (0, 0, 0, 0, 0, -1.08*u),
            "Head": (0, -3*u, -19*u),
            "Eye_L": (0, 0, 0, -1.16*u, -1.55*u, -.2*u),
            "Eye_R": (0, 0, 0, -1.16*u, 1.55*u, -.2*u),
            "Jaw": (0, 7.7*u, 0),
        }
        for i in range(1, 7):
            motion[f"Tail_{i}"] = (0, 3.1*u if i == 1 else 0, u*(7+4*sin(8*t-i*.34)))
        return _plant(motion, legs, -1.08*u)

    a.clip("Idle", 3.7, pose)
    a.clip("Walk", 1.4, lambda t: pose(t, walk=True), stride=15)
    a.clip("Attack", 1.1, lambda t: pose(t, attack=True))
    a.clip("Death", 1.65, death)
    return a
