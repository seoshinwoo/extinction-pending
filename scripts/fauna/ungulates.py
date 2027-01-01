"""Hoofed animals for the glacier, dunes and forest. Coordinates are forward, left, up."""

from math import cos, sin, tau

from mammals import _blend, _blink, _leg_pose, _limb_bones, _pulse
from rig import Animal, gait


SIDES = (("L", 1), ("R", -1))
INK = 0x251D22
HORN = 0xFFE7B2


def _animal(name, body, neck, head, tail):
    a = Animal(name)
    a.bone("Body", "Root", (0, 0, body))
    for joint, parent, (x, z) in [
        ("Neck", "Body", neck), ("Head", "Neck", head), ("Tail", "Body", tail)
    ]:
        a.bone(joint, parent, (x, 0, z))
    return a


def _coat(a, rows, flank, belly, back):
    """Rings share the belly and dorsal seams, including across coat colour changes."""
    previous = None
    for i, (x, z, width, height) in enumerate(rows):
        ring = [(x, width*cos(tau*j/12), z+height*sin(tau*j/12)) for j in range(12)]
        if previous:
            fur = flank if isinstance(flank, int) else flank[i-1]
            for j in range(12):
                color = fur
                if back and j in (3, 4):
                    color = back
                if belly and 8 <= j <= 11:
                    color = belly
                a.tri("Body", color, previous[j-1], previous[j], ring[j])
                a.tri("Body", color, previous[j-1], ring[j], ring[j-1])
        previous = ring


def _lock(a, bone, color, start, end, thickness):
    """Layered, pointed guard hairs."""
    x, y, z = start
    u, v, w = end
    a.loft(bone, color, [
        (x, y, z, thickness*.72, thickness*.55),
        (x*.7+u*.3, y*.7+v*.3, z*.7+w*.3, thickness, thickness*.76),
        (u, v, w, 0, 0)
    ], 6, axis="z")


def _ears_eyes(a, eye, ear, size, length, fur, inside, tilt):
    for side, s in SIDES:
        x, y, z = eye
        iris = a.bone("Eye_"+side, "Head", (x, y*s, z))
        a.oval(iris, INK, (x, y*s, z), (size, .81*size, 1.02*size), 8, 4)
        a.oval(iris, 0xFFF2D4, (x+.38*size, (y+.57*size)*s, z+.38*size), (.24*size,)*3, 6, 3)
        x, y, z = ear
        pinna = a.bone("Ear_"+side, "Head", (x, y*s, z))
        for front in (False, True):
            color = inside if front else fur
            dx = .16*length if front else 0
            r = length*(.14 if front else .23)
            a.loft(pinna, color, [
                (x+dx, y*s, z, r*.64, r*.55),
                (x+dx-.19*length, (y+.44*tilt)*s, z+.45*length, r*.83, r*1.4),
                (x+dx-.27*length, (y+.75*tilt)*s, z+.75*length, r*.58, r),
                (x-.32*length, (y+tilt)*s, z+length, 0, 0),
            ], 6, axis="z")


def _tail(a, color, tuft, length, width):
    x, _, z = a.bones["Tail"][1]
    a.tube("Tail", color, [
        (x, 0, z), (x-2*width, 0, z-length*.13), (x-2.9*width, 0, z-length*.68)
    ], [1.25*width, width, .63*width])
    _lock(a, "Tail", tuft, (x-2.9*width, 0, z-length*.61),
          (x-3.7*width, 0, z-length), 1.37*width)


def _leg(a, name, joints, coat, shin, foot, width, toes):
    hip, knee, ankle = joints
    _limb_bones(a, name, *joints)
    x, y, z = hip
    kx, _, kz = knee
    ax, _, az = ankle
    w = width
    a.loft(name, coat, [
        (x, y, z+2*w, w, .86*w),
        (x, y, z+.3*w, 2.05*w, 1.39*w),
        ((x+kx)*.5, y, (z+kz)*.5, 1.72*w, 1.21*w),
        (kx, y, kz, w, .92*w),
        (kx, y, kz-.77*w, .65*w, .66*w)
    ], 8, axis="z")
    a.loft(name+"Lower", shin, [
        (kx, y, kz+.61*w, .8*w, .78*w),
        (kx, y, kz, w, .94*w),
        ((ax+kx)*.5-.37*w, y, (az+kz)*.5, .71*w, .69*w),
        (ax, y, az, .76*w, .78*w),
        (ax, y, az*.65, .68*w, .65*w)
    ], 8, axis="z")
    hoof = name+"Paw"
    a.loft(hoof, foot, [
        (ax+.22*w, y, 0, w, .92*w),
        (ax+.31*w, y, az*.42, 1.16*w, w),
        (ax, y, az*1.25, .72*w, .68*w),
    ], 8, axis="z")
    for i in range(toes):
        offset = (i-(toes-1)*.5)*1.76/toes
        tx = ax+(1.02-.29*abs(offset))*w
        ty = y+offset*w
        color = 0xB59F8C if toes == 3 else INK
        a.loft(hoof, color, [
            (tx+.18*w, ty, .01, .54*w, .89*w/toes),
            (tx+.14*w, ty, .49*az, .65*w, .98*w/toes),
            (tx-.28*w, ty, .9*az, .35*w, .84*w/toes)
        ], 7, axis="z")


def _legs(a, fore, rear, width, coat, shin, foot=0x4C3934, toes=2):
    legs = {}
    for pair, (x, y, z, bend) in (("Front", fore), ("Back", rear)):
        for side, s in SIDES:
            name = pair + "_" + side
            direction = 1 if pair == "Front" else -1
            joints = ((x, y*s, z), (x-direction*bend, y*s, z*.57),
                      (x+direction*width*.32, y*s, width*.95))
            _leg(a, name, joints, coat, shin, foot, width, toes)
            legs[name] = joints
    return legs


def _animate(a, legs, stride, period, duration, neck, head, sweep=0, jaw=0, pace=False,
             fall_turn=None):
    """A four-beat walk and a braced strike. Head angles are relative to the neck."""
    pivot = a.bones["Body"][1]
    height = pivot[2]

    def pose(t, clip):
        walk, idle = clip == "Walk", clip == "Idle"
        beat, step = sin(tau*t), sin(2*tau*t)
        breath = step if idle else 0
        bounce = step if walk else 0
        brace = strike = advance = recover = gape = 0
        if clip == "Attack":
            brace = _pulse(t, 0, .21, .24, .42)
            strike = _pulse(t, .21, .49, .54, .88)
            advance = _pulse(t, .21, .38, .38, .54)
            recover = _pulse(t, .57, .74, .74, .91)
            gape = _pulse(t, .18, .39, .41, .52)
        drop = _blend(.08, .67, t) if clip == "Death" else 0
        rest = _blend(.29, .84, t) if clip == "Death" else 0
        # Long-necked animals fold to their knees. On a lateral fall the neck
        # turns to rest the skull or horn alongside the grounded shoulder.
        roll = rest if fall_turn is not None else 0
        bow = rest-roll
        turn = fall_turn*roll if fall_turn is not None else 24*bow
        look = 12*beat if idle else 0
        pitch = -.5*breath + .85*bounce - 3*brace + 4*strike + 3*bow
        shift = height*(-.095*brace+.19*strike+.025*advance-.07*drop)
        lift = height*(.007*breath+.016*bounce-.067*brace-.054*strike-.46*drop)
        p = {
            "Body": (83*roll, pitch, 0, shift, 0, lift),
            "Neck": (0, 1.7*breath-2*bounce-6*brace+neck*strike+36*bow,
                     .44*look+sweep*(strike-brace)*.5+turn),
            "Head": (2*beat*(1-rest)+16*bow, 2*breath+1.5*bounce-9*brace+head*strike+8*rest,
                     .56*look+sweep*(strike-brace)*.5+13*bow-5*roll),
            "Tail": (16*beat*(1-drop)+23*rest, 3*bounce+19*strike, 9*beat*(1-drop))
        }
        if "Jaw" in a.bones:
            p["Jaw"] = (0, 1+breath+jaw*gape+8*rest, 0)
        if "Trunk" in a.bones:
            p["Trunk"] = (0, -10*breath-13*bounce-43*strike+17*rest, look)
        for name, joints in legs.items():
            front = name.startswith("Front")
            if walk:
                phase = 0 if name.endswith("L") else .5
                if front:
                    phase += .84 if pace else .71
                dx, dz = gait(t+phase, stride, height*.128, .61)
            else:
                dx = height*(.24*strike+.29*drop) if front else -.22*height*drop
                dz = height*.18*(advance+recover) if front else 0
            _leg_pose(p, name, joints, pivot, dx, dz, 16*drop)
        for side, s in SIDES:
            flick = _pulse(t, .58, .65, .66, .73) if idle and s == 1 else 0
            p["Ear_"+side] = (s*(-16*brace-18*rest), -28*flick-24*strike, s*look*.8)
        _blink(p, t, clip)
        return p

    for clip, seconds in (("Idle", 3*period), ("Walk", period), ("Attack", duration), ("Death", 1.47)):
        a.clip(clip, seconds, lambda t, clip=clip: pose(t, clip), stride if clip == "Walk" else 0)
    return a


def woollyrhino():
    """Two sweeping keratin horns, a dark saddle band and a hanging russet coat."""
    russet, red, umber, copper = 0xA85432, 0x883D2A, 0x512D2B, 0xCE7845
    a = _animal("WoollyRhino", 19, (10, 20), (17, 17), (-18.7, 20))
    _coat(a, [
        (-21, 18, 0, 0), (-19.2, 18.8, 6.9, 8.1), (-14, 19, 9.4, 10.4),
        (-8, 18.4, 10.3, 10.5), (-4, 18.7, 10.7, 11.2), (2, 19.6, 11, 12),
        (9, 20.6, 10.4, 13), (14.3, 20.3, 8.8, 10.3), (18, 19, 0, 0)
    ], [red, russet, russet, red, umber, red, russet, russet], red, copper)
    a.loft("Neck", red, [
        (8, 0, 20, 8.1, 10.4), (13, 0, 19, 9.5, 10.3),
        (17, 0, 17.7, 8.4, 8.2), (21, 0, 16, 5.7, 6.4)
    ], 12)
    a.loft("Head", russet, [
        (15, 0, 17.8, 5.4, 4.9), (18, 0, 16.9, 7.3, 7.1), (22, 0, 15.4, 6.7, 6.9),
        (25, 0, 13.7, 5.2, 5.6), (29.3, 0, 13.5, 4.9, 4.6), (31, 0, 12.3, 4.4, 3)
    ], 12)
    a.oval("Head", umber, (29.6, 0, 11.9), (3.7, 5.1, 3.3))
    a.oval("Head", 0x734036, (27.1, 0, 9.4), (5.6, 4.7, 2.2))
    for _, s in SIDES:
        a.oval("Head", INK, (31.7, s*3.55, 12.7), (1, .75, .73), 7, 4)
        a.oval("Head", copper, (22.7, s*5.91, 17.8), (2.25, 1, .84), 8, 4, rot=(0, 18, -s*18))
        for i, (x, y, z) in enumerate([(-16, 7, 14), (-12, 8, 14), (-7, 9, 14), (-3, 9, 13),
                                        (2, 9.5, 14), (7, 9, 15), (11, 8.2, 16)]):
            _lock(a, "Body", umber if i in (3, 4) else red, (x, s*y, z),
                  (x-2, s*(y-.5), 5.7+i%2), 2.65)
        _lock(a, "Head", red, (18.8, 5.7*s, 16.7), (15, 6.2*s, 7.5), 2.85)
    a.loft("Head", HORN, [
        (28.3, 0, 15, 3.5, 2.63), (29.2, 0, 18.3, 3.4, 2.36), (30.5, 0, 21, 2.91, 1.91),
        (32, 0, 24, 2.15, 1.4), (32.9, 0, 28, 1.18, .81), (32.5, 0, 33.5, 0, 0)
    ], 9, axis="z")
    a.tube("Head", 0xD9B37E, [(23, 0, 19), (23.9, 0, 22.4), (24.2, 0, 26.7)], [2.58, 1.88, 0], 8)
    _ears_eyes(a, (23, 6.47, 16.85), (17.5, 4.85, 20.6), .78, 5.6, red, umber, 2.1)
    _tail(a, red, umber, 9.5, 1.1)
    legs = _legs(a, (10, 6.63, 18.8, 3.9), (-12.8, 6.19, 18.5, 4.34),
                 3.01, red, umber, 0x715048, 3)
    return _animate(a, legs, 17, 1.21, 1.43, -5, -19, sweep=9, fall_turn=-14)


def megaloceros():
    """The broad antler palms carry tines on both rims and separate brow branches."""
    chestnut, gold, cream, mahogany = 0xAA5733, 0xD68B48, 0xFFE3AF, 0x64352B
    a = _animal("Megaloceros", 21, (8, 22), (15, 31), (-14, 24))
    _coat(a, [
        (-16, 22, 0, 0), (-14.4, 21.8, 4.4, 4.9), (-10, 21.6, 6.3, 6.4),
        (-5, 21.5, 5.5, 5.8), (1, 21.8, 5.92, 6.8), (7, 22.4, 6.42, 7.6),
        (11, 22.8, 5, 6), (13.4, 22.6, 0, 0)
    ], [cream, gold, gold, chestnut, chestnut, mahogany, mahogany], cream, mahogany)
    a.loft("Neck", mahogany, [
        (8, 0, 18.5, 3.5, 3.2), (9, 0, 22.3, 6.4, 5.9), (11, 0, 26.7, 5.1, 4.8),
        (13.6, 0, 30, 4.1, 3.63), (15, 0, 32.8, 2.9, 2.6)
    ], 10, axis="z")
    for i in range(3):
        _lock(a, "Neck", 0x48272A, (15.5-i, 0, 29-2.6*i), (16-i, 0, 23-3.6*i), 1.81+i*.38)
    a.loft("Head", chestnut, [
        (12, 0, 32, 1.5, 2.2), (15.2, 0, 32.2, 3.65, 4.17), (18, 0, 31.5, 3.42, 3.82),
        (20.7, 0, 30.58, 2.35, 2.73), (23.4, 0, 29.64, 1.96, 1.87)
    ], 10)
    a.oval("Head", cream, (21.14, 0, 28.77), (3.95, 2.26, 1.33), rot=(0, 17, 0))
    a.oval("Head", INK, (24, 0, 29.78), (1.48, 2.12, 1.29), 8, 4)
    for _, s in SIDES:
        a.oval("Head", gold, (18.2, 2.9*s, 32.93), (1.5, .74, .6), 7, 4, rot=(0, 9, -s*18))
        a.tube("Head", 0xB37849, [
            (15.4, 1.97*s, 34), (15.6, 3.98*s, 37.2), (14.6, 8.2*s, 38.6),
            (12.7, 13*s, 39.8), (10.49, 17.5*s, 42.26)
        ], [1.31, 1.39, 1.17, .9, .74], 8)
        a.loft("Head", 0xD4A263, [
            (14.9, 7*s, 38.7, 1.31, 1.06), (12.8, 11*s, 40.6, 2.8, 2.37),
            (11.46, 16*s, 43.2, 4.01, 3.5), (11.83, 19.4*s, 44.74, 3.26, 2.41),
            (13.17, 22*s, 46.3, 1.43, 1)
        ], 8, axis="y")
        for x, y, z, dx, dy, dz, r in [
            (15.5, 4, 37, 6.65, 2, 2.8, .97), (14.9, 7.2, 38.5, 2.34, 1.1, 5.3, 1.01),
            (12.8, 11.8, 41.2, -4.9, .4, 6.4, 1.54), (11.45, 15.3, 44.5, -3.8, .56, 7.55, 1.86),
            (11.64, 18.55, 45.13, -1.23, 3.56, 7.46, 1.58), (13, 21, 45.7, 2.38, 5.58, 4.79, 1.47),
            (14.2, 17.84, 43.42, 4.69, 5, 1.8, 1.36), (14.5, 14.1, 41.8, 4.8, 2.03, 2.56, 1.1)
        ]:
            a.tube("Head", 0xF4D299, [(x, y*s, z), (x+dx*.57, (y+dy*.61)*s, z+dz*.39),
                                      (x+dx, (y+dy)*s, z+dz)], [r, .58*r, 0], 7)
    _ears_eyes(a, (18.55, 3.24, 31.92), (14, 2.4, 32.4), .61, 3.93, chestnut, cream, 4.18)
    _tail(a, cream, cream, 5.4, 1.4)
    legs = _legs(a, (7.6, 4.13, 21, 3.98), (-9.3, 3.88, 21, 4.28), 1.54, chestnut, mahogany)
    return _animate(a, legs, 20, 1.04, 1.6, 24, 33, sweep=26)



def muskox():
    """Pale horn bosses and curved hooks above a floor-length skirt of guard hair."""
    charcoal, brown, wool, sand = 0x372934, 0x563A38, 0x95604A, 0xD89762
    a = _animal("MuskOx", 14, (8, 15), (12, 14), (-12, 16))
    _coat(a, [
        (-15, 14, 0, 0), (-13, 14, 6.47, 7.41), (-8, 14.5, 7.82, 8.53),
        (0, 14, 8.69, 9.3), (7.3, 15.1, 8.21, 9.56), (12.4, 14.6, 6, 7.1),
        (14.8, 14.4, 0, 0)
    ], brown, charcoal, wool)
    a.oval("Neck", charcoal, (10, 0, 14), (6.67, 8.63, 8.52))
    a.oval("Head", brown, (14.98, 0, 13.41), (6.51, 6.68, 7.82))
    a.loft("Head", wool, [
        (15, 0, 13, 5.21, 4.3), (18.94, 0, 12.31, 5.03, 5.1),
        (20.39, 0, 10.17, 4.17, 3.28), (22.5, 0, 9.41, 3.5, 2.2)
    ], 10)
    a.oval("Head", sand, (21.94, 0, 9.38), (2.94, 4.26, 2.93))
    a.oval("Head", INK, (23.06, 0, 9.96), (2.21, 3.43, 1.93))
    for _, s in SIDES:
        for i, (x, y) in enumerate([(-12, 5), (-9, 6.32), (-6, 6.81), (-3, 7.07),
                                     (0, 7.21), (3, 7.38), (6, 7.29), (9, 6.82), (12, 5.83)]):
            _lock(a, "Body", charcoal if i%3 else 0x463038, (x, y*s, 18.8),
                  (x-2.3, (y+1.32)*s, 2.07+1.77*(i%2)), 3.5)
            _lock(a, "Body", 0x71473B if i%2 else brown, (x, (y-1.3)*s, 21.33),
                  (x-2.04, (y+3.21)*s, 8.1+i%3), 2.98)
        _lock(a, "Head", charcoal, (15.87, 4.28*s, 13.2), (14.86, 6.24*s, 2.61), 3.72)
        a.oval("Head", 0xD9AC71, (16.79, s*2.27, 19.41), (3.74, 3.16, 2.84))
        a.tube("Head", HORN, [
            (17.5, 1.3*s, 20.51), (17.17, 4.22*s, 20), (17.33, 6.71*s, 18.31),
            (17.64, 8.14*s, 15.1), (18.95, 9.98*s, 12.5), (20.76, 11.67*s, 12.76),
            (21.84, 12.29*s, 14.37), (22.56, 12.48*s, 17.83)
        ], [2.24, 2.43, 2, 1.7, 1.29, 1.04, .78, 0], 9)
    _ears_eyes(a, (19.85, 4.52, 14.73), (12.52, 4.69, 16.5), .71, 3.21, brown, wool, 4.31)
    _tail(a, brown, charcoal, 7, 1.3)
    legs = _legs(a, (7.48, 5.03, 13.1, 3.21), (-8.13, 4.81, 13.4, 3.07), 2.15, brown, sand)
    return _animate(a, legs, 13, 1.08, 1.29, 4, 2, sweep=-15, fall_turn=13)


def steppebison():
    """Tall ochre shoulder hump, heavy forequarters, curly forelock and black horn tips."""
    chocolate, coffee, amber, caramel = 0x482935, 0x6A3A32, 0xC87339, 0x9F4B2B
    a = _animal("SteppeBison", 17, (9, 21), (14.1, 16.8), (-16.2, 19.1))
    _coat(a, [
        (-18, 16, 0, 0), (-16, 17.1, 5.01, 6.59), (-11, 17.6, 7.29, 7.95),
        (-5, 17.2, 7.41, 7.47), (-1, 18.9, 8.36, 9.82), (5, 20.65, 9.82, 13.44),
        (9.54, 20.57, 9.32, 14.37), (13.6, 19.51, 7.82, 12), (17.47, 17.4, 0, 0)
    ], [caramel, amber, amber, caramel, coffee, coffee, coffee, chocolate], coffee, 0xD28B4D)
    a.oval("Neck", coffee, (12, 0, 19.5), (9.55, 9.62, 10.8))
    a.oval("Head", chocolate, (17.77, 0, 16.64), (7.52, 7.68, 8.65))
    a.loft("Head", coffee, [
        (18, 0, 15.51, 6.21, 6.07), (21.63, 0, 14.9, 5.65, 5.53),
        (25.79, 0, 12.01, 4.1, 3.5), (27.6, 0, 11.53, 3.75, 2.14)
    ], 12)
    a.oval("Head", 0xAC6B4A, (26.94, 0, 11.21), (3.55, 4.32, 3.41))
    a.oval("Head", INK, (28.49, 0, 12), (2.44, 4.15, 2.18))
    _lock(a, "Head", chocolate, (20.22, 0, 12.89), (19.21, 0, 2.58), 4.18)
    for _, s in SIDES:
        for i in range(4):
            x = 1+i*3.41
            _lock(a, "Body", chocolate, (x, 7.11*s, 21), (x-1, s*9.42, 4.64+i%2), 3.22)
            _lock(a, "Body", caramel if i%2 else 0x793F30, (x+1, 4.46*s, 29.32),
                  (x-3.1, s*11.37, 16.23+i%2), 3.59)
        _lock(a, "Head", chocolate, (16.44, 5.56*s, 18.19), (15, 7.99*s, 6.62), 3.46)
        a.tube("Head", 0xDEAF75, [(17, 5*s, 20), (17.34, 8.2*s, 20.71),
                                  (18.63, 11.7*s, 22.11), (20.76, 13.17*s, 24.95)],
               [2.41, 2.21, 1.82, 1.17], 9)
        a.tube("Head", INK, [(20.5, 13*s, 24.37), (21.56, 13.53*s, 26.64),
                             (21.77, 12.84*s, 30.66)], [1.33, .85, 0], 9)
        a.oval("Head", amber, (22.51, 5.12*s, 17.37), (1.59, .88, .67), 8, 4, rot=(0, 16, -s*20))
    for i in range(-2, 3):
        a.oval("Head", 0x82442C if i%2 else coffee, (20.45, i*2.19, 22.44-.62*abs(i)),
               (3.51, 2.33, 4.28), 8, 5)
        _lock(a, "Head", coffee, (22.65, i*2.03, 21.27), (24.36, i*2.21, 17.47+.62*abs(i)), 1.72)
    _ears_eyes(a, (23.11, 5.24, 16.11), (13.63, 6.98, 16.43), .82, 2.1, coffee, amber, 5.36)
    _tail(a, caramel, chocolate, 15, .94)
    legs = _legs(a, (8.16, 6.11, 17.01, 3.98), (-11.52, 4.97, 16.45, 4), 2.09, coffee, chocolate)
    return _animate(a, legs, 16, 1.07, 1.45, 1, -8, sweep=22, fall_turn=13)



def camel():
    """Bactrian camel with two distinct high humps, a bent neck and a snapping jaw."""
    honey, straw, ochre, dark = 0xD98D3A, 0xFFDC94, 0xAE5727, 0x744134
    a = _animal("Camel", 21, (9.2, 21), (19.76, 36.03), (-15, 23))
    _coat(a, [
        (-17.6, 21, 0, 0), (-15.25, 21.3, 4.72, 6.45), (-10.6, 22.16, 6.35, 7.21),
        (-5, 21.68, 6.85, 7.76), (1.3, 21.1, 7.48, 8.12), (6.68, 21.73, 7.12, 8.55),
        (10.69, 21.89, 5.54, 6.84), (14.12, 21.53, 0, 0)
    ], honey, straw, ochre)
    for x, z in ((-8.48, 37.52), (4.87, 36.26)):
        a.loft("Body", honey, [
            (x, 0, 24, 7.92, 5.93), (x, 0, 28, 6.64, 5.19), (x-.45, 0, z-4.75, 5.21, 4.24),
            (x-.73, 0, z-1.02, 3.09, 2.9), (x-1.1, 0, z, 1.46, 1.72)
        ], 11, axis="z")
        a.oval("Body", ochre, (x-.84, 0, z-1.92), (3.89, 3.44, 2.61), 9, 5)
        for i in range(-1, 2):
            _lock(a, "Body", ochre, (x+2.18*i, 0, z-1.54), (x+2.51*i-1.46, 0, z+1.31-.59*abs(i)), 1.53)
    a.loft("Neck", honey, [
        (10, 0, 17.21, 3.21, 3.46), (11.14, 0, 20.95, 6.47, 5.24),
        (13.52, 0, 24.32, 5.26, 4.63), (15.9, 0, 28.23, 3.74, 3.36),
        (16.98, 0, 32.21, 3.29, 3.14), (18.42, 0, 35.07, 3.69, 3.43),
        (20.11, 0, 37.94, 2.89, 2.23)
    ], 10, axis="z")
    for i in range(4):
        _lock(a, "Neck", ochre, (16.61-i*.8, 0, 36-i*2.44),
              (12.11-i*.91, 0, 30.53-i*2.12), 1.91)
        _lock(a, "Neck", 0xEAAC58, (19.86-i*.72, 0, 33-i*3.56),
              (20.72-i*.86, 0, 26.52-i*3.63), 1.84)
    a.loft("Head", honey, [
        (17.63, 0, 36, 2.46, 2.93), (20.63, 0, 37.18, 3.71, 4),
        (23.61, 0, 37.1, 3.61, 3.76), (26.47, 0, 36.82, 2.42, 2.46),
        (29.72, 0, 36.92, 2.27, 1.85)
    ], 10)
    jaw = a.bone("Jaw", "Head", (22, 0, 34.64))
    a.oval(jaw, dark, (26.43, 0, 34.48), (4.35, 2.58, .79))
    a.oval(jaw, straw, (26.16, 0, 33.77), (4.69, 2.51, 1.12))
    for _, s in SIDES:
        a.oval("Head", straw, (29.23, 1.04*s, 36.47), (2.42, 1.82, 1.98), 8, 5)
        a.oval("Head", dark, (30.53, 1.97*s, 37.22), (.77, .54, .48), 7, 4)
        a.oval("Head", dark, (24.13, 3.18*s, 38.73), (1.27, .68, .55), 8, 4, rot=(0, 12, -21*s))
    _ears_eyes(a, (24.29, 3.39, 37.86), (19.25, 2.35, 38.27), .68, 4.16, honey, dark, 1.68)
    _tail(a, honey, dark, 15.14, 1.2)
    legs = _legs(a, (8.84, 4.67, 21.28, 3.98), (-11, 4.15, 20.35, 4.12),
                 1.69, honey, 0xC77D35, dark)
    return _animate(a, legs, 19.64, 1.3, 1.52, 39, -23, jaw=30, pace=True)


def oryx():
    """Ivory and black face mask, dark stockings, long, ridged rapier horns."""
    fawn, buff, cream, black = 0xD69356, 0xE3AC70, 0xFFF4D9, 0x2E2631
    a = _animal("Oryx", 16, (6, 17), (11.84, 24.62), (-11.1, 18.4))
    _coat(a, [
        (-13.31, 16, 0, 0), (-11.72, 16.83, 3.76, 4.14), (-8, 16.67, 4.87, 5.48),
        (-4.5, 16.72, 4.52, 5.16), (2.62, 16.38, 4.76, 5.81), (6.83, 16.79, 4.72, 6.17),
        (9.32, 17.29, 3.97, 4.9), (11, 18, 0, 0)
    ], [cream, buff, buff, fawn, fawn, fawn, buff], cream, black)
    a.loft("Neck", fawn, [
        (6.51, 0, 14.13, 3.14, 2.88), (7.56, 0, 18.69, 4.63, 4.17),
        (9.47, 0, 22.31, 3.52, 3.23), (11.6, 0, 25.42, 2.67, 2.27)
    ], 10, axis="z")
    a.tube("Neck", black, [(5.32, 0, 21.01), (7.04, 0, 23.72), (10.84, 0, 26.75)],
           [1.63, 1.12, .85])
    a.loft("Head", cream, [
        (9.89, 0, 25, 1.45, 1.78), (12.16, 0, 25.47, 2.94, 3.23),
        (14.5, 0, 24.63, 2.86, 3.15), (16.2, 0, 23.32, 2.02, 2.32),
        (18.47, 0, 22.01, 1.59, 1.43)
    ], 10)
    a.oval("Head", black, (18.67, 0, 22.03), (1.34, 1.82, 1.32), 8, 5)
    a.tube("Head", black, [(13.8, 0, 27), (15.91, 0, 25.46), (18.42, 0, 22.44)], [1.34, .91, .61])
    for _, s in SIDES:
        a.tube("Body", black, [(-10, s*4.21, 14.91), (-5, s*4.03, 14.12),
                               (2, s*4.16, 13.52), (7, s*3.82, 13)], [.71, .87, 1.03, .65])
        a.tube("Head", black, [(12.8, 2*s, 27.06), (14.47, 2.49*s, 24.93),
                               (16.56, 1.67*s, 22.84), (18.54, 1.22*s, 21.64)], [.79, .82, .46, .45])
        a.tube("Head", black, [(12.71, 1.59*s, 27.12), (11.24, 2.11*s, 31.13),
                               (9.07, 2.82*s, 36.52), (6.78, 3.29*s, 42.41),
                               (5.12, 3.81*s, 48.21)], [1.14, .88, .56, .35, 0], 9)
        for i in range(6):
            r = 1.08-i*.062
            a.oval("Head", 0x5F4440, (12.42-i*.39, (1.71+i*.129)*s, 28.18+i),
                   (r, r, .31), 8, 4, rot=(0, -22, 0))
    _ears_eyes(a, (14.54, 2.91, 25.16), (10.61, 1.84, 25.13), .56, 3.74, black, cream, 3.81)
    _tail(a, black, black, 13.2, .81)
    legs = _legs(a, (6.55, 3.22, 16.57, 2.99), (-8.17, 3.21, 16.33, 3.28), 1.28, black, cream, black)
    return _animate(a, legs, 15.36, .88, 1.19, 29, 67, sweep=6)



def tapir():
    """Malayan tapir with a pale saddle, white ear rims and a flexing proboscis."""
    black, slate, white = 0x252739, 0x40405A, 0xE3DDDB
    a = _animal("Tapir", 11.2, (6.2, 12.3), (10.54, 13.08), (-12.37, 13.5))
    _coat(a, [
        (-13.87, 11, 0, 0), (-12.51, 11.32, 4.51, 5.56), (-10.33, 11.75, 5.84, 6.71),
        (-7, 11.98, 6.37, 7.19), (-2.41, 11.54, 6.56, 7.32), (3, 11.58, 6.23, 6.45),
        (7.13, 11.47, 5.61, 6.01), (10.51, 11.64, 4.68, 4.94), (12.35, 12.43, 0, 0)
    ], [slate, slate, white, white, white, black, black, black], None, None)
    a.oval("Neck", black, (8.96, 0, 12.51), (6.08, 5.33, 5.73))
    a.loft("Head", slate, [
        (8.63, 0, 13.63, 3.11, 3.44), (11.85, 0, 13.83, 4.39, 4.82),
        (14.63, 0, 13.11, 3.9, 3.94), (16.66, 0, 12.23, 2.93, 2.87),
        (18.01, 0, 11.49, 2.32, 1.84)
    ], 11)
    a.oval("Head", black, (15.36, 0, 10.25), (3.54, 2.78, 1.93))
    trunk = a.bone("Trunk", "Head", (16.52, 0, 12.86))
    a.tube(trunk, slate, [
        (15.47, 0, 13.36), (17.37, 0, 12.93), (19.21, 0, 11.71),
        (20.46, 0, 9.48), (20.79, 0, 7.19), (21.18, 0, 6.28)
    ], [2.59, 2.47, 2.1, 1.84, 1.55, 1.44], 10)
    a.oval(trunk, 0x956772, (21.27, 0, 6.41), (1.57, 1.64, .93), 9, 5, rot=(0, -34, 0))
    for side, s in SIDES:
        a.oval(trunk, INK, (21.87, .69*s, 5.81), (.58, .46, .31), 7, 4, rot=(0, -34, 0))
        a.oval("Head", 0x7A6671, (14.42, 3.51*s, 13.96), (1.13, .61, .91), 8, 4)
    _ears_eyes(a, (14.68, 3.79, 13.96), (10.71, 2.89, 16), .71, 4.13, black, 0xA26870, 1.53)
    for side, s in SIDES:
        ear = "Ear_"+side
        a.oval(ear, white, (9.66, 4.08*s, 19.36), (.81, 1.36, 1.37), 8, 5, rot=(-19*s, -14, 0))
        a.oval(ear, black, (10.06, 3.81*s, 18.71), (.76, 1.29, 1.45), 8, 5, rot=(-19*s, -14, 0))
    _tail(a, slate, black, 4.05, .77)
    legs = _legs(a, (6.48, 3.72, 11.46, 2.68), (-8.41, 3.83, 11.06, 2.53),
                 1.85, black, black, 0x373041, 3)
    return _animate(a, legs, 11.73, .94, 1.04, 3, -8, sweep=-24, fall_turn=-14)


def boar():
    """A bristled forest hog with paired upturned tusks, broad cheeks and a curled tail."""
    dark, rust, brown, copper = 0x3F2933, 0xA74925, 0x71332B, 0xD96931
    a = _animal("Boar", 11.64, (7, 12.2), (11.27, 11.89), (-12.48, 13.93))
    _coat(a, [
        (-14, 11, 0, 0), (-12.2, 11.47, 4.42, 5.5), (-9, 11.33, 5.72, 6.17),
        (-3.06, 11.44, 6.09, 6.34), (3.86, 12.09, 6.82, 7.4), (8.12, 12.11, 6.44, 7.45),
        (11.85, 11.33, 5.04, 5.49), (14, 10.5, 0, 0)
    ], rust, brown, dark)
    for i in range(10):
        x = -8.1+i*1.94
        z = 16.51+i*.23
        _lock(a, "Body", dark if i%3 else 0x573030, (x, 0, z-1.63),
              (x-3.16, 0, z+1.68+i*.35), 1.99)
    a.oval("Neck", brown, (9.71, 0, 11.23), (5.87, 6.18, 6.74))
    a.loft("Head", brown, [
        (9.33, 0, 11.93, 4.27, 5.75), (12.41, 0, 11.23, 5.67, 6),
        (15.29, 0, 10.73, 5.01, 4.66), (17.81, 0, 9.12, 3.43, 3.34),
        (20.47, 0, 8, 2.45, 2.26), (22.19, 0, 8.29, 2.43, 1.97)
    ], 10)
    jaw = a.bone("Jaw", "Head", (14.64, 0, 8.34))
    a.oval(jaw, dark, (17.68, 0, 6.95), (4.43, 3.05, 1.83), rot=(0, 9, 0))
    a.oval("Head", 0xC16A5C, (22.4, 0, 8.23), (1.49, 2.9, 2.15), 10, 6, rot=(0, -17, 0))
    for _, s in SIDES:
        a.oval("Head", dark, (23.57, s*1.21, 8.62), (.47, .54, .75), 7, 4)
        _lock(a, "Head", copper, (13.81, 4.16*s, 12.02), (9.79, 6.41*s, 5.3), 2.31)
        _lock(a, "Head", rust, (14.48, 4.71*s, 10.12), (12.64, 6.65*s, 4.4), 2.02)
        a.oval("Head", copper, (15.41, 4.36*s, 12.55), (1.69, .83, .71), 8, 4, rot=(0, 26, -s*24))
        a.tube(jaw, HORN, [
            (17.93, 2.42*s, 6.43), (19.37, 3.95*s, 6.69), (20.01, 5.18*s, 7.91),
            (20.22, 6.19*s, 9.58), (19.79, 6.69*s, 11.53), (18.35, 6.76*s, 13.29)
        ], [1.38, 1.28, 1.04, .84, .51, 0], 8)
        a.tube("Head", 0xEFC188, [(17.36, 2.96*s, 8.61), (17.55, 4.03*s, 8.31),
                                   (17.86, 5.31*s, 9.42)], [.79, .72, 0], 7)
    _ears_eyes(a, (15.79, 4.56, 11.73), (11.18, 3.61, 14.39), .63, 5.39, dark, copper, 2.73)
    a.tube("Tail", dark, [
        (-12.24, 0, 13.41), (-15.11, 0, 14), (-16.61, 0, 15.64),
        (-15.94, 0, 17.24), (-14.56, 0, 17.2), (-14.59, 0, 15.71)
    ], [.91, .76, .63, .57, .51, .28])
    legs = _legs(a, (6.66, 4.34, 11.37, 2.83), (-8.41, 3.94, 11.14, 2.79),
                 1.67, brown, dark, INK)
    return _animate(a, legs, 11.92, .81, .95, -8, -24, sweep=17, jaw=13, fall_turn=9)

