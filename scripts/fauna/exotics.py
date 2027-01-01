"""Ratites, giant scorpion, scaled desert and jungle animals."""

from math import atan2, cos, degrees, sin, tau

import numpy as np
from scipy.spatial.transform import Rotation

from armored import _plant
from birds import SIDES, _animate, _bird, _body, _ease, _plume, _pulse
from rig import Animal, gait, unit


INK, HORN = 0x231F28, 0xFFE3AE


def _eyes(a, x, y, z, r, iris):
    for name, side in SIDES:
        eye = a.bone("Eye." + name, "Head", (x, y*side, z))
        a.oval(eye, iris, (x, y*side, z), (r, .65*r, r), 9, 5)
        a.oval(eye, INK, (x+.18*r, (y+.34*r)*side, z), (.68*r, .46*r, .71*r), 8, 5)
        a.oval(eye, 0xFFF8DD, (x+.38*r, (y+.71*r)*side, z+.29*r), (.15*r,)*3, 6, 3)


def _runner_legs(a, ostrich):
    hip = (-.64, 2.1, 16.3 if ostrich else 13.2)
    knee = (1.53, 2.1, 12.41 if ostrich else 9.7)
    hock = (-2.3, 2.1, 7.5 if ostrich else 5.8)
    heel = (.24, 2.1, .79)
    leg, shin = (0xD98E7B, 0xEFAD94) if ostrich else (0x635E76, 0x827A8D)
    for name, s in SIDES:
        start, k, h, foot = [(x, y*s, z) for x,y,z in (hip, knee, hock, heel)]
        thigh = a.bone("Thigh."+name, "Body", start)
        calf = a.bone("Shin."+name, thigh, k)
        ankle = a.bone("Hock."+name, calf, h)
        toes = a.bone("Foot."+name, ankle, foot)
        a.tube(thigh, INK, [start, k], [2.17, 1.45], 9)
        a.oval(thigh, INK, k, (1.52, 1.63, 1.51), 9, 5)
        a.tube(calf, leg, [k, h], [1.02, .64], 8)
        a.oval(ankle, leg, h, (.74, .72, .93), 8, 4)
        a.tube(ankle, shin, [h, foot], [.57, .65], 8)
        x, y, z = foot
        a.oval(toes, leg, (x+.2, y, z), (1.24, .96, z), 8, 4)
        for i in ((0, 1) if ostrich else (-1, 0, 1)):
            length = 3.35 - abs(i)*.76
            tip = (x+length, y+1.67*i*s, .34)
            a.tube(toes, shin, [foot, tip], [.64, .32], 7)
            # The cassowary's inner toe bears a long dagger claw.
            claw = 1.98 if i == -1 else .84
            u,v,w = tip
            a.tube(toes, HORN if i == -1 else 0x443035,
                   [tip, (u+.33, v, .37), (u+claw, v+.24*i*s, .02)], [.36, .29, 0], 7)
    return hip, knee, hock, heel


def _runner_motion(a, ostrich):
    _animate(a, _runner_legs(a, ostrich), True)

    def kick(t):
        # Retract the hock, then extend the whole leg and spread the wings
        # for balance. The supporting leg stays planted throughout.
        lift = _pulse(t, 0, .32, .65)
        reach = _pulse(t, .28, .5, .94)
        spread = _pulse(t, .04, .44, 1)
        motion = {
            "Chest": (-6*spread, -9*lift+6*reach, -11*spread),
            "Neck": (0, 16*lift+5*reach, 0),
            "Head": (0, 9*reach-5*lift, 12*spread),
            "Jaw": (0, 18*spread, 0),
            "Tail": (0, -13*lift+15*reach, 0),
            "Thigh.L": (6*spread, -44*lift-64*reach, 0),
            "Shin.L": (0, 18*lift-50*reach, 0),
            "Hock.L": (0, -30*lift+55*reach, 0),
            "Foot.L": (0, 54*lift+55*reach, 0),
        }
        for name, s in SIDES:
            motion["Wing."+name] = (s*24*spread, 5*reach, -s*39*spread)
        return motion

    a.clip("Attack", 1.02 if ostrich else .9, kick)


def ostrich():
    a = _bird("Ostrich", (0,0,17.1), (4.3,0,20), (6.5,0,37.4),
              (7.8,0,37.4), (-5,0,17.4), (2.2,3.4,19.1))
    white, ivory, feather, skin = 0xFFF0D0, 0xE4CFB4, 0x383446, 0xDB9D89
    _body(a, (INK, feather, skin, 0xF4B699), [
        (11.8,0,0,0,70), (12.7,.2,4.8,3,65), (15,.2,7.4,4.6,54),
        (17.5,.1,8.1,4.8,48), (19.5,0,7.5,4.3,42), (20.8,1,6.4,3.8,40),
        (21.8,3.4,3,2.1,39), (23,4.1,1.52,1.35,40), (26,4.4,1.14,1.12,47),
        (30,4.36,1,1,44), (33.5,5.1,.95,1,48), (36,6.1,1.26,1.14,45),
        (37.8,6.5,1.3,1.2,50), (38,6.7,0,0,45),
    ], 21.4, 24.8)
    a.oval("Chest", feather, (.12,0,17.7), (7.63,4.67,4.65))
    a.oval("Neck", white, (4.01,0,22.25), (2.33,2.06,.96), 10, 5)
    for k in range(-2,3):
        _plume(a, "Tail", ivory if k%2 else white, (-5.1,.63*k,17.7),
               (-12+.63*abs(k), 1.81*k, 21.8-1.64*abs(k)), 1.6,1.5,1.36)
    for name, s in SIDES:
        wing = "Wing."+name
        a.oval(wing, INK, (-.33,4.07*s,17.7), (5.9,1.69,3.6), 11, 6)
        for k in range(4):
            _plume(a, wing, white if k%2 else ivory, (2.2,4.45*s,16.2+.91*k),
                   (-6.8-.83*k,(4.6-.2*k)*s,12.8+1.84*k), 1.12,1.26,.36)
        _plume(a, wing, feather, (3.7,4.8*s,19.18), (-4.84,5.89*s,16.7), 1.32,2.3,.4)
    a.oval("Head", ivory, (6.83,0,37.87), (2.42,1.91,2.06), 11, 7)
    a.loft("Head", 0xF19D76, [
        (7.7,0,37.8,1.63,.73), (9.4,0,37.7,1.44,.54),
        (10.5,0,37.54,1.08,.38), (11.18,0,37.24,.38,.22)], 9)
    a.loft("Jaw", 0xBF604F, [(7.37,0,37,1.49,.6), (9.2,0,37.04,1.43,.37),
                             (11.05,0,37,.46,.17)], 8)
    _eyes(a, 7.61, 1.63, 38.23, .8, 0x925632)
    for _, s in SIDES:
        _plume(a,"Head", 0x523C39, (8.56,1.58*s,38.66), (6.33,2.08*s,39.22), .29,.26)
        a.oval("Head", 0x6D4343, (9.41,1.14*s,37.95), (.32,.14,.13), 7,4)
    _runner_motion(a, True)
    return a


def cassowary():
    a = _bird("Cassowary", (0,0,14), (4.3,0,16), (5.86,0,25.4),
              (7.64,0,25.1), (-5,0,14.8), (2,3.7,15.6))
    blue, azure, red, navy = 0x134CB8, 0x36C2DC, 0xEC3C35, 0x222436
    _body(a, (navy, INK, blue, azure), [
        (8.72,0,0,0,70), (9.9,0,5.4,3.74,54), (12,.1,7.7,4.48,48),
        (14.6,.2,8.1,4.61,40), (16.3,.33,7.58,4.14,41), (18.1,1.84,5.94,3.17,43),
        (19.36,4.54,2.72,2.5,44), (21.4,4.96,2.15,1.97,50),
        (23.4,5.2,1.95,1.8,54), (25.65,5.9,2.36,2.1,54), (26,6.1,0,0,45)
    ], 18.2, 21.2)
    _plume(a, "Tail", INK, (-4,0,14.1), (-10.7,0,10.21), 3.88,3.8,2.15)
    for name, s in SIDES:
        wing = "Wing."+name
        for k in range(5):
            _plume(a, wing, [INK,navy,0x303649][k%3], (2.06,3.8*s,12.61+k),
                   (-6.63-.96*k,(3.67-.34*k)*s,7.9+1.51*k), 1.37,2.02,1.2)
        a.tube("Neck", red, [(4.1,1.35*s,24.9),(3.68,1.45*s,21.8),(3.7,1.68*s,18.71)],
               [.67,.82,.54])
        a.tube("Neck", red, [(6.78,.71*s,21.7),(7.66,.86*s,18.7),(7.9,1.05*s,16.93)],
               [.57,.85,.03], 8)
    a.oval("Head", blue, (6.51,0,25.69), (3.05,2.39,2.86), 11, 6)
    a.loft("Head", 0x784134, [
        (6.08,0,26.9,2.87,1.94), (6.39,0,28.41,2.82,1.52),
        (5.86,0,30.69,2.12,1.01), (4.57,0,32.76,1.38,.58), (3.61,0,33.2,.52,.31)
    ], 9, axis="z")
    a.tube("Head", 0xC88951, [(8.75,0,27.67),(8.53,0,29.59),(6.08,0,32.53),
                              (3.61,0,33.26)], [.56,.52,.43,.13], 7)
    a.loft("Head", INK, [(7.44,0,25.88,1.92,1.43), (9.58,0,25.54,1.52,1.11),
                         (11.31,0,25.14,.87,.68), (12.78,0,24.46,.29,.32)], 9)
    a.loft("Jaw", 0x514046, [(7.3,0,24.34,1.76,.84), (9.61,0,24.28,1.43,.61),
                             (12.59,0,24.32,.18,.15)], 8)
    for _, s in SIDES:
        _plume(a, "Head", azure, (8.67,1.78*s,26.31), (3.47,2.33*s,25.33), .69,.86,.44)
    _eyes(a, 7.6, 2.24, 25.98, .73, 0xF3AA42)
    _runner_motion(a, False)
    return a


def _spider_leg(hip, knee, foot):
    """Solve a sideways leg in its vertical plane, with the knee above it."""
    length = np.linalg.norm(knee-hip)
    shin = np.linalg.norm(foot-knee)

    def frame(segment, normal):
        axis = unit(segment)
        return Rotation.from_matrix(np.column_stack((axis, normal, np.cross(axis, normal))))

    def solve(dx, dz):
        reach = foot + (dx, 0, dz) - hip
        distance = np.linalg.norm(reach)
        along = (distance**2 + length**2 - shin**2)/(2*distance)
        height = max(0, length**2-along**2)**.5
        normal = unit(np.cross((0,0,1), reach))
        upper = along*unit(reach) + height*np.cross(unit(reach), normal)
        return frame(upper, normal), frame(reach-upper, normal)

    upper_bind, lower_bind = solve(0,0)

    def angles(dx, dz):
        upper, lower = solve(dx, dz)
        thigh = upper * upper_bind.inv()
        calf = thigh.inv() * lower * lower_bind.inv()
        return thigh.as_euler("xyz", degrees=True), calf.as_euler("xyz", degrees=True)

    return angles


def scorpion():
    a = Animal("Scorpion")
    wine, copper, red, seam = 0x63273B, 0xCE6527, 0xA13932, 0x3C1E31
    a.bone("Body","Root",(0,0,4.3))
    a.bone("Head","Body",(3.2,0,4.5))
    a.oval("Body", seam, (-1.4,0,4.3), (7.2,4.33,2.7), 12,6)
    for i,width in enumerate([3.12,4.03,4.52,4.8,4.72]):
        x = -7.4 + i*1.86
        a.loft("Body", red if i%2 else wine, [
            (x-1.4,0,4.35,width*.67,width*.43), (x-.66,0,4.45,width,width*.64),
            (x+.47,0,4.35,width*.97,width*.59), (x+1.2,0,4.31,width*.81,width*.52)
        ], 12)
        a.oval("Body", copper, (x-.31,0,4.31+width*.62), (.53,1.41,.25), 6,3)
    a.loft("Head", red, [(1,0,4.61,3.9,2.62), (3.31,0,4.76,4.78,2.99),
                         (6.44,0,4.4,3.79,2.53), (7.18,0,4.22,2.74,1.93)], 12)
    legs = []
    for name,s in SIDES:
        for i,fore in enumerate((-1.5,-.5,.5,1.5)):
            hip = np.array((2.68*fore-1.45,3*s,4.25))
            foot = np.array((5.62*fore-1.52,(12.71-1.53*abs(fore))*s,.04))
            knee = (hip+foot)/2+(0,0,4.32)
            thigh = a.bone(f"Leg{i}."+name,"Body",hip)
            calf = a.bone(f"Calf{i}."+name,thigh,knee)
            a.tube(thigh, wine, [hip, knee], [1.04,.72], 7)
            a.oval(calf, copper, knee, (.89,.89,.92), 7,4)
            a.tube(calf, red, [knee, .44*knee+.56*foot,.16*knee+.84*foot],
                   [.75,.57,.33], 7)
            a.tube(calf, seam, [.26*knee+.74*foot,foot],[.48,.08], 6)
            phase = (i%2 + (s<0))*.5 + .04*i
            legs.append((thigh, calf, phase, _spider_leg(hip,knee,foot)))
        arm = a.bone("Arm."+name, "Head", (4,3*s,4.7))
        palm = a.bone("Pincer."+name, arm, (9.5,8.3*s,4.37))
        claw = a.bone("Claw."+name, palm, (12.75,6.71*s,4.5))
        a.tube(arm, wine, [(4,3*s,4.7),(6,7.8*s,5.24),(9.5,8.3*s,4.37)],
               [1.33,1.69,1.47], 9)
        a.oval(arm, copper, (6,7.8*s,5.24), (1.63,1.73,1.72), 9,5)
        a.oval(palm, red, (11.4,7.87*s,4.62), (3.32,2.59,2.52), 11,6,(0,0,-13*s))
        a.tube(palm, copper, [(11.22,8.72*s,4.53),(15,9.14*s,4.77),(17.45,7.95*s,4.9),
                              (18.38,6.44*s,4.72)], [1.68,1.23,.78,.05], 8)
        a.tube(claw, red, [(12.75,6.71*s,4.5),(14.4,5.38*s,4.59),(17.19,5.34*s,4.69),
                           (18.22,6.37*s,4.72)], [1.42,1.04,.59,.04], 8)
        a.oval("Head", INK, (5.71,1.21*s,6.66), (.89,.69,.84), 9,5)
        a.oval("Head", 0xFFD84E, (6.12,1.28*s,7.07), (.47,.44,.42), 7,4)
        for i in range(3):
            a.oval("Head", INK, (6.8-i*.65,(2.63+i*.58)*s,5.68), (.41,)*3, 6,4)
        a.tube("Head", seam, [(6.3,1.29*s,4.6),(8.09,1.14*s,4.18),(8.56,.58*s,3.24)],
               [.92,.62,.1], 7)

    chain = [(-7,0,4.5),(-10.3,0,7),(-11.1,0,11),(-10,0,15),(-7,0,18.5),
             (-2.7,0,19),(1.7,0,17.52)]
    parent = "Body"
    bends = []
    for i,(p,q) in enumerate(zip(chain,chain[1:])):
        parent = a.bone(f"Tail.{i}",parent,p)
        bends.append(degrees(atan2(q[2]-p[2],q[0]-p[0])))
        mid = tuple((x+y)/2 for x,y in zip(p,q))
        a.oval(parent, seam, p, (1.49,)*3, 8,4)
        a.tube(parent, wine if i%2 else red, [p,mid,q], [1.43,1.84,1.28], 9)
        a.tube(parent, copper, [mid,tuple(.72*x+.28*y for x,y in zip(mid,q))], [1.87,1.72], 9)
    a.bone("Stinger",parent,chain[-1])
    a.oval("Stinger", copper, (2.53,0,16.91), (2.6,1.95,1.86), 10,6,(0,29,0))
    a.tube("Stinger", seam, [(3.74,0,16.75),(5.46,0,15.21),(5.88,0,13.46),(5.31,0,11.86)],
           [1.24,.94,.52,.04], 9)

    def pose(t, action):
        walk = action == "Walk"
        phase = tau*t
        lift = _pulse(t, 0,.3,.55) if action == "Attack" else 0
        strike = _pulse(t, .29,.55,.93) if action == "Attack" else 0
        fall = _ease(t,.13,.79) if action == "Death" else 0
        breath = (.24*cos(2*phase) if walk else .19*sin(phase))*(1-fall)
        dx, dz = 1.16*strike-.68*lift, breath+.47*lift-1.62*fall
        motion = {"Body":(0,0,0,dx,0,dz), "Head":(0, -7*lift+4*strike,0)}
        for thigh, calf, offset, solve in legs:
            x,z = gait(t+offset, 6.6, 1.73) if walk else (0,0)
            motion[thigh],motion[calf] = solve(x-dx,z-dz)
        for name,s in SIDES:
            swivel = sin(phase)*s*(1-fall)
            motion["Arm."+name] = (0,-7*lift+4*swivel+4*fall, s*(14*lift-8*strike+8*fall))
            motion["Pincer."+name] = (0,-6*swivel, s*(-7*lift+6*strike))
            motion["Claw."+name] = (0,0,-s*(9+7*swivel+17*lift-9*strike+15*fall))
        # Author the sting in absolute directions, then convert to joint
        # deltas. The last segment follows the lash with its own barb.
        previous = 0
        resting = (172,177,182,182,181,180)
        for i,target in enumerate((53,30,16,5,-11,-20)):
            angle = (bends[i]-target)*strike - (11-2*i)*lift
            sway = 1-fall-strike
            angle += 3.1*sin(phase-.49*i)*sway - (resting[i]-bends[i])*fall
            motion[f"Tail.{i}"] = (0, angle-previous, (3-1.1*i)*sin(phase)*sway)
            previous = angle
        motion["Stinger"] = (0,-previous-12*strike-245*fall,0)
        return motion

    for clip,seconds in (("Idle", 3.1),("Walk",.78),("Attack",1.38),("Death",1.55)):
        a.clip(clip,seconds,lambda t,c=clip: pose(t,c), 6.6 if clip=="Walk" else 0)
    return a


def _scale_coat(a, rows, plated):
    """Stagger pointed scales around the spine, shrinking them along the tail."""
    joints = [("Body",0)]
    for i, (x, _, z, _, _) in enumerate(rows[6:-1:2]):
        tail = a.bone(f"Tail.{i}", joints[-1][0], (x,0,z))
        joints.append((tail,x))

    def skin(point):
        for (parent,_), (bone,x) in zip(joints,joints[1:]):
            if point[0] > x+1.5:
                return parent
            if point[0] > x-1.5:
                blend = (point[0]-x+1.5)/3
                return {parent:blend, bone:1-blend}
        return joints[-1][0]

    palette = (0xBB7750,0x98614A,0xCC8B57,0x93513A) if plated else (
        0xD66F30,0xF6A747,0xAE4630,0xF3B550)
    a.loft(skin, 0x57343B if plated else 0xBC5731, rows, 16)
    belly = [(x,0,z-.37*h,.97*w,.73*h) for x,_,z,w,h in rows]
    a.loft(skin, 0xDFAD78 if plated else 0xFFE0A1, belly, 16)
    for index, ((x,_,z,w,h),(u,_,v,r,k)) in enumerate(zip(rows,rows[1:])):
        count = 7 if w>3.4 else 5 if w>2 else 3
        span = 3.14/count
        for j in range(count):
            angle = span*(j+.5+.21*(index%2))
            color = palette[(index+3*j+(j%2))%4]
            def point(t, turn, raise_by):
                # The tip sits proud of the next row, like a roof shingle.
                a = angle+turn*span
                return (x+(u-x)*t, (w+(r-w)*t+raise_by)*cos(a),
                        z+(v-z)*t+(h+(k-h)*t+raise_by)*sin(a))
            peak = (.73 if plated else .49)*min(1,w*.68)
            corners = [
                point(0,-.36,-.22), point(0,.36,-.22), point(.65,.52,.21),
                point(1.3,0,peak), point(.65,-.52,.21)]
            ridge = point(.72,0,peak+.1)
            for l,p in enumerate(corners):
                a.tri(skin,color,p,corners[l-1],ridge)
            a.tri(skin,0x724139,corners[2],corners[4],corners[3])
            a.tri(skin,0x724139,corners[1],corners[4],corners[2])
            a.tri(skin,0x724139,corners[0],corners[4],corners[1])
        if not plated and 1 <= index <= 7:
            for _,s in SIDES:
                a.tube(skin, HORN, [(x,s*w*.92,z),(x-1.67,s*(w+1.37),z+.55)],
                       [.8,.03],6)
    return [name for name,_ in joints[1:]]


def _burrower_legs(a, plated):
    legs = []
    for front in (False,True):
        d = 1 if front else -1
        for side,s in SIDES:
            if plated:
                hip,knee,ankle = (4.9*d,s*3,5.44), (2.78*d,s*3.78,3.11), (5.1*d,s*4,.69)
                hide, sole, width = 0x8F5544, 0x5F4140, 1.33
            else:
                hip,knee,ankle = (4*d,s*2.7,3.42), (1.82*d,s*5.02,2.4), (4.15*d,s*5.71,.5)
                hide, sole, width = 0xD87833, 0xAB5130, .93
            key = ("Front." if front else "Back.")+side
            upper = a.bone(key,"Body",hip)
            lower = a.bone(key+".Shin",upper,knee)
            foot = a.bone(key+".Paw",lower,ankle)
            a.tube(upper,hide,[hip,knee],[1.33*width,width],8)
            a.oval(lower,hide,knee,(width,)*3,8,4)
            a.tube(lower,sole,[knee,ankle],[width,.67*width],8)
            x,y,z=ankle
            a.oval(foot,sole,(x+.36,y,z),(1.26*width,width,z),8,4)
            for j in range(-1,2):
                length = (2.97 if front and plated else 2.03) - .48*abs(j)
                a.tube(foot,HORN,[(x+.57,y+j*.52,z),(x+length*.77,y+j*.81,z*.85),
                                  (x+length,y+j*1.01,.04)], [.34*width,.25*width,.02],6)
            legs.append((upper,lower,foot,hip,knee,ankle,.46*front+.5*(s<0)))
    return legs


def _burrower_motion(a, tails, plated):
    legs = _burrower_legs(a,plated)
    stride = 6.32 if plated else 5.7

    def pose(t, action):
        walk = action=="Walk"
        phase = tau*t
        pull = _pulse(t,0,.29,.5) if action=="Attack" else 0
        snap = _pulse(t,.29,.5,.95) if action=="Attack" else 0
        fall = _ease(t,.14,.78) if action=="Death" else 0
        blink = _pulse(t,.6,.63,.66) if action=="Idle" else fall
        breeze = sin(phase)*(1-fall)
        dx = 1.52*snap-.8*pull
        dz = (.18*cos(phase*2) if walk else .14*breeze) + .52*pull-.26*snap-1.2*fall
        result = {
            "Body":(0,0,0,dx,0,dz),
            "Head":(0,3*breeze-16*pull-12*snap+7*fall, 9*breeze+22*fall),
            "Jaw":(0, 24*pull+6*fall+max(0,breeze)*2, 0),
        }
        for name,s in SIDES:
            result["Eye."+name] = (0,0,0,-.44*blink,-.93*blink*s,0)
        for i,key in enumerate(tails):
            pitch = -3.43*dz+15*pull+8*snap if i==0 else 0
            sway = (12 if walk else 5)*sin(phase-.56*i)*(1-fall)
            result[key] = (0,pitch,sway-17*fall-12*snap)
        _plant(result,legs,dz,t,stride if walk else 0,1.09,dx)
        if plated and action=="Attack":
            # A long foreclaw rakes down in front while the other paw braces.
            result["Front.L"] = (13*pull,-64*pull-130*snap,0)
            result["Front.L.Shin"] = (0,12*pull+82*snap,0)
            result["Front.L.Paw"] = (0,30*pull+53*snap,0)
        if plated and action=="Idle":
            lick = _pulse(t,.25,.4,.63)
            result["Tongue"] = (0,9*lick,0,2.46*lick,0,-.67*lick)
        return result

    for clip,seconds in (("Idle",3.12),("Walk",1.12 if plated else .63),
                         ("Attack",1.23 if plated else .85),("Death",1.37)):
        a.clip(clip, seconds, lambda t,c=clip: pose(t,c), stride if clip=="Walk" else 0)


def hornedlizard():
    a = Animal("HornedLizard")
    a.bone("Body","Root",(0,0,3.71))
    a.bone("Head","Body",(5.22,0,4.32))
    a.bone("Jaw","Head",(6.57,0,4.1))
    tails = _scale_coat(a, [
        (6.1,0,4.2,2.31,1.88),(4.6,0,3.97,3.26,2.22),(3.1,0,3.68,3.98,2.42),
        (1.2,0,3.51,4.43,2.59),(-.73,0,3.48,4.52,2.61),(-2.6,0,3.43,4.14,2.38),
        (-4.7,0,3.39,3.11,2.06),(-6.5,0,2.94,2.4,1.76),(-8.48,0,2.3,1.8,1.46),
        (-10.52,0,1.7,1.21,1.09),(-12.38,0,1.43,.84,.79),(-14.2,0,1.19,.52,.47),
        (-16.27,0,1.2,.06,.06)],False)
    a.loft("Head",0xE48938,[(4.48,0,4.6,2.31,1.84),(6.23,0,4.82,3.74,2.47),
                           (8.51,0,4.92,3.01,2.14),(10.23,0,4.59,1.99,1.08),
                           (11.19,0,4.53,1.05,.6)], 12)
    a.loft("Jaw",0xF8D38B,[(5.55,0,3.54,2.73,1.33),(7.67,0,3.38,3.29,1.12),
                           (10.76,0,3.93,1.37,.46)],10)
    for _,s in SIDES:
        for i in range(3):
            a.tube("Head", HORN, [(6.24,(1.33+i*.92)*s,6.34-i*.68),
                                  (3.45+i*.65,(1.89+i*1.53)*s,9.43-i*1.87)], [1.01,.02],7)
        a.oval("Head",0x9E402C,(7.79,2.94*s,5.16),(1.89,.64,1.22),9,5,(0,7,-21*s))
        a.oval("Head",0xFFB342,(7.95,2.91*s,6.22),(1.42,.71,.45),8,4,(0,9,-18*s))
        a.oval("Head",INK,(10.73,1.25*s,4.92),(.26,.18,.13),6,4)
    _eyes(a,8.34,3.17,5.32,.78,0xFFDC5F)
    _burrower_motion(a,tails,False)
    return a


def pangolin():
    a = Animal("Pangolin")
    a.bone("Body","Root",(0,0,5.56))
    a.bone("Head","Body",(5.56,0,6.05))
    a.bone("Jaw","Head",(7.83,0,4.44))
    a.bone("Tongue","Jaw",(9.95,0,3.65))
    tails = _scale_coat(a, [
        (7.73,0,5.96,2.26,2.51),(5.57,0,6.32,3.47,3.67),(3.23,0,6.76,4.24,4.24),
        (.87,0,6.87,4.72,4.62),(-1.53,0,6.83,4.78,4.74),(-3.95,0,6.43,4.46,4.33),
        (-6.22,0,5.54,3.93,3.46),(-8.42,0,4.31,3.35,2.94),(-10.61,0,3.49,2.99,2.46),
        (-12.84,0,2.85,2.47,1.98),(-15.12,0,2.4,2.11,1.62),(-17.38,0,2.13,1.57,1.21),
        (-19.5,0,2.03,1.12,.83),(-22.67,0,1.87,.11,.1)],True)
    a.loft("Head",0xDB995B,[(5.88,0,6.21,2.57,2.49),(7.52,0,6.14,2.85,2.62),
                           (9.67,0,5.45,2.29,2.02),(11.37,0,4.16,1.21,1.27),
                           (12.63,0,3.82,.9,.79)], 12)
    a.loft("Jaw",0xFFDA9E,[(7.02,0,4.69,2.31,1.74),(9.62,0,4,1.98,1.23),
                           (12.36,0,3.44,.86,.64)],10)
    a.tube("Tongue",0xF37465,[(9.93,0,3.64),(11.47,0,3.58),(12.25,0,3.39)],[.31,.29,.14])
    a.oval("Head", INK, (12.71,0,3.84), (.62,.92,.74),9,5)
    for _,s in SIDES:
        a.oval("Head",0x8F5240,(7.55,2.53*s,6.44),(.68,.55,.91),8,4)
        a.oval("Head",0xFFC987,(8.96,2.36*s,5.88),(1.22,.53,1.17),9,5)
    _eyes(a,9.12,2.51,5.92,.66,0x75342A)
    _burrower_motion(a,tails,True)
    return a


def _boa_spine(a):
    # Two connected chains let the animal raise its forebody without lifting
    # its tail. Both halves follow one continuous wave as it moves.
    def radius(x):
        return 3.61-3.5*_ease(-x, 18,48)-1.54*_ease(x, 5,22)

    for label, count, sign in (("Tail",15,-1),("Neck",8,1)):
        parent = "Body"
        for i in range(count):
            x = sign*3*i
            z = radius(x) if x < 0 else 3.61
            parent = a.bone(f"{label}.{i}",parent,(x,0,z))

    def skin(p):
        x = p[0]
        label, last = ("Neck",7) if x>0 else ("Tail",14)
        segment = abs(x)/3
        index = min(last,int(segment))
        if index==last:
            return f"{label}.{last}"
        weight = segment-index
        return {f"{label}.{index}":1-weight, f"{label}.{index+1}":weight}

    # The diamonds and pale lateral spots follow the same rings as the belly.
    previous = None
    for i in range(50):
        x = -46.5+1.5*i
        height = radius(x)
        z = height if x<0 else 3.61
        ring = [(x,1.11*height*cos(j*tau/16),z+height*sin(j*tau/16)) for j in range(16)]
        if previous:
            for j in range(16):
                stripe = abs((i%6)-3)
                from_top = abs(j-3.5)
                if 9 <= j <= 14:
                    color = 0xE7CF7E if stripe else 0xD7B558
                elif from_top+stripe <= 2.5:
                    color = 0x183F36 if stripe+from_top>1.5 else 0xA8AA45
                elif j in (0,7) and stripe==3:
                    color = 0xF4C755
                else:
                    color = 0x507A3C if j%3 else 0x689040
                k = (j+1)%16
                a.tri(skin,color,previous[j],previous[k],ring[k])
                a.tri(skin,color,previous[j],ring[k],ring[j])
        else:
            for j,point in enumerate(ring):
                a.tri(skin,0x507A3C,point,ring[j-1],(-47.4,0,z))
        previous = ring


def titanoboa():
    a = Animal("Titanoboa")
    a.bone("Body","Root",(0,0,3.61))
    _boa_spine(a)
    a.bone("Head","Neck.7",(24,0,3.61))
    a.bone("Jaw","Head",(25,0,3.11))
    a.bone("Tongue","Jaw",(30,0,2.75))
    a.loft("Head",0x70973F,[
        (22.58,0,3.96,2.24,1.93),(25.42,0,4.39,3.83,2.69),
        (27.71,0,4.46,4.02,2.57),(30.06,0,4.49,3.11,2.12),
        (32.9,0,4.35,2.58,1.72),(34,0,4.18,1.68,1.4)
    ], 12)
    a.oval("Head",0x4B1F2B,(29.42,0,3.1),(4.62,3.44,.57),12,5)
    a.loft("Jaw",0xEFCD77,[(23.7,0,2.95,2.17,1.32),(26.33,0,2.44,3.92,1.64),
                           (30.27,0,2.13,3.04,1.23),(33.68,0,2.59,2.12,.72)], 12)
    a.oval("Jaw",0xBB4455,(29.53,0,3.04),(4.28,3.23,.56),12,5)
    for _,s in SIDES:
        a.tube("Tongue",0xF25D65,[(29.25,0,2.92),(32.22,0,3.13),(33.39,.78*s,3.21)],
               [.36,.27,.02],6)
        a.oval("Head",0x1C4137,(27.87,s*3.49,4.61),(3.96,.73,.92),9,5,(0,-7,-s*14))
        a.oval("Head",0x93B94C,(29.23,3.04*s,5.94),(1.81,.98,.64),8,4,(0,9,-s*14))
        a.oval("Head",INK,(32.97,1.29*s,5.6),(.51,.29,.23),8,4,(0,21,0))
        for i,x in enumerate((28,29.53,31.34,32.54)):
            y = (3.17-.34*i)*s
            a.tube("Head", HORN, [(x,y,3.85),(x-.24,y,2.67),(x-.69,y,1.99)],
                   [.39,.33,.02],7)
    _eyes(a,29.51,3.41,5.11,.92,0xFFBD38)

    def pose(t, action):
        phase = t*tau
        walk = action == "Walk"
        draw = _pulse(t,0,.36,.55) if action=="Attack" else 0
        lunge = _pulse(t,.36,.55,.93) if action=="Attack" else 0
        gape = _pulse(t,.11,.43,.55) if action=="Attack" else 0
        fall = _ease(t,.15,.75) if action=="Death" else 0
        taste = _pulse(t,.25,.34,.62) if action=="Idle" else 0
        wave = phase if walk else .43*sin(phase)*(1-fall)
        amplitude = 37 if walk else 34-13*fall
        result = {
            "Body":(0,0,0,4.9*lunge-1.24*draw,-3.7*cos(wave),0),
            "Head":(11*fall, 3*sin(phase)*(1-fall)-19*gape+5*lunge, 6*sin(wave)),
            "Jaw":(0,39*gape+4*taste+4*fall,0),
            "Tongue":(0,2*taste,5*taste*sin(phase*5),4.37*taste,0,0),
        }
        arch = [0,0,7,17,28,26,11,0]
        for label,count,sign in (("Tail",15,-1),("Neck",8,1)):
            previous = Rotation.identity()
            for i in range(count):
                yaw = amplitude*sin(wave+sign*(i+.5)*.53)
                pitch = 0
                if label=="Neck":
                    yaw *= 1-.96*lunge + .49*draw
                    pitch = -arch[i]*(1-fall-.35*lunge+1.45*draw+.09*sin(phase))
                direction = Rotation.from_euler("ZY",[yaw,pitch],degrees=True)
                local = previous.inv()*direction
                result[f"{label}.{i}"] = local.as_euler("xyz", degrees=True)
                previous = direction
        return result

    for clip, seconds in (("Idle",3.68),("Walk",1.95),("Attack",1.36),("Death",1.53)):
        a.clip(clip,seconds,lambda t,c=clip: pose(t,c),32 if clip=="Walk" else 0)
    return a
