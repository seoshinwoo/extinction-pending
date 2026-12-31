"""Low-poly animal geometry and joint poses. Rest coordinates are forward, left, up."""

from math import atan2, acos, cos, degrees, hypot, pi, sin
import numpy as np
from scipy.spatial.transform import Rotation


def gait(t, stride, lift, stance=.6):
    """Plant at constant world speed. Match velocity at both ends of the swing."""
    t %= 1
    if t <= stance:
        return stride * (stance * .5 - t), 0.
    u = (t - stance) / (1 - stance)
    return (stride * (u*u*(3-2*u) - (1-stance)*u - stance*.5),
            lift * sin(pi*u)**2)


def limb_ik(hip, knee, ankle, dx, dz):
    """Two-link pitch offsets in the sagittal plane, preserving the knee's bend."""
    a, b = knee[0]-hip[0], knee[2]-hip[2]
    c, d = ankle[0]-knee[0], ankle[2]-knee[2]
    x, z = a+c+dx, b+d+dz
    l1, l2 = hypot(a, b), hypot(c, d)
    rest = atan2(a*d-b*c, a*c+b*d)
    cosine = (x*x+z*z-l1*l1-l2*l2)/(2*l1*l2)
    angle = acos(max(-1, min(1, cosine))) * (1 if rest >= 0 else -1)
    upper = atan2(z,x) - atan2(l2*sin(angle), l1+l2*cos(angle)) - atan2(b,a)
    return (180 - (degrees(upper)+180) % 360, degrees(rest-angle))


def unit(vector):
    return vector / np.linalg.norm(vector)


class Animal:
    def __init__(self, name):
        self.name = name
        self.bones = {"Root": (None, np.zeros(3))}
        self.faces = []
        self.clips = {}

    def bone(self, name, parent, pivot):
        if name in self.bones or parent not in self.bones:
            raise ValueError((name, parent))
        self.bones[name] = parent, np.asarray(pivot, dtype=float)
        return name

    def clip(self, name, seconds, pose, stride=0):
        self.clips[name] = seconds, pose, stride

    def tri(self, bone, color, p, q, r):
        self.faces.append((bone, color, (p, q, r)))

    def _join(self, bone, color, rows, reverse=False):
        """Join oriented rings and close their ends. Export drops collapsed triangles."""
        if reverse:
            rows = rows[::-1]
        n = len(rows[0])
        for first, second in zip(rows, rows[1:]):
            for j in range(n):
                self.tri(bone, color, first[j-1], first[j], second[j])
                self.tri(bone, color, first[j-1], second[j], second[j-1])
        for i in range(2, n):
            self.tri(bone, color, rows[0][0], rows[0][i], rows[0][i-1])
            self.tri(bone, color, rows[-1][0], rows[-1][i-1], rows[-1][i])

    def oval(self, bone, color, center, radii, sides=10, rings=6, rot=(0,0,0)):
        rows = []
        turn = Rotation.from_euler("xyz", rot, degrees=True)
        for i in range(rings+1):
            ang = pi*(i/rings-.5)
            row = [(cos(ang)*cos(j*2*pi/sides), cos(ang)*sin(j*2*pi/sides), sin(ang))
                   for j in range(sides)]
            rows.append(turn.apply(np.asarray(row)*radii) + center)
        self._join(bone, color, rows)

    def loft(self, bone, color, sections, sides=10, axis='x'):
        k = "xyz".index(axis)
        u, v = [i for i in range(3) if i != k]
        rows = []
        angle = np.arange(sides)*2*pi/sides
        for x,y,z,w,h in sections:
            row = np.tile(np.array([x,y,z],float),(sides,1))
            row[:,u] += w*np.cos(angle)
            row[:,v] += h*np.sin(angle)
            rows.append(row)
        self._join(bone, color, rows, (sections[-1][k] < sections[0][k]) != (k==1))

    def tube(self, bone, color, points, radii, sides=7):
        if len(points) != len(radii):
            raise ValueError("Each tube section needs a radius")
        points = np.asarray(points, float)
        rows = []
        normal = None
        for i, (p, radius) in enumerate(zip(points, radii)):
            tangent = unit(points[min(i+1, len(points)-1)] - points[max(0,i-1)])
            if normal is None:
                normal = np.eye(3)[np.argmin(abs(tangent))]
            normal = unit(normal - tangent*np.dot(tangent, normal))
            side = np.cross(tangent, normal)
            rows.append([p+radius*(normal*cos(j*2*pi/sides)+side*sin(j*2*pi/sides))
                         for j in range(sides)])
        self._join(bone, color, rows)

    def geometry(self):
        """Keep flat normals at edges and normalized joint weights along flexible parts."""
        vertices = np.asarray([face[2] for face in self.faces], float)
        cross = np.cross(vertices[:,1]-vertices[:,0], vertices[:,2]-vertices[:,0])
        length = np.linalg.norm(cross,axis=1)
        keep = length > 1.e-7
        normal = (cross[keep]/length[keep,None]).repeat(3,axis=0)
        positions = vertices[keep].reshape(-1,3)
        joint = np.zeros((len(positions),4),np.uint16)
        weight = np.zeros((len(positions),4),float)
        colors = []
        indices = {name:i for i,name in enumerate(self.bones)}
        for i,f in enumerate(np.flatnonzero(keep)):
            binding, color, _ = self.faces[f]
            colors.append([(color>>shift & 255)/255 for shift in (16,8,0)])
            for j in range(i*3,i*3+3):
                values = binding(positions[j]) if callable(binding) else binding
                if isinstance(values,str):
                    values = {values:1}
                if len(values)>4 or min(values.values()) < -1e-7:
                    raise ValueError(values)
                for k,(name,w) in enumerate(values.items()):
                    joint[j,k] = indices[name]
                    weight[j,k] = max(0,w)
        weight /= weight.sum(axis=1,keepdims=True)
        # Pack skin influences in normalized bytes. Assign the rounding residual
        # to the strongest influence so each vertex sums to precisely 255.
        packed = np.rint(weight * 255).astype(int)
        packed[np.arange(len(packed)), weight.argmax(axis=1)] += 255 - packed.sum(axis=1)
        joint[packed == 0] = 0
        weight = packed / 255.
        srgb = np.asarray(colors).repeat(3,axis=0)
        linear = np.where(srgb <= .04045, srgb/12.92, ((srgb+.055)/1.055)**2.4)
        return positions,normal,linear,joint,weight

    def sample(self, clip, geometry):
        seconds, pose, stride = self.clips[clip]
        times = np.linspace(0, seconds, round(seconds*60)+1)
        names = list(self.bones)
        values = np.zeros((len(times),len(names),6))
        for frame,t in enumerate(times):
            for name, value in pose(t/seconds).items():
                values[frame,names.index(name),:len(value)] = value
        # Resolve the lowest point after deformation. The same vertical offset is
        # applied to the whole skeleton, including during the fall and recovery.
        positions,_,_,joints,weights = geometry
        rotations = Rotation.from_euler('xyz',values[:,:,:3].reshape(-1,3),degrees=True)
        matrices = rotations.as_matrix().reshape(len(times),len(names),3,3)
        vertical = np.zeros((len(times),len(names),4))
        offsets = values[:,:,3:].copy()
        for i,(parent,pivot) in enumerate(self.bones.values()):
            if parent is not None:
                k = names.index(parent)
                offsets[:,i] = offsets[:,k] + (matrices[:,k] @
                    (pivot-self.bones[parent][1]+offsets[:,i])[:,:,None])[:,:,0]
                matrices[:,i] = matrices[:,k] @ matrices[:,i]
            vertical[:,i,:3] = matrices[:,i,2]
            vertical[:,i,3] = offsets[:,i,2] - vertical[:,i,:3] @ pivot
        height = np.full(len(times),np.inf)
        for i in range(len(names)):
            mask = (joints[:,0]==i) & (weights[:,0]==1)
            if mask.any():
                points = np.column_stack((positions[mask],np.ones(mask.sum())))
                height = np.minimum(height,np.einsum('ij,kj->ik',vertical[:,i],points).min(axis=1))
        blended = np.where(weights[:,0]<1)[0]
        if len(blended):
            points = np.column_stack((positions[blended],np.ones(len(blended))))
            for f in range(len(times)):
                y = np.einsum('ijk,ij,ik->i',vertical[f,joints[blended]], weights[blended],points)
                height[f] = min(height[f],min(y))
        values[:,0,5] -= height
        return times,values,stride

