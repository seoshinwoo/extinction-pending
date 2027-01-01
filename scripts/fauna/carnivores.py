"""Northern, desert and rainforest predators, in the rig's forward/left/up axes."""

from math import cos, hypot, radians, sin, tau
from typing import NamedTuple

from mammals import _blend, _leg_pose, _limb_bones, _pulse
from rig import Animal, gait


class Coat(NamedTuple):
    fur: int
    saddle: int
    bib: int
    marks: int
    ears: int
    eyes: int
    paws: int


SIDES = (("L", 1), ("R", -1))
CATS = ("Jaguar", "SnowLeopard")
FOXES = ("Fennec", "ArcticFox")
INK = 0x211C26


def _pelage(a, coat, sections):
    """Shape the throat and belly as part of the coat. Blend the ruff into the skull."""
    neck = a.bones["Head"][1][0]

    def skin(p):
        w = _blend(neck-4.8, neck-.9, p[0])
        return {"Body": 1-w, "Head": w}

    previous = None
    for i, (x, z, width, depth) in enumerate(sections):
        ring = [(x, width*cos(tau*j/16), z+depth*sin(tau*j/16)) for j in range(16)]
        if previous:
            for j in range(16):
                # j=4 is the spine. Break the saddle edge at the hip and shoulder.
                side = min((j-4) % 16, (3-j) % 16)
                color = coat.fur
                if side < (3 if i in (2, 5, 6) and a.name == "DireWolf" else 2):
                    color = coat.saddle
                if side >= (5 if x > neck-4 else 6):
                    color = coat.bib
                k = (j+1) % 16
                corners = previous[j], previous[k], ring[k], ring[j]
                a.tri(skin, color, *corners[:3])
                a.tri(skin, color, corners[0], corners[2], corners[3])
                if (a.name in (*CATS, "Hyena") and 1 <= side <= 4
                        and 2 <= i < len(sections)-1 and (i+j) % 3 != 1):
                    _spot(a, skin, coat, corners, i+j)
        previous = ring


def _spot(a, skin, coat, corners, seed):
    """Inset a polygonal rosette into a coat facet, sharing its skin weights."""
    # Small outward bias avoids coplanar flicker, including where the coat flexes.
    dy = corners[1][1]-corners[0][1]
    dz = corners[1][2]-corners[0][2]
    bias = .12/hypot(dy, dz)

    def patch(u, v):
        weights = ((1-u)*(1-v), u*(1-v), u*v, (1-u)*v)
        return tuple(sum(w*x for w, x in zip(weights, axis))+offset
                     for axis, offset in zip(zip(*corners), (0, dz*bias, -dy*bias)))

    width = .28 + .04*(seed % 3)
    height = .29 + .06*(seed % 2)
    outline = [(.5+width*cos(tau*j/7), .5+height*sin(tau*j/7)) for j in range(7)]
    outer = [patch(u, v) for u, v in outline]
    inner = [patch(.5+.43*(u-.5), .5+.43*(v-.5)) for u, v in outline]
    for j in range(7):
        if a.name == "Hyena" or seed % 4 == 0:
            a.tri(skin, coat.marks, outer[j-1], outer[j], patch(.5, .5))
        else:
            a.tri(skin, coat.marks, outer[j-1], outer[j], inner[j])
            a.tri(skin, coat.marks, outer[j-1], inner[j], inner[j-1])
            a.tri(skin, coat.saddle, inner[j-1], inner[j], patch(.5, .5))


def _face(a, coat, x, z):
    cat = a.name in CATS
    fox = a.name in FOXES
    bear = a.name == "CaveBear"
    hyena = a.name == "Hyena"
    muzzle = 4.55 if cat else 5.6 if fox else 6.45
    width = 3.95 if bear else 3.65 if cat or fox else 3.28
    snout = 1.27 if fox else 2.38 if bear else 1.92
    chin = coat.marks if hyena else coat.bib
    a.bone("Jaw", "Head", (x+.75, 0, z-1.38))
    a.loft("Head", coat.fur, [
        (x-3.5, 0, z-.2, width*.65, 2.42),
        (x-1.6, 0, z+.1, width, 3.54),
        (x+.55, 0, z, width, 3.36),
        (x+2.36, 0, z-.12, width*.76, 2.58),
        (x+3.48, 0, z-.48, snout, 1.21),
    ], 12)
    nose_color = coat.marks if hyena else coat.bib if bear else coat.fur
    a.loft("Head", nose_color, [
        (x+1.8, 0, z-.4, 2.25, 1.72),
        (x+muzzle*.71, 0, z-.61, snout*1.07, 1.33),
        (x+muzzle, 0, z-.67, snout*.81, .93)
    ])
    a.oval("Head", INK, (x+muzzle, 0, z-.34), (.69, snout*.77, .69), 9, 5)
    a.oval("Head", 0x51434B, (x+muzzle+.14, 0, z+.12), (.42, snout*.56, .24), 7, 4)
    length = (muzzle-1)*.5
    a.oval("Jaw", chin, (x+length+.79, 0, z-2.12), (length+.5, snout, .74), 9, 5)
    a.oval("Jaw", INK, (x+length+.98, 0, z-1.7), (length+.34, snout*1.04, .46), 9, 4)
    a.oval("Jaw", 0xCB7278, (x+length+1.33, 0, z-1.48), (length*.88, snout*.74, .33), 8, 4)
    for side, s in SIDES:
        _ear(a, coat, side, s, x, z, width)
        # Flared, two-tone cheek fans, especially prominent on the foxes.
        if fox or a.name == "DireWolf":
            for j in range(2):
                a.loft("Head", coat.fur if j else coat.bib, [
                    (x+2.87, 1.71*s, z-.94+j, .54, .45),
                    (x+1.1, 2.62*s, z-1.31+j, 1.31, 1.05),
                    (x-.82, 3.35*s, z-1.39+j, 1.12, 1.22),
                    (x-2.6-j, (4.88-j*.4)*s, z-2.43+j*1.8, 0, 0),
                ], 7)
        eye_y = width*.73
        eye = a.bone("Eye_"+side, "Head", (x+2.31, s*eye_y, z+.69))
        a.oval(eye, coat.marks, (x+2.08, s*(eye_y-.1), z+.6),
               (.8, .61, .84), 8, 5, (0, 0, -s*32))
        a.oval(eye, coat.eyes, (x+2.34, s*eye_y, z+.64), (.62, .5, .61), 8, 5)
        a.oval(eye, INK, (x+2.61, s*(eye_y+.22), z+.66),
               (.41, .36, .52), 8, 5)
        a.oval(eye, 0xFFFFEE, (x+2.81, s*(eye_y+.39), z+.93),
               (.16, .16, .17), 6, 4)
        a.oval("Head", coat.bib, (x+2.02, s*(eye_y-.05), z+1.51),
               (.63, .92, .37), 8, 4, (s*18, 9, s*34))
        # Whisker pads and upper canines articulate separately from the chin.
        a.oval("Head", chin, (x+muzzle-.73, s*snout*.57, z-1.18),
               (1.41, snout*.66, .86), 8, 5)
        for j in range(2):
            a.oval("Head", coat.marks, (x+muzzle-1.04+.57*j, s*snout*1.2, z-1.16+.16*j),
                   (.18, .14, .14), 6, 3)
        a.tube("Head", 0xFFEBC7, [
            (x+muzzle-.96, s*snout*.87, z-1.35),
            (x+muzzle-.88, s*snout*.94, z-2.04),
            (x+muzzle-1.14, s*snout*.99, z-2.7),
        ], [.38, .3, 0], 7)
        if cat:
            a.tube("Head", coat.marks, [
                (x+2.63, s*(eye_y-.1), z+.51),
                (x+2.76, s*2.31, z-.24),
                (x+2.15, s*2.71, z-1.54),
            ], [.15, .27, .12], 6)
            for j in range(3):
                a.oval("Head", coat.marks, (x+1.13-j*.9, s*(width-.14), z-.78+.58*j),
                       (.37, .32, .28), 6, 4)
                a.oval("Head", coat.marks, (x+.52+j*.54, s*(.54+.23*j), z+3.24-.35*j),
                       (.45, .25, .22), 6, 4)


def _ear(a, coat, side, s, x, z, width):
    y = width*.63*s
    ear = a.bone("Ear_"+side, "Head", (x-1.02, y, z+2.01))
    if a.name in CATS or a.name in ("CaveBear", "Hyena"):
        height = 2.61 if a.name == "Hyena" else 1.52
        turn = (-s*25, -12, s*32)
        center = (x-1.1, y*1.21, z+2.98)
        a.oval(ear, coat.marks, center, (.89, 1.37, height), 9, 5, turn)
        a.oval(ear, coat.ears, (x-.53, y*1.32, z+3.02), (.44, .99, height*.74), 8, 5, turn)
        if a.name in CATS:
            a.oval(ear, coat.bib, (x-1.73, y*1.04, z+3.12), (.42, .73, .74), 8, 4, turn)
    else:
        height, flare = {"Fennec": (7.8, 3.54), "ArcticFox": (3.21, 1.32),
                         "DireWolf": (4.82, 1.63)}[a.name]
        breadth = 2.45 if a.name == "Fennec" else 1.58
        for lining, color in ((False, coat.saddle), (True, coat.ears)):
            sections = []
            for t, w in ((0, .67), (.34, 1), (.72, .65), (1, 0)):
                level = .1+t*.78 if lining else t
                sections.append((x-.95-.66*level+(.76*w if lining else 0),
                                 y+s*flare*level, z+1.92+height*level,
                                 w*(.35 if lining else 1.07),
                                 breadth*w*(.78 if lining else 1)))
            a.loft(ear, color, sections, 8, "z")


def _limb(a, coat, name, joints, mass):
    front = name.startswith("Front")
    bear = a.name == "CaveBear"
    _limb_bones(a, name, *joints)
    (x, y, z), (kx, _, kz), (wx, _, wz) = joints
    upper = mass if front else mass*1.12
    a.loft(name, coat.fur, [
        (x, y, z+3.4, upper*1.51, upper*.61),
        (x, y, z+.9, upper*2.63, upper*1.94),
        (x, y, z-1.3, upper*2.72, upper*1.97),
        ((x+kx)*.5, y, (z+kz)*.5, upper*2.31, upper*1.55),
        (kx, y, kz, mass*1.48, mass*1.36),
        (kx, y, kz-.86*mass, mass*1.08, mass*.96),
    ], 9, "z")
    if a.name in CATS or a.name == "Hyena":
        s = 1 if y > 0 else -1
        for dx, dz, depth in ((-.2, .91, 1.83), (-1.38, -.23, 1.63), (.93, -.75, 1.75),
                              (-.37, -1.75, 1.77)):
            a.oval(name, coat.marks, (x+dx*upper, y+s*depth*upper, z+dz*upper),
                   (.46*upper, .29*upper, .43*upper), 7, 4)
    # The hind shank narrows at the raised heel before angling forward to the toes.
    heel = ((kx+wx)*.5 if front else wx-.89*mass, y, (kz+wz)*.5)
    shin = coat.marks if a.name in ("Hyena", "DireWolf") else coat.fur
    a.loft(name+"Lower", shin, [
        (kx, y, kz+.91*mass, mass*1.07, mass*.98),
        (kx, y, kz, mass*1.58, mass*1.39),
        (*heel, mass*1.19, mass*1.13),
        (wx, y, wz, mass*1.01, mass*1.07),
        (wx, y, wz-.46*mass, mass*.94, mass*.87),
    ], 8, "z")
    paw = name+"Paw"
    a.loft(paw, coat.paws, [
        (wx+.45*mass, y, 0, mass*1.63, mass*1.29),
        (wx+.45*mass, y, .51*mass, mass*1.78, mass*1.44),
        (wx+.15*mass, y, 1.24*mass, mass*1.39, mass*1.21),
        (wx, y, wz+.38*mass, mass*.99, mass),
    ], 8, "z")
    for toe in range(-2 if bear else -1, 3 if bear else 2):
        tx, ty = wx+(1.78-.17*abs(toe))*mass, y+toe*mass*(.52 if bear else .81)
        a.oval(paw, coat.paws, (tx, ty, .56*mass), (.78*mass, .56*mass, .56*mass), 6, 4)
        if bear or a.name in CATS:
            a.tube(paw, 0xEDCEA3 if bear else INK, [
                (tx+.48*mass, ty, .61*mass), (tx+.87*mass, ty, .47*mass),
                (tx+(1.55 if bear else 1)*mass, ty, .04*mass),
            ], [.22*mass, .19*mass, 0], 5)


def _tail(a, coat, z):
    base = (-9.6, 0, z+1)
    a.bone("Tail", "Body", base)
    if a.name == "CaveBear":
        a.oval("Tail", coat.saddle, (-11.56, 0, z+.81), (1.82, 1.73, 1.69), 8, 4)
        return
    if a.name in CATS:
        snow = a.name == "SnowLeopard"
        length = 1.34 if snow else 1
        width = 1.4 if snow else .95
        points = [(-9.6-length*x, 0, z+dz) for x, dz in (
            (0, 1), (2.5, .7), (4.5, -.51), (6, -2.04), (7.2, -3.73),
            (8.7, -5.32), (10.43, -6.22), (12.45, -6.44), (14.14, -5.57),
            (15, -4.46), (15.4, -3.09), (15.68, -1.86))]
        for j in (3, 6, 9):
            a.bone("Tail"+str(j), "Tail" if j == 3 else "Tail"+str(j-3), points[j])
        for j, (start, end) in enumerate(zip(points, points[1:])):
            bone = "Tail" if j < 3 else "Tail"+str(j//3*3)
            color = coat.marks if j % 2 or j == 10 else coat.fur
            radius = width*(1.16-.032*j)
            a.tube(bone, color, [start, end], [radius, radius*.98], 8)
            # A rounded cuff closes the inside of each bend as the tip curls.
            a.oval(bone, color, end, (radius, radius, radius), 8, 4)
    else:
        fox = a.name in FOXES
        hyena = a.name == "Hyena"
        reach = 4.8 if hyena else 12.2 if fox else 9.2
        width = 2.92 if fox else 1.74
        drop = 4.3 if fox else 7.3
        middle = (-10-reach*.51, 0, z-drop*.43)
        a.bone("Brush", "Tail", middle)

        def skin(p):
            w = _blend(-middle[0]-1.5, -middle[0]+1.5, -p[0])
            return {"Tail": 1-w, "Brush": w}

        edge = (-10-reach*.8, 0, z-drop*.88, width*.74, width*.84)
        a.loft(skin, coat.saddle, [
            (*base, 1.27, 1.51), (-10-reach*.25, 0, z+.1, width*.75, width*.82),
            (*middle, width, width*1.18), edge,
        ], 9)
        a.loft("Brush", coat.bib if fox else coat.marks, [
            edge, (-10-reach, 0, z-drop, width*.44, width*.5),
            (-10-reach*1.24, 0, z-drop+.86, 0, 0),
        ], 9)


def _mane(a, coat, profile):
    if a.name == "CaveBear":
        # Pale chest crescent.
        for _, s in SIDES:
            a.tube("Body", coat.bib, [(10.65, 0, 10.31), (10.11, 2.74*s, 11.93),
                                       (8.88, 4.9*s, 14.6)], [1.02, .97, .24], 7)
    elif a.name in ("DireWolf", "Hyena"):
        for x, z, width, depth in profile[2:-1]:
            if a.name == "DireWolf" and x < 4:
                continue
            rise = 2.8 if x >= 3 else 1.55
            a.loft("Body", coat.marks, [
                (x, 0, z+depth-1.44, 2.1, width*.57),
                (x-.29, 0, z+depth+.42, 1.86, width*.42),
                (x-2.12, 0, z+depth+rise, 0, 0),
            ], 6, "z")


def _animate(a, pivot, legs, stride, walk, attack):
    cat = a.name in CATS
    fox = a.name in FOXES
    bear = a.name == "CaveBear"
    hyena = a.name == "Hyena"
    # A bear places its same-side forepaw slightly behind the hind paw in time.
    lead = .26 if bear else .11
    phases = {"Front_L": 0, "Back_R": lead, "Front_R": .5, "Back_L": .5+lead}

    def pose(t, action):
        idle, walking = action == "Idle", action == "Walk"
        biting, dying = action == "Attack", action == "Death"
        beat, sway = sin(tau*t), sin(tau*t*2)
        breath = sway if idle else 0
        step = sway if walking else 0
        scan = (21 if fox else 12)*beat if idle else 0
        flick = _pulse(t, .63, .68, .7, .79) if idle else 0
        blink = _pulse(t, .26, .28, .29, .31) if idle else 0
        coil = _pulse(t, 0, .2, .22, .4) if biting else 0
        leap = _pulse(t, .17, .365, .38, .51) if biting else 0
        impact = .53 if bear else .48 if cat else .5
        strike = _pulse(t, .32, impact, .57, .91) if biting else 0
        retreat = _pulse(t, .58, .72, .74, .93) if biting else 0
        gape = _pulse(t, .14, .34, impact-.075, impact+.035) if biting else 0
        fall = _blend(.07, .62, t) if dying else 0
        still = _blend(.46, .86, t) if dying else 0
        roll = 82*fall+7*still
        # Counter the roll around the root so the animal falls beside its feet.
        p = {"Root": (roll, 0, 0, 0, 5*sin(radians(roll)), 0)}
        shift = -1.82*coil+2.1*leap+(4.31 if cat else 3.05)*strike
        pitch = -.54*breath+1.08*step+4*coil-(21 if bear else 7)*leap+4*strike
        lift = .14*breath+.25*step-1.73*coil+.21*leap-1.47*strike-4.25*fall
        shake = 19*strike*sin(3*tau*t) if hyena else 0
        tail_lift = 5 if a.name == "SnowLeopard" else 0
        p.update({
            "Body": (0, pitch, 0, shift, 0, lift),
            "Head": (2*beat*(1-fall)+17*still+flick*8, 2*breath-12*gape+9*strike+6*fall,
                     scan+shake+18*still),
            "Jaw": (0, 1.7+1.32*breath+(48 if hyena else 39)*gape+9*fall, 0),
            "Tail": (0, tail_lift+6*step+9*beat*(1-fall)-19*coil+18*leap+11*fall,
                     18*beat*(1-fall)+5*still),
        })
        if cat:
            for i in (3, 6, 9):
                wave = sin(tau*t-.19*i)*(1-fall)
                p["Tail"+str(i)] = (0, 9*wave-6*strike, 13*wave+3*still)
        elif not bear:
            p["Brush"] = (0, 8*beat*(1-fall), (28 if fox else 17)*sway*(1-fall))
        for side, s in SIDES:
            twitch = flick if side == "L" else -.24*flick
            fold = 44 if a.name == "Fennec" else 19
            p["Ear_"+side] = (s*(-11*coil+fold*fall), -29*gape-20*twitch-48*fall, s*scan*.72)
            close = blink+fall
            p["Eye_"+side] = (0, 0, 0, -1.1*close, -s*1.28*close, 0)
        for name, joints in legs.items():
            front = name.startswith("Front")
            curl = 0
            if walking:
                dx, dz = gait(t+phases[name], stride, 2.22 if front else 1.84, .59)
                curl = 9*dz
            elif front:
                dx = 5.9*strike+2.95*leap+1.12*fall
                dz = 4.36*leap+1.64*retreat+1.2*fall
                if bear and name == "Front_L":
                    # Rear up, throw the left forepaw forward and rake down.
                    dx += 4.57*leap+4.41*strike
                    dz += 9.1*leap+5.6*strike
                    curl = -54*leap+21*strike
                elif bear:
                    dz += 5.5*leap
                elif cat:
                    dx += 1.4*strike
                    dz += 1.64*leap
                    curl = -28*leap
                elif fox:
                    dz += 2.25*leap
            else:
                dx, dz = 1.78*strike-1.7*fall, .62*fall
            _leg_pose(p, name, joints, pivot, dx, dz, curl)
        return p

    for clip, duration in (("Idle", 2.76 if fox else 4.2 if bear else 3.51),
                           ("Walk", walk), ("Attack", attack), ("Death", 1.57 if bear else 1.22)):
        a.clip(clip, duration, lambda t, clip=clip: pose(t, clip), stride if clip == "Walk" else 0)


def _predator(name, coat, profile, head, mass, stride, walk, attack):
    a = Animal(name)
    _, rump, rump_width, _ = profile[2]
    _, chest, chest_width, _ = profile[6]
    pivot = (0, 0, (rump+chest)*.5)
    a.bone("Body", "Root", pivot)
    x, z = head
    a.bone("Head", "Body", (x, 0, z))
    _pelage(a, coat, profile)
    _face(a, coat, x, z)
    _tail(a, coat, rump)
    _mane(a, coat, profile)
    legs = {}
    for side, s in SIDES:
        front = (chest_width-.94*mass)*s
        hind = (rump_width-.92*mass)*s
        legs["Front_"+side] = ((6.7, front, chest-.45), (3.92, front, chest*.55),
                               (7.52, front, 1.49*mass))
        legs["Back_"+side] = ((-7.15, hind, rump-.37), (-3.88, hind, rump*.56),
                              (-7.65, hind, 1.49*mass))
    for name, joints in legs.items():
        _limb(a, coat, name, joints, mass)
    _animate(a, pivot, legs, stride, walk, attack)
    return a


# Sections run from the tail to the base of the skull: x, spine height, half width and depth.
def direwolf():
    coat = Coat(0x788698, 0x444A60, 0xE9DDCA, 0x2D3144, 0xAE716B, 0xFFB143, 0xD9C6A3)
    return _predator("DireWolf", coat, [
        (-11.8, 13, 0, 0), (-10.1, 13.5, 3.14, 3.54), (-7, 13.9, 4.23, 4.6),
        (-3.75, 14, 3.69, 3.66), (-.2, 14.12, 4.01, 4.55), (3.1, 14.54, 4.59, 5.29),
        (6.67, 14.83, 4.71, 5.65), (9, 15.48, 4.25, 5.38), (11.4, 16.95, 3.29, 3.42),
        (13.69, 17.54, 0, 0),
    ], (13.16, 17.71), 1.03, 16, .82, 1.08)


def cavebear():
    coat = Coat(0x875037, 0x5F3A2C, 0xD39A65, 0x38252A, 0xA2654F, 0xFCBA53, 0x482D2E)
    return _predator("CaveBear", coat, [
        (-12.4, 12, 0, 0), (-10.63, 12.33, 4.31, 5.63), (-7.3, 12.87, 6.4, 6.75),
        (-4, 13.21, 6.76, 7.06), (-.7, 13.51, 6.81, 7.16), (3.35, 14.44, 7.04, 8.93),
        (6.67, 14.17, 6.67, 8.84), (9.68, 14.51, 5.39, 6.51), (12.66, 15.74, 4.61, 4.32),
        (14.52, 16.12, 0, 0),
    ], (14.37, 16.51), 1.64, 14, 1.36, 1.61)


def arcticfox():
    coat = Coat(0xE2EFF9, 0xBDD4EC, 0xFFFEF7, 0x586986, 0xAB8C9D, 0x6CCBDD, 0x9FB0CB)
    return _predator("ArcticFox", coat, [
        (-11.8, 10, 0, 0), (-10.3, 10.4, 3.45, 3.34), (-7, 10.43, 4.22, 4.46),
        (-4.1, 10.44, 3.69, 3.96), (-.4, 10.65, 3.93, 4.24), (3.7, 10.74, 4.38, 4.78),
        (6.67, 11.15, 4.18, 5.18), (8.9, 12.13, 3.97, 4.97), (10.68, 13.86, 3.64, 3.46),
        (12.43, 14.75, 0, 0),
    ], (12.18, 14.55), .89, 12.8, .68, .92)


def snowleopard():
    coat = Coat(0xCBD0DC, 0x97A2AE, 0xFFFFF5, 0x384354, 0xBC8C88, 0x8BCAC0, 0xEFF3FA)
    return _predator("SnowLeopard", coat, [
        (-11.8, 12, 0, 0), (-10.1, 12.5, 3.15, 3.44), (-7, 12.9, 4.6, 5.26),
        (-4.2, 12.7, 3.98, 4.61), (-.26, 12.73, 3.96, 4.45), (3.28, 12.76, 4.55, 4.88),
        (6.67, 12.98, 4.55, 5.15), (9.26, 13.66, 3.99, 4.46), (11.88, 14.31, 3.62, 3.68),
        (13.86, 14.84, 0, 0),
    ], (13.45, 14.96), 1.12, 15, .91, 1.06)


def fennec():
    coat = Coat(0xEFC481, 0xCF874B, 0xFFF1C9, 0x734437, 0xED9A89, 0x864D34, 0xFFE3B8)
    return _predator("Fennec", coat, [
        (-11.61, 10, 0, 0), (-10.14, 10.23, 2.6, 2.65), (-7, 10.67, 3.34, 3.78),
        (-3.63, 10.71, 3.06, 3.16), (-.18, 10.7, 3.07, 3.41), (3.2, 10.92, 3.56, 4.08),
        (6.67, 11.08, 3.4, 4.31), (8.8, 12.23, 3.2, 4.35), (10.3, 14.15, 2.94, 3.07),
        (12.21, 14.78, 0, 0),
    ], (11.91, 14.95), .79, 12.8, .61, .82)


def hyena():
    coat = Coat(0xCB904F, 0xAD663A, 0xF4CD86, 0x49312F, 0xA36850, 0xF8AC39, 0x563A33)
    return _predator("Hyena", coat, [
        (-11.66, 10.8, 0, 0), (-10.23, 11.3, 3.12, 3.15), (-7, 11.78, 4.09, 4.63),
        (-3.77, 12.48, 3.65, 3.95), (-.2, 13.09, 3.89, 4.7), (3.48, 13.84, 4.42, 5.6),
        (6.67, 14.74, 4.72, 6.34), (9.21, 14.87, 4.13, 5.27), (11.28, 14.65, 3.61, 4.3),
        (13.92, 14.75, 0, 0),
    ], (13.45, 14.74), 1.05, 14, .86, 1.12)


def jaguar():
    coat = Coat(0xF9A533, 0xCB7021, 0xFFF0BE, 0x2E2126, 0xB36349, 0x98CF6B, 0xFFD07D)
    return _predator("Jaguar", coat, [
        (-11.8, 11.56, 0, 0), (-10.21, 11.75, 3.3, 3.96), (-7, 12, 4.84, 5.12),
        (-3.78, 12.05, 4.1, 4.44), (-.17, 12.22, 4.54, 4.96), (3.59, 12.44, 4.9, 5.42),
        (6.67, 12.55, 5.09, 5.54), (9.21, 13.13, 4.24, 4.69), (11.48, 13.61, 3.68, 3.7),
        (13.9, 13.87, 0, 0),
    ], (13.41, 14.08), 1.2, 14, .84, 1.03)
