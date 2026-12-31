"""Flightless birds. Coordinates are in the same game units as the mammoth."""

from math import cos, sin, pi, radians

from rig import Animal, gait, limb_ik


EYE = 0x261E29
CLAW = 0x49363A
SIDES = (("L", 1), ("R", -1))


def _plume(a, bone, color, start, end, width, depth, rise=0):
    """A stiff feather with a flat, ridged vane and an offset point."""
    x, y, z = start
    u, v, w = end
    sections = []
    for t, scale in [(0, .53), (.31, 1), (.72, .72), (1, 0)]:
        sections.append((x + (u - x) * t, y + (v - y) * t,
                         z + (w - z) * t + rise * sin(pi * t),
                         width * scale, depth * scale))
    a.loft(bone, color, sections, 5)


def _body(a, palette, rows, hinge, max_height):
    """Turn the belly patch up into the bib on a continuous neck mesh."""
    back, belly, nape, bib = palette

    def collar(p):
        # Blend forward sooner along the throat than along the back.
        span = max_height - hinge
        forward = max(0, min(1, p[0] / span))
        w = max(0, min(1, (p[2] - hinge) / span + .37*forward - .12))
        w *= max(0, min(1, (p[0] + 1) / span))
        return {"Chest": 1-w, "Neck": w}

    # Each cross section sets the half-angle occupied by the light bib.
    # Place vertices directly on that boundary to avoid overlapping shells.
    lower = None
    for z, x, rx, ry, spread in rows:
        angles = [spread*f/3 if f <= 3 else spread + (180-spread)*(f-3)/5
                  for f in range(9)]
        angles += [-v for v in angles[-2:0:-1]]
        upper = [(x + rx*cos(radians(t)), ry*sin(radians(t)), z) for t in angles]
        if lower is not None:
            for i in range(16):
                light = i in (0,1,2,13,14,15) or z < hinge*.59
                if z > hinge:
                    color = bib if light else nape
                else:
                    color = belly if light else back
                j = (i+1) % 16
                a.tri(collar, color, lower[i], lower[j], upper[j])
                a.tri(collar, color, lower[i], upper[j], upper[i])
        lower = upper


def _legs(a, large):
    # The visible backwards bend in a bird leg is the hock, below the knee.
    if large:
        hip = (-.86, 2.34, 16.2)
        knee = (1.7, 2.34, 12.15)
        hock = (-2.28, 2.34, 7.35)
        ankle = (.25, 2.34, .76)
        plumage, shin, foot = 0x364554, 0xBD6B32, 0xE39A47
        w, length = .79, 3.55
    else:
        hip = (-.54, 1.28, 5.2)
        knee = (.84, 1.28, 3.36)
        hock = (-.87, 1.28, 2.18)
        ankle = (.04, 1.28, .41)
        plumage, shin, foot = 0xD2BC98, 0xD38847, 0xF1AB53
        w, length = .415, 1.87

    for name, s in SIDES:
        thigh, shank, leg, paw = [part + '.' + name for part in ('Thigh', 'Shin', 'Hock', 'Foot')]
        hip_pos, k, h, tip = [(x, y * s, z) for x, y, z in (hip, knee, hock, ankle)]
        a.bone(thigh, 'Body', hip_pos)
        a.bone(shank, thigh, k)
        a.bone(leg, shank, h)
        a.bone(paw, leg, tip)
        a.tube(thigh, plumage, [hip_pos, k], [2.56*w, 1.87*w], 9)
        a.oval(thigh, plumage, k, (2.02*w, 1.84*w, 1.96*w), 8, 4)
        a.tube(shank, shin, [k, h], [1.05*w, .8*w], 8)
        a.tube(shank, plumage, [k, tuple(.61*u + .39*v for u, v in zip(k, h))],
               [1.84*w, 1.04*w], 8)
        a.oval(leg, shin, h, (w, .97*w, 1.18*w), 8, 4)
        a.tube(leg, foot, [h, tuple(.3*u + .7*v for u, v in zip(h, tip)), tip],
               [.75*w, .59*w, .86*w], 8)
        x, y, z = tip
        a.oval(paw, foot, (x + .33*w, y, .79*w), (1.52*w, 1.13*w, .79*w), 8, 4)
        for j in (-1, 0, 1):
            dx, dy = length * (1 - .23 * abs(j)), length * j * .49
            a.loft(paw, foot, [
                (x, y, .68*w, .59*w, .63*w),
                (x + dx*.63, y + dy*.62, .48*w, .42*w, .48*w),
                (x + dx*.88, y + dy*.88, .43*w, .32*w, .31*w)
            ], 6)
            a.loft(paw, CLAW, [
                (x + dx*.79, y + dy*.79, .43*w, .34*w, .32*w),
                (x + dx*.94, y + dy*.94, .37*w, .28*w, .29*w),
                (x + dx*1.07, y + dy*1.07, .025*w, 0, 0)
            ], 6)
        a.tube(paw, shin, [(x, y, .86*w), (x-1.6*w, y, .27*w)], [.58*w, .19*w], 6)
    return hip, knee, hock, ankle


def _bird(name, chest, neck, head, jaw, tail, wing):
    bird = Animal(name)
    bird.bone("Body", "Root", chest)
    bird.bone("Chest", "Body", chest)
    bird.bone("Neck", "Chest", neck)
    bird.bone("Head", "Neck", head)
    bird.bone("Jaw", "Head", jaw)
    bird.bone("Tail", "Chest", tail)
    for side, s in SIDES:
        bird.bone("Wing." + side, "Chest", (wing[0], s*wing[1], wing[2]))
    return bird


def phorusrhacos():
    """A slate-blue runner, with a rusty crest and a deep, hooked bill."""
    a = _bird('Phorusrhacos', (0, 0, 16.8), (4.5, 0, 18.4), (7.45, 0, 30.25),
              (10.67, 0, 30.14), (-5.7, 0, 17.7), (2.32, 3.37, 18.87))
    midnight, slate, blue = 0x263444, 0x364A59, 0x496774
    rust, red, orange = 0xA43629, 0xD55931, 0xF19247
    buff, straw = 0xF2D09A, 0xD69A59
    amber, ochre = 0xF5AD46, 0xD17A34
    _body(a, (slate, buff, slate, buff), [
        (11.77, .44, 0, 0, 118),
        (12.22, .82, 3.27, 1.96, 106),
        (14.04, .23, 6.23, 3.55, 86),
        (16.88, -.04, 7.89, 4.25, 63),
        (18.55, -.03, 8.36, 4.12, 52),
        (20.23, .76, 7.28, 3.51, 48),
        (21.11, 2.1, 5.72, 3.14, 47),
        (22.21, 4.57, 3.14, 2.86, 46),
        (24.2, 4.64, 2.51, 2.15, 47),
        (26.13, 5.24, 2.31, 2.07, 47),
        (28.66, 6.86, 3.33, 2.28, 56),
        (30.57, 7.44, 2.61, 2.32, 58),
        (31.4, 8.25, 0, 0, 58)
    ], 18.3, 23.5)
    _plume(a, "Tail", midnight, (-5, 0, 17.7), (-14.1, 0, 20.18), 2.26, 1.53, .46)
    for side, s in SIDES:
        _plume(a, "Tail", slate, (-5, .8*s, 17.7), (-12.67, 2.26*s, 18.55),
               1.44, 1.1, .08)
        wing = 'Wing.' + side
        for j, color in enumerate((midnight, slate, blue)):
            _plume(a, wing, color, (1.8, 3.65*s, 16.95+j*.87),
                   (-6.8-j*1.2, (3.43-.3*j)*s, 14.87+j*1.78), .88, 1.23, .31)
        a.loft(wing, blue, [
            (-5.8, 3.76*s, 17.3, .22, .35),
            (-2.5, 4.29*s, 17.65, 1.03, 1.98),
            (1.24, 4.04*s, 17.92, 1.26, 2.68),
            (3.65, 3.58*s, 18.47, .96, 1.85), (4.18, 3.6*s, 18.3, 0, 0)
        ], 9)
        _plume(a, wing, 0x76949A, (2.74, 4.61*s, 19.44), (-4.95, 4.84*s, 17.33),
               .64, .69, .65)
    a.loft("Head", midnight, [
        (4.83, 0, 30.81, 1.38, 1.7), (6.64, 0, 30.95, 2.48, 2.87),
        (8.94, 0, 31.04, 2.74, 3.08), (10.98, 0, 30.94, 2.27, 2.43),
        (12.32, 0, 30.91, 1.55, 1.76)
    ], 12)
    a.loft("Head", red, [
        (2.12, 0, 33.85, 0, 0), (5.3, 0, 33.65, 1.86, 1.46),
        (7.88, 0, 33.53, 2.33, 1.29), (9.76, 0, 33.19, 1.76, .91),
        (11.15, 0, 32.5, .84, .24)
    ], 9)
    _plume(a, 'Head', orange, (9.3, 0, 33.97), (3.68, 0, 35.65), 1.19, .79, .23)
    for _, s in SIDES:
        _plume(a, 'Head', rust, (8.17, 1.51*s, 32.74), (2.52, 1.66*s, 31.42),
               .86, 1.22, .53)
        _plume(a, 'Head', straw, (10.6, 1.41*s, 29.98), (6.69, 2.45*s, 29.31),
               .91, .54, -.43)
        eye = a.bone("Eye.L" if s>0 else "Eye.R", "Head", (9.61,2.44*s,31.56))
        a.oval(eye, orange, (9.61, 2.44*s, 31.56), (.94,.36,.89), 9, 5)
        a.oval(eye, EYE, (9.76, 2.72*s, 31.53), (.57,.29,.57), 9, 5)
        _plume(a, 'Head', red, (10.83, 2.11*s, 32.06), (6.65, 2.56*s, 32.81),
               .62, .44, .11)
    a.loft('Jaw', ochre, [
        (9.65,0,29.69,1.43,.75), (11.8,0,29.49,1.84,.91),
        (14.65,0,29.61,1.27,.71), (16.57,0,29.78,.66,.36),
        (17.23,0,29.92,0,0)
    ], 8)
    a.loft('Jaw', CLAW, [
        (10.34,0,30.16,1.76,.28), (12.9,0,30.21,1.81,.24),
        (15.73,0,30.20,1.04,.26), (17.25,0,30.19,.41,.12)
    ], 8)
    a.loft('Head', amber, [
        (10.37,0,31.64,2.06,1.49), (12.24,0,31.81,2.02,1.59),
        (14.86,0,31.7,1.69,1.46), (16.68,0,31.3,1.09,1.13),
        (17.63,0,30.74,.78,.65)
    ], 10)
    a.loft('Head', CLAW, [
        (17.07,0,28.37,0,0), (17.49,0,29.61,.46,.59),
        (17.43,0,30.92,.93,.89), (16.91,0,31.92,.82,.81),
        (16.31,0,32.49,.17,.23)
    ], 8, 'z')
    for _, s in SIDES:
        a.oval('Head', CLAW, (12.98,1.77*s,32.08), (.57,.25,.21), 7, 4, rot=(0,9,0))
    _animate(a, _legs(a, True), True)
    return a


def dodo():
    """A compact blue-grey island bird with a bare mask and curled tail fan."""
    a = _bird('Dodo', (0, 0, 5.65), (2.54, 0, 6.42), (3.22, 0, 10.34),
              (4.69, 0, 10.1), (-3.45, 0, 6.26), (1.2, 2.51, 6.74))
    slate, blue, grey = 0x536277, 0x738599, 0x91A1AC
    white, buff = 0xF7E9C9, 0xDCCCAE
    mask, beak, mouth = 0x43505C, 0x303746, 0x241E27
    amber, melon = 0xE48B42, 0xF5B354
    _body(a, (blue, buff, grey, white), [
        (2.08, -.34, 0, 0, 130),
        (2.38, -.2, 2.32, 1.17, 116),
        (3.24, -.24, 3.61, 2.7, 106),
        (4.48, -.22, 4.64, 3.37, 81),
        (5.84, -.2, 5.19, 3.52, 61),
        (6.8, -.13, 5.13, 3.29, 50),
        (7.96, .46, 4.22, 2.75, 47),
        (8.72, 1.03, 3.39, 2.16, 45),
        (9.21, 2.75, 2.03, 1.69, 42),
        (10.41, 3.42, 1.87, 1.45, 44),
        (11.41, 3.93, 0, 0, 46)
    ], 7.95, 10.15)
    for side, s in SIDES:
        bone = 'Wing.' + side
        _plume(a, bone, slate, (.93, 2.78*s, 5.56), (-3.8, 3.06*s, 4.8),
               .82, .91, .02)
        _plume(a, bone, 0x64738C, (1.03, 2.78*s, 6), (-4.04, 3.04*s, 5.8),
               .87, .9, .23)
        _plume(a, bone, grey, (.56, 2.97*s, 6.56), (-3.38, 3.11*s, 6.55),
               .71, .82, .1)
        a.oval(bone, blue, (.32, 3.13*s, 6.47), (1.84, .78, 1.38), 9, 5,
               rot=(0,-17,0))
        _plume(a, bone, grey, (1.36, 3.37*s, 7.22), (-1.43, 3.87*s, 6.4),
               .45, .41, .35)
    for s in (-1, 0, 1):
        a.loft("Tail", white if s==0 else buff, [
            (-3.66, .68*s, 5.92, .75, .74),
            (-4.78, 1.01*s, 7.14, 1.13, .84),
            (-5.71, 1.35*s, 8.64-.57*abs(s), .94, .71),
            (-5.49, 1.64*s, 9.58-.71*abs(s), .65, .51),
            (-4.44, 1.76*s, 10.12-.77*abs(s), 0, 0)
        ], 7, 'z')

    a.oval('Head', grey, (3.46, 0, 10.74), (2.08, 1.82, 1.88), 12, 7)
    a.loft("Head", mask, [
        (3.43, 0, 10.55, 1.26, .63), (4.17, 0, 10.63, 1.85, 1.24),
        (5.03, 0, 10.56, 1.31, 1.11), (5.72, 0, 10.41, .92, .84)
    ], 10)
    for _, s in SIDES:
        eye = a.bone("Eye.L" if s>0 else "Eye.R", "Head", (4.42,1.64*s,10.89))
        a.oval(eye, 0xD8AD76, (4.42, 1.64*s, 10.89), (.48,.21,.49), 9, 5)
        a.oval(eye, EYE, (4.5, 1.76*s, 10.91), (.346,.19,.36), 9, 5)
    a.loft('Jaw', beak, [
        (4.81,0,9.97,.72,.47), (5.74,0,9.66,.91,.54),
        (7.38,0,9.61,.62,.44), (8.35,0,9.82,.43,.25),
        (8.77,0,9.88,0,0)
    ], 9)
    a.loft('Jaw', mouth, [
        (5.14,0,10.02,.87,.19), (6.41,0,9.93,.81,.18), (8.61,0,9.91,.56,.19)
    ], 8)
    a.loft('Head', beak, [
        (4.67,0,10.64,1.23,.78), (5.59,0,10.54,1.12,.62),
        (6.81,0,10.37,.78,.52), (7.73,0,10.57,.81,.64)
    ], 10)
    a.loft('Head', melon, [
        (7.1,0,10.45,.75,.41), (7.61,0,10.61,.91,.78),
        (8.41,0,10.54,.83,.87), (8.93,0,10.13,.56,.59), (9.22,0,9.82,.25,.34)
    ], 9)
    a.loft('Head', amber, [
        (8.95,0,9.08,0,0), (8.87,0,9.81,.56,.47),
        (8.83,0,10.36,.47,.55), (8.7,0,10.73,.19,.21)
    ], 8, 'z')
    for _, s in SIDES:
        a.oval('Head', 0xB38E6B, (5.75, .98*s, 10.66), (.35,.12,.16), 7, 4,
               rot=(0,5,-11*s))
        a.oval('Head', mouth, (5.81, 1.05*s, 10.66), (.18,.08,.085), 7, 4,
               rot=(0,5,-11*s))
    _animate(a, _legs(a, False), False)
    return a


def _ease(t, start, end):
    u = min(1, max(0, (t-start)/(end-start)))
    return u*u*(3 - 2*u)


def _pulse(t, start, peak, end):
    return _ease(t, start, peak) - _ease(t, peak, end)


def _animate(a, legs, large):
    hip, knee, hock, ankle = legs
    stride = 17.6 if large else 4.7
    lift = 2.4 if large else .81
    step = 1 if large else .31

    def pose(t, clip):
        phase = 2*pi*t
        dx, dz = 0, 0
        pitch = yaw = roll = neck = head = tilt = turn = jaw = tail = fan = 0
        fold = 0
        if clip == 'Idle':
            breath, glance = sin(phase), _pulse(t, .13, .33, .69) - _pulse(t, .63, .81, 1)
            chirp = _pulse(t, .26, .32, .39) + .55*_pulse(t, .4, .45, .49)
            dz = .14 * step * breath
            pitch, neck = -.68*breath, 1.6*sin(phase*2)
            head = -neck + 3.2*breath - 4.5*chirp
            tilt, turn = -4.4*glance, (17 if large else 23)*glance
            jaw = (10 if large else 15)*chirp
            tail = 3*sin(phase+.16)
            fan = 6*_pulse(t, .7, .82, .94) + 1.4*breath
        elif clip == 'Walk':
            swing = sin(phase-.36)
            bob = -cos(2*phase-1.17)
            dz = step*(-.2+.27*bob)
            dx = .13 * step * sin(phase*2)
            pitch, yaw = 3-1.15*bob, 2.7*swing
            roll = (1.55 if large else 4.4)*swing
            neck = 3.2*sin(2*phase-.3)
            head = -neck - pitch + 1.75*sin(2*phase-1.3)
            tilt, turn = -.78*roll, -.83*yaw
            tail, fan = -2.3*bob, 2.8+1.84*bob
        elif clip == 'Attack':
            # A single forward chopping bite or a short, low seed peck.
            draw = _pulse(t, 0, .26, .47)
            strike = _pulse(t, .26, .5, .91)
            settle = _pulse(t, .78, .91, 1)
            dx = step*(1.18*strike-.97*draw)
            dz = -step*((2.38 if large else 3.16)*strike+.48*draw)
            pitch = -5*draw + (16 if large else 24)*strike - 1.4*settle
            neck = -13*draw + (48 if large else 50)*strike - 2*settle
            head = 15*draw - (16 if large else 32)*strike
            jaw = (22 if large else 10)*_pulse(t, .11, .405, .504)
            tail = -pitch*.85
            fan = (24 if large else 35)*_pulse(t, .2, .48, .85)
        elif clip == 'Death':
            stagger = _pulse(t, 0, .17, .38)
            fold = _ease(t, .12, .67)
            fall = _ease(t, .24, .81)
            bounce = _pulse(t, .78, .86, .98)
            dx = step*(-.8*stagger + fold)
            dz = -step*3.65*fold
            pitch, neck, head = -5*stagger+7*fold, -10*stagger+61*fold, -46*fold
            fan, jaw = 22*stagger, 12*stagger + 4*fall
            tail = -9*fold
        joints = {
            "Body": (0,0,0,dx,0,dz), "Chest": (roll,pitch,yaw),
            "Neck": (0,neck,0), "Head": (tilt,head,turn),
            "Jaw": (0,jaw,0), "Tail": (0,tail,-1.8*yaw),
        }
        if clip == 'Death':
            joints["Neck"] = (0, neck, -(11 if large else 22) * fall)
            joints["Head"] = (0, head, (6 if large else 12) * fall)
            joints["Body"] = (87*fall-3*bounce, 0, 0, dx, -3.5*step*fall, dz)
        close = 0
        if clip=='Idle':
            close = _pulse(t,.524,.551,.58)
        elif clip=='Death':
            close = _ease(t,.26,.42)
        for name, s in SIDES:
            joints['Eye.'+name] = (0,0,0,-.15*close,-s*close*(.95 if large else .64),0)
            foot_x, foot_z = 0, 0
            if clip == 'Walk':
                foot_x, foot_z = gait(t + (.5 if s<0 else 0), stride, lift, .57)
            # Solve the two lower bones from the actual rotated thigh endpoint.
            # Keep the toes planted through the bob, head dips and attack.
            thigh = -foot_x * (1.94 if large else 6.3) - 18*fold
            angle = radians(thigh)
            x, z = knee[0]-hip[0], knee[2]-hip[2]
            knee_x = dx + x*(cos(angle)-1) + z*sin(angle)
            knee_z = dz + z*(cos(angle)-1) - x*sin(angle)
            upper, lower = limb_ik(knee, hock, ankle, foot_x-knee_x, foot_z-knee_z)
            toe = (14 if large else 11)*foot_z/lift - 12*fold
            joints['Thigh.'+name] = (0,thigh,0)
            joints['Shin.'+name] = (0,upper-thigh,0)
            joints['Hock.'+name] = (0,lower,0)
            joints['Foot.'+name] = (0,toe-upper-lower,0)
            joints['Wing.'+name] = (s*fan, -pitch*.42-s*yaw, -s*fan*.64)
        return joints

    a.clip("Idle", 3.4 if large else 2.6, lambda t: pose(t, "Idle"))
    a.clip("Walk", .8 if large else .6, lambda t: pose(t, "Walk"), stride)
    a.clip("Attack", 1.0 if large else .8, lambda t: pose(t, "Attack"))
    a.clip("Death", 1.4 if large else 1.1, lambda t: pose(t, "Death"))
