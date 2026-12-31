"""Saber-toothed cat and ground sloth, in world-space rest coordinates."""
from math import cos, radians, sin, tau

from rig import Animal, gait, limb_ik


def _blend(start, end, value):
    t = min(1.0, max(0.0, (value - start) / (end - start)))
    return t * t * (3.0 - 2.0 * t)


def _pulse(t, start, peak, release, end):
    return _blend(start, peak, t) * (1.0 - _blend(release, end, t))


def _neck_skin(p):
    weight = _blend(8.5, 12.8, p[0])
    return {"Body": 1 - weight, "Head": weight}


def _limb_bones(a, name, shoulder, elbow, wrist):
    a.bone(name, "Body", shoulder)
    a.bone(name + "Lower", name, elbow)
    a.bone(name + "Paw", name + "Lower", wrist)


def _leg_pose(pose, name, joints, pivot, dx=0, dz=0, curl=0):
    # Move the attachment point with the chest, keeping planted feet fixed.
    _, pitch, _, shift_x, _, shift_z = pose["Body"]
    shoulder, elbow, wrist = joints
    x, z = shoulder[0] - pivot[0], shoulder[2] - pivot[2]
    c, s = cos(radians(pitch)), sin(radians(pitch))
    dx -= shift_x + x * (c - 1) + z * s
    dz -= shift_z - x * s + z * (c - 1)
    upper, lower = limb_ik(shoulder, elbow, wrist, dx, dz)
    pose[name] = (0, upper - pitch, 0)
    pose[name + "Lower"] = (0, lower, 0)
    pose[name + "Paw"] = (0, curl - upper - lower, 0)


def _cat_head(a):
    fur, tan, milk = 0xE59A3A, 0xFAC668, 0xFFE1A6
    dark, rust = 0x412B28, 0xAC5827
    a.bone("Head", "Body", (10.2, 0, 15.7))
    a.bone("Jaw", "Head", (13.2, 0, 14.65))
    a.loft("Head", fur, [
        (9.3, 0, 16, 2.9, 3), (11.6, 0, 16.25, 4.65, 4.32),
        (14, 0, 16.17, 4.45, 4.23), (16.18, 0, 15.9, 3.75, 3.43),
        (17.42, 0, 15.25, 2.75, 2.46), (18.4, 0, 15.15, 2.27, 1.43),
    ], 12)
    a.oval("Jaw", dark, (16.67, 0, 13.7), (2.74, 2.36, .63), 9, 4)
    a.oval("Jaw", milk, (16.47, 0, 13.21), (2.68, 2.38, .87), 9, 4)
    a.oval("Jaw", 0xC77565, (17.12, 0, 13.99), (1.88, 1.68, .41), 8, 4)
    for side, sign in (("L", 1), ("R", -1)):
        eye = a.bone("Eye_"+side, "Head", (16.46, sign*3.47, 16.77))
        ear = "Ear_" + side
        a.bone(ear, "Head", (11.34, sign*2.85, 18.8))
        a.oval(ear, dark, (11.26, sign*3.23, 19.58), (.98, 1.55, 1.95), 8, 5,
               rot=(-sign*22, -12, sign*29))
        a.oval(ear, 0xCC7945, (11.95, sign*3.66, 19.71), (.47, 1, 1.33), 8, 4,
               rot=(-sign*22, -12, sign*29))
        # Layered cheek ruff and two light muzzle lobes flank the nose.
        a.loft("Head", tan, [
            (13.5, 3.4*sign, 17, 1.75, .79), (13.25, 3.92*sign, 15.66, 2.11, 1.13),
            (12.6, 4.36*sign, 14.06, 1.44, .89), (11.09, 4.68*sign, 12.25, 0, 0),
        ], 7, axis="z")
        a.oval("Head", milk, (15.34, sign*2.94, 14.95), (1.81, 1.03, 1.36), 8, 5)
        a.oval("Head", milk, (17.89, sign*1.46, 14.73), (2.02, 1.65, 1.34), 9, 5)
        a.oval(eye, rust, (16.07, sign*3.21, 16.82), (.77, .58, .77), 8, 4)
        a.oval(eye, 0x231D20, (16.46, sign*3.47, 16.77), (.49, .49, .55), 8, 5)
        a.oval("Head", tan, (16.12, sign*3.11, 17.59), (.56, 1.08, .41), 7, 4,
               rot=(sign*12, 7, sign*35))
        # Wide flattened sabers sweep slightly backward towards the tips.
        a.loft("Head", 0xFFF0BF, [
            (18.31, sign*2.24, 14.36, .88, .57),
            (18.45, sign*2.44, 13.08, .84, .54),
            (18.37, sign*2.54, 11.39, .63, .43),
            (18.01, sign*2.56, 9.89, .37, .26),
            (17.19, sign*2.49, 8.09, 0, 0),
        ], 7, axis="z")
    a.loft("Head", dark, [
        (19.06, 0, 16.38, .56, 1.18), (19.51, 0, 15.94, .66, 1.48),
        (19.75, 0, 15.27, .41, .61), (19.62, 0, 15.1, .21, .2)
    ], 7, axis="z")


def _cat_limb(a, name, joints, front):
    hip, knee, ankle = joints
    _limb_bones(a, name, hip, knee, ankle)
    x, y, z = hip
    ex, _, ez = knee
    wx, _, wz = ankle
    fur = 0xE1993A if front else 0xD98B34
    a.loft(name, fur, [
        (x, y, z+3.6, 1.3, .92), (x, y, z+1.24, 3.04, 2.24),
        (x, y, z-1.5, 3.38, 2.41), ((x+ex)*.5, y, (z+ez)*.5, 2.77, 2.06),
        (ex, y, ez, 1.97, 1.64), (ex, y, ez-1.12, 1.35, 1.22),
    ], 8, axis="z")
    a.loft(name+"Lower", fur, [
        (ex, y, ez+.92, 1.47, 1.34), (ex, y, ez, 2.04, 1.71),
        ((ex+wx)*.5 - (.15 if front else .82), y, (wz+ez)*.5, 1.56, 1.47),
        (wx, y, wz, 1.31, 1.34), (wx, y, wz-.53, 1.21, 1.24)
    ], 8, axis="z")
    paw = name+"Paw"
    a.loft(paw, 0xF4BD64, [
        (wx+.53, y, 0, 1.88, 1.59), (wx+.53, y, .67, 2.13, 1.84),
        (wx+.35, y, 1.51, 1.8, 1.64), (wx, y, 2.17, 1.21, 1.1)
    ], 8, axis="z")
    for toe in (-1, 0, 1):
        a.oval(paw, 0xF7CC84, (wx+2.1-abs(toe)*.23, y+toe*.93, .66),
               (.94, .75, .65), 6, 4)


def smilodon():
    a = Animal("Smilodon")
    hip = (-7, 0, 12.2)
    a.bone("Body", "Root", hip)
    a.loft(_neck_skin, 0xDD9035, [
        (-12.12, 0, 12, 1.75, 2.6), (-10.65, 0, 12.47, 3.84, 4.48),
        (-7.2, 0, 12.76, 4.7, 5.27), (-3.5, 0, 12.95, 4.04, 4.63),
        (0, 0, 13.18, 4.16, 4.85), (4.8, 0, 13.43, 5.23, 5.79),
        (7.8, 0, 13.57, 5.21, 6.08), (10.17, 0, 14.38, 4.24, 5.03),
        (12.3, 0, 15.5, 3.78, 3.89)
    ], 12)
    a.loft(_neck_skin, 0xFFE0A1, [
        (4.9, 0, 9.1, 1.51, 1.19), (7.1, 0, 9.27, 3.34, 2.06),
        (9.66, 0, 11.35, 3.22, 2.57), (12.33, 0, 13.69, 2.94, 2.39)
    ], 9)
    _cat_head(a)
    legs = {}
    for side, sign in (("L", 1), ("R", -1)):
        front, back = "Front_"+side, "Back_"+side
        legs[front] = ((7.2, sign*3.29, 13.2), (4.35, sign*3.29, 7.28), (8, sign*3.29, 1.58))
        legs[back] = ((-7.2, sign*3.14, 12.2), (-3.57, sign*3.14, 7.27), (-7.9, sign*3.14, 1.58))
        _cat_limb(a, front, legs[front], True)
        _cat_limb(a, back, legs[back], False)
        # Tapered russet bars follow the slope of the tawny saddle.
        for x, y, z in [(-3.33, 4.03, 12.98), (-.87, 4.15, 13.1), (1.45, 4.47, 13.25)]:
            a.loft("Body", 0xB56529, [
                (x, sign*(y*.34), z+4.45, .62, .22),
                (x, sign*(y*.55), z+4.02, .75, .41),
                (x+.21, sign*(y*.86), z+2.46, .49, .29),
                (x+.62, sign*(y*1.04), z+.64, 0, 0),
            ], 6, axis="z")
    a.bone("Tail", "Body", (-10.48, 0, 13.22))
    a.bone("Tip", "Tail", (-15.46, 0, 9.41))
    a.tube("Tail", 0xD58634,
           [(-10.4, 0, 13.35), (-13.24, 0, 12.45), (-14.97, 0, 10.87), (-15.65, 0, 9.14)],
           [1.35, 1.02, .85, .84], 8)
    a.tube("Tip", 0x6C3927,
           [(-15.41, 0, 9.83), (-15.96, 0, 8.72), (-17.2, 0, 8.21), (-18.13, 0, 8.54)],
           [.84, .93, .85, .4], 8)
    _cat_clips(a, hip, legs)
    return a


def _blink(pose, t, action):
    closed = 0
    if action == "Idle":
        closed = _pulse(t, .31, .33, .34, .36)
    elif action == "Death":
        closed = _blend(.30, .41, t)
    for side, sign in (("L", 1), ("R", -1)):
        pose["Eye_"+side] = (0, 0, 0, -.83*closed, -1.05*sign*closed, 0)


def _cat_clips(a, hip, legs):
    phases = {"Front_L": 0, "Back_R": .12, "Front_R": .5, "Back_L": .62}
    stride = 15

    def pose(t, action):
        walking, biting = action == "Walk", action == "Attack"
        beat, sway = sin(tau*t), sin(tau*2*t)
        breath = sway if action == "Idle" else 0
        step = sway if walking else 0
        coil = _pulse(t, 0, .22, .24, .41) if biting else 0
        spring = _pulse(t, .2, .4, .42, .54) if biting else 0
        strike = _pulse(t, .29, .49, .54, .86) if biting else 0
        gape = _pulse(t, .12, .36, .44, .56) if biting else 0
        fall = _blend(.12, .69, t) if action == "Death" else 0
        stop = _blend(.45, .86, t) if action == "Death" else 0
        lift = .12*breath + .32*step - 2.2*coil + .35*spring - 1.68*strike - 6.8*fall
        pitch = -.41*breath + .9*step + 5*coil - 7*spring + 4*strike + 1.3*fall
        offset = -2.1*coil + 3.65*strike + 1.7*spring - .7*fall
        scan = 11*beat if action == "Idle" else 0
        p = {
            "Body": (0, pitch, 0, offset, 0, lift),
            "Head": (2*beat*(1-stop)+28*stop, 1.3*breath-6*coil-14*gape+8*strike-3*stop, scan+31*stop),
            "Jaw": (0, 2+1.9*breath+32*gape+9*stop, 0),
            "Tail": (0, 11*step+13*beat*(1-fall)-26*coil+35*spring+22*fall, 20*beat*(1-fall)+22*fall),
            "Tip": (0, -7+15*sin(tau*t-.6)*(1-fall), 15*sin(tau*t-.7)*(1-fall)),
        }
        for name, joints in legs.items():
            front = name.startswith("Front")
            if walking:
                dx, dz = gait(t+phases[name], stride, 2.26 if front else 1.95, .57)
            else:
                dx = (5.5*strike+2.5*spring) if front else -2.1*fall
                dz = (3.85*spring+1.34*_pulse(t, .56, .72, .75, .89)) if front and biting else 0
            _leg_pose(p, name, joints, hip, dx, dz)
        for side, sign in (("L", 1), ("R", -1)):
            flick = _pulse(t, .59, .66, .67, .74) if side == "L" and action == "Idle" else 0
            p["Ear_"+side] = (sign*(-9*coil-12*fall), -31*gape-23*flick, sign*scan*.8)
        _blink(p, t, action)
        return p

    for clip, duration in (("Idle", 3.2), ("Walk", .9), ("Attack", 1.17), ("Death", 1.4)):
        a.clip(clip, duration, lambda t, clip=clip: pose(t, clip), stride if clip == "Walk" else 0)


def _sloth_head(a):
    # Long, downturned muzzle and broad, pale sloth face mask.
    a.bone("Head", "Body", (12, 0, 26.6))
    a.bone("Jaw", "Head", (19, 0, 23.4))
    a.loft("Head", 0x90725A, [
        (10.5, 0, 26.34, 4.3, 4.8), (14.5, 0, 26.4, 6.58, 6.74),
        (17.9, 0, 26.31, 6.3, 6.2), (20.48, 0, 25.18, 5.05, 5.14),
        (22, 0, 24.84, 4.09, 3.68)
    ], 12)
    a.loft("Head", 0xE6C998, [
        (17.85, 0, 26.1, 6.39, 5.85), (20.19, 0, 26.12, 5.75, 5.17),
        (22.42, 0, 25.24, 4.31, 4.39), (23, 0, 24.16, 3.4, 3.32)
    ], 12)
    for sign in [-1, 1]:
        a.oval("Head", 0x705141, (13.98, sign*6.04, 28.15), (1.79, 1.16, 1.85), 8, 4)
        a.oval("Head", 0xB78366, (14.58, sign*6.67, 28.28), (1.13, .69, 1.12), 7, 4)
        a.oval("Head", 0x735040, (19.45, sign*5.28, 26.15), (3.03, 1.06, 1.69), 10, 5,
               rot=(0, -11, -sign*25))
        eye = a.bone("Eye_"+("L" if sign > 0 else "R"), "Head", (20.97, sign*5.3, 26.53))
        a.oval(eye, 0x2C2324, (20.97, sign*5.3, 26.53), (.72, .71, .75), 8, 5)
        a.loft("Head", 0xC39E74, [
            (16.4, sign*5.61, 25.4, 2.0, .98),
            (16, sign*5.5, 23.12, 1.84, 1.18),
            (14.2, sign*5.1, 20.04, 0, 0)
        ], 6, axis="z")
    a.oval("Jaw", 0x4C3732, (22.65, 0, 22.84), (3.86, 3.31, 1.19), 9, 4)
    a.oval("Jaw", 0xCAA27A, (22.55, 0, 22.16), (3.75, 3.29, 1.53), 10, 5)
    a.loft("Head", 0xC6A077, [
        (20.46, 0, 25.3, 3.8, 3.0), (22.84, 0, 24.85, 3.95, 2.66),
        (25.68, 0, 24.45, 3.34, 2.03), (26.46, 0, 24.26, 2.7, 1.36)
    ], 10)
    a.loft("Head", 0x43302C, [
        (24.5, 0, 25.54, 2.29, 1.44), (25.98, 0, 25.57, 2.96, 1.6),
        (27.25, 0, 25.02, 2.4, 1.48), (27.57, 0, 24.75, 1.68, .77)
    ], 9)


def _sloth_limb(a, name, joints, front):
    shoulder, elbow, wrist = joints
    _limb_bones(a, name, shoulder, elbow, wrist)
    x, y, z = shoulder
    ex, _, ez = elbow
    wx, _, wz = wrist
    if front:
        a.loft(name, 0x7D624E, [
            (x, y, z+5, 2.5, 1.72), (x, y, z+2.6, 4.57, 3.83),
            (x, y, z-1.44, 5.12, 4.17), (x-1.91, y, z-4, 4.64, 3.97),
            (ex, y, ez, 3.72, 3.22), (ex, y, ez-2, 2.09, 2.19)
        ], 9, axis="z")
    else:
        a.loft(name, 0x745944, [
            (x, y, z+8.58, 3.12, 1.92), (x, y, z+4.45, 6.81, 4.65),
            (x+.5, y, z, 7.45, 5.38), (x+1.67, y, z-4.25, 6.47, 4.94),
            (ex, y, ez, 4.32, 3.84), (ex, y, ez-2.7, 3.31, 2.91)
        ], 10, axis="z")
    a.loft(name+"Lower", 0x634D42, [
        (ex, y, ez+2.6, 2.67, 2.42), (ex, y, ez, 3.83, 3.52),
        ((ex+wx)*.5, y, (ez+wz)*.5, 3.13, 3.48),
        (wx, y, wz+.32, 2.75, 2.76), (wx, y, wz-1.22, 2.27, 2.34)
    ], 8, axis="z")
    paw = name+"Paw"
    if front:
        a.loft(paw, 0x503F38, [
            (wx+.65, y, 0, 2.8, 2.76), (wx+1, y, 1.35, 3.12, 3.22),
            (wx+1.11, y, 3.73, 3.24, 3.2), (wx, y, 5.16, 2.56, 2.71)
        ], 8, axis="z")
        # Each hooked claw curves down over the knuckle and back toward the palm.
        for i in [-1, 0, 1]:
            claw_y = y + i*1.81
            tip = wx + 6.82 - abs(i)*.72
            a.tube(paw, 0xF5DEAE, [
                (wx+2.5, claw_y, 3.67), (tip-1.59, claw_y, 3.81),
                (tip-.28, claw_y, 3.1), (tip, claw_y, 1.78), (tip-.52, claw_y, .29)
            ], [1.09, .95, .71, .45, 0], 7)
    else:
        a.loft(paw, 0x513D35, [
            (wx+1.52, y, 0, 4.35, 3.4), (wx+1.68, y, 1.5, 4.7, 3.64),
            (wx+.83, y, 3.43, 3.71, 3.47), (wx, y, 4.25, 2.36, 2.64)
        ], 9, axis="z")
        for i in [-1, 0, 1]:
            toe_y = y+i*1.89
            a.tube(paw, 0xD1B88F, [
                (wx+4, toe_y, 1.71), (wx+5.71-abs(i)*.3, toe_y, 1.33),
                (wx+7.06-abs(i)*.51, toe_y, .32)
            ], [1.07, .76, 0], 7)


def megatherium():
    a = Animal("Megatherium")
    hip = (-10, 0, 18.3)
    a.bone("Body", "Root", hip)
    a.bone("Tail", "Body", (-15.83, 0, 15.3))
    a.loft("Tail", 0x6E5441, [
        (-35.22, 0, 2.43, 0, 0), (-31.55, 0, 2.68, 1.85, 1.56),
        (-26.67, 0, 4.04, 3.08, 2.76), (-21.54, 0, 7.12, 4.28, 4.32),
        (-17.43, 0, 12.23, 5.49, 5.62), (-13.32, 0, 15.38, 6.03, 6.61)
    ], 9)
    a.loft(_neck_skin, 0x826550, [
        (-20.21, 0, 18.41, 3.57, 5.64), (-17.62, 0, 18.65, 8.53, 9.33),
        (-11.44, 0, 19.44, 10.96, 11.88), (-5.73, 0, 19.58, 11.47, 12.05),
        (1.71, 0, 20.05, 10.55, 11.51), (7.45, 0, 21.64, 9.27, 10.64),
        (11.97, 0, 23.45, 7.66, 8.48), (15.3, 0, 25.19, 5.69, 6.62)
    ], 12)
    a.loft(_neck_skin, 0xC5A379, [
        (-9.8, 0, 11.2, 4.12, 3.12), (-3.22, 0, 12.63, 7.66, 5.81),
        (3.21, 0, 14.88, 8.32, 6.75), (8.47, 0, 16.82, 7.31, 6.47),
        (12.49, 0, 20.46, 5.83, 5.58), (15.94, 0, 23.12, 4.82, 4.32)
    ], 10)
    a.loft("Body", 0xA58A68, [
        (-17, 0, 24, 4.3, 3.09), (-12, 0, 25.24, 8.92, 6.63),
        (-5.9, 0, 25.1, 10.33, 7.5), (1.02, 0, 26.33, 9.1, 6.3),
        (7.28, 0, 26.36, 8.49, 7.26), (12.35, 0, 26.46, 5.98, 5.46)
    ], 10)
    _sloth_head(a)
    legs = {}
    for side, sign in (("L", 1), ("R", -1)):
        fore, hind = "Front_"+side, "Back_"+side
        legs[fore] = ((8.9, sign*7.31, 21.6), (4.36, sign*7.31, 11.82), (11.91, sign*7.31, 3.36))
        legs[hind] = ((-10, sign*6.98, 18.3), (-3.24, sign*6.98, 10.73), (-11.32, sign*6.98, 2.72))
        _sloth_limb(a, fore, legs[fore], True)
        _sloth_limb(a, hind, legs[hind], False)
        for i, (x, y, top, drop) in enumerate([
            (-13.56, 8.2, 28.85, 8), (-9.95, 9.7, 29.25, 9.85),
            (-5.81, 10.3, 28.92, 8.67), (-1.52, 9.8, 29.37, 10.31),
            (2.45, 9.48, 29.78, 9.26), (6.22, 9.18, 29.74, 8.29),
            (9.37, 8.29, 29.61, 7.56)
        ]):
            color = [0xA58A68, 0x9B7E60, 0xAD906B][i%3]
            a.loft("Body", color, [
                (x+.89, sign*(y-3.26), top+1.73, 1.41, .67),
                (x, sign*(y-1.04), top-.85, 3.15, 1.82),
                (x-.57, sign*(y+.26), top-3.63, 2.61, 1.81),
                (x-2.1, sign*(y+2.54), top-drop, 0, 0)
            ], 6, axis="z")
    _sloth_clips(a, hip, legs)
    return a


def _sloth_clips(a, hip, legs):
    stride = 18
    phases = {"Front_L": 0, "Back_R": .23, "Front_R": .5, "Back_L": .73}

    def pose(t, action):
        walk = action == "Walk"
        sway, beat = sin(tau*t), sin(tau*2*t)
        breath = beat if action == "Idle" else 0
        step = beat if walk else 0
        if action == "Attack":
            brace = _pulse(t, 0, .1, .11, .24)
            rear = _pulse(t, .105, .4, .52, .875)
            swipe = _pulse(t, .43, .596, .62, .81)
            catch = _pulse(t, .76, .882, .89, 1)
        else:
            brace = rear = swipe = catch = 0
        fall = _blend(.16, .69, t) if action == "Death" else 0
        settle = _blend(.46, .86, t) if action == "Death" else 0
        pitch = -.54*breath + .81*step + 4.4*brace - 57*rear + 3.25*catch + 2*fall
        rise = .18*breath + .33*step - 1.86*brace + 2.13*rear - 1.26*catch - 6.23*fall
        shift = -2*brace - 1.02*rear + 1.06*catch + 1.21*fall
        p = {
            "Body": (0, pitch, 0, shift, 0, rise),
            "Head": (2.13*sway*(1-settle)+21*settle, 2.2*breath-2*step+36*rear+6.1*swipe+13*settle,
                     (9 if action=="Idle" else 2)*sway*(1-settle) + 17*settle),
            "Jaw": (0, 2+breath+20*rear, 0),
            "Tail": (0, -pitch+.8*step + 9.8*rear+23.4*fall+2*brace, 6.2*sway*(1-fall) + 14*fall),
        }
        for name, joints in legs.items():
            front = name.startswith("Front")
            if front and action == "Attack":
                # Hold the knuckles through the crouch, then release into the reach.
                release = _pulse(t, .155, .24, .74, .824)
                _leg_pose(p, name, joints, hip)
                sweep = swipe if name.endswith("L") else _pulse(t, .47, .635, .67, .811)
                for joint, angle in [(name, -21*rear+43*sweep),
                                     (name+"Lower", -19*rear+18*sweep),
                                     (name+"Paw", 41*rear-13*sweep)]:
                    p[joint] = (0, p[joint][1]*(1-release) + release*angle, 0)
            else:
                dx, dz = gait(t+phases[name], stride, 2.52 if front else 2.23, .65) if walk else (0,0)
                _leg_pose(p, name, joints, hip, dx+fall*(5 if front else -3), dz)
        _blink(p, t, action)
        return p

    for clip, duration in (("Idle", 4), ("Walk", 1.47), ("Attack", 2.37), ("Death", 1.83)):
        a.clip(clip, duration, lambda t, clip=clip: pose(t, clip), stride if clip == "Walk" else 0)
