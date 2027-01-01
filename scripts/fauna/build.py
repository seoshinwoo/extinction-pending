"""Run 'python3 scripts/fauna/build.py [species ...]' with numpy and scipy installed.
Writes self-contained animated GLBs. Walk's stride and nominal speed are in game
units in the animation extras. Forward is +Z after import in Babylon.js.
"""
import argparse
from importlib import import_module
import json
from pathlib import Path
import struct

import numpy as np
from scipy.spatial.transform import Rotation


SPECIES = {
    'smilodon': 'mammals',
    'glyptodon': 'armored',
    'megatherium': 'mammals',
    'deinosuchus': 'armored',
    'phorusrhacos': 'birds',
    'dodo': 'birds',
    'woollyrhino': 'ungulates',
    'megaloceros': 'ungulates',
    'muskox': 'ungulates',
    'steppebison': 'ungulates',
    'camel': 'ungulates',
    'oryx': 'ungulates',
    'tapir': 'ungulates',
    'boar': 'ungulates',
    'direwolf': 'carnivores',
    'cavebear': 'carnivores',
    'arcticfox': 'carnivores',
    'snowleopard': 'carnivores',
    'fennec': 'carnivores',
    'hyena': 'carnivores',
    'jaguar': 'carnivores',
    'ostrich': 'exotics',
    'scorpion': 'exotics',
    'hornedlizard': 'exotics',
    'cassowary': 'exotics',
    'pangolin': 'exotics',
    'titanoboa': 'exotics',
}
MODEL_SCALE = {
    'smilodon': 1.5, 'dodo': 1.5, 'direwolf': 1.45, 'cavebear': 2.1,
    'arcticfox': 0.95, 'snowleopard': 1.3, 'fennec': 0.85, 'hyena': 1.3,
    'jaguar': 1.45,
}
OUT = Path(__file__).resolve().parents[2] / 'public/models'


class Glb:
    def __init__(self):
        self.binary = bytearray()
        self.doc = {
            'asset': {'version':'2.0','generator':'Extinction Pending | Fauna'},
            'scene':0, 'scenes':[{'nodes':[0,1]}],
            'bufferViews':[], 'accessors':[], 'animations':[],
        }

    def add(self, data, kind, component=5126, bounds=False):
        arr = np.asarray(data, dtype={5126:'<f4',5123:'<u2',5121:'u1'}[component])
        assert np.isfinite(arr).all()
        self.binary += b'\0'*(-len(self.binary)%4)
        self.doc['bufferViews'].append({'buffer':0,'byteOffset':len(self.binary),'byteLength':arr.nbytes})
        self.binary += arr.tobytes()
        access = {'bufferView':len(self.doc['bufferViews'])-1,'componentType':component,
                  'count':len(arr),'type':kind}
        if bounds:
            flat = arr.reshape(len(arr),-1)
            access.update(min=flat.min(axis=0).tolist(),max=flat.max(axis=0).tolist())
        self.doc['accessors'].append(access)
        return len(self.doc['accessors'])-1

    def save(self, path):
        self.binary += b'\0' * (-len(self.binary)%4)
        self.doc['buffers']=[{'byteLength':len(self.binary)}]
        header = json.dumps(self.doc,separators=(',',':'),allow_nan=False).encode()
        header += b' ' * (-len(header)%4)
        chunks = struct.pack('<I4s',len(header),b'JSON')+header
        chunks += struct.pack('<I4s',len(self.binary),b'BIN\0')+self.binary
        path.write_bytes(struct.pack('<4sII',b'glTF',2,len(chunks)+12)+chunks)


def build(animal, path, scale=1.0):
    glb = Glb()
    geometry = animal.geometry()
    pos,normals,colors,joints,weights = geometry
    attrs = {
        'POSITION': glb.add(pos[:,[1,2,0]] * scale,'VEC3',bounds=True),
        'NORMAL': glb.add(normals[:,[1,2,0]],'VEC3'),
        'COLOR_0': glb.add(colors,'VEC3'),
        'JOINTS_0': glb.add(joints,'VEC4',5121),
        'WEIGHTS_0': glb.add(np.rint(weights*255),'VEC4',5121),
    }
    glb.doc['accessors'][attrs['WEIGHTS_0']]['normalized'] = True
    for view in glb.doc['bufferViews']:
        view['target'] = 34962  # ARRAY_BUFFER
    glb.doc['materials']=[{'name':animal.name+'Palette','doubleSided':True,
        'pbrMetallicRoughness':{'metallicFactor':0,'roughnessFactor':.94}}]
    glb.doc['meshes']=[{'name':animal.name,'primitives':[{'attributes':attrs,'material':0}]}]
    nodes = [{'name':animal.name+'Skin','mesh':0,'skin':0}]
    bind = []
    names = list(animal.bones)
    for name,(parent,pivot) in animal.bones.items():
        delta = pivot.copy()
        if parent:
            nodes[names.index(parent)+1].setdefault('children',[]).append(len(nodes))
            delta -= animal.bones[parent][1]
        nodes.append({'name':name,'translation':(delta[[1,2,0]] * scale).tolist()})
        mat = np.eye(4)
        mat[3,:3] = -pivot[[1,2,0]] * scale
        bind.append(mat)
    glb.doc['nodes'] = nodes
    glb.doc['skins'] = [{'skeleton':1,'joints':list(range(1,len(nodes))),
                         'inverseBindMatrices':glb.add(bind,'MAT4')}]

    samples = {clip:animal.sample(clip,geometry) for clip in animal.clips}
    active = np.max([np.abs(v).max(axis=0) for _,v,_ in samples.values()],axis=0)>1e-7
    for clip,(times,values,stride) in samples.items():
        track = {'name':clip,'samplers':[],'channels':[]}
        if stride:
            stride *= scale
            track['extras'] = {'stride':stride,'speed':stride/times[-1]}
        time = glb.add(times,'SCALAR',bounds=True)

        def channel(index, path, data):
            constant = np.allclose(data,data[0],atol=1e-7,rtol=0)
            # One constant key also resets bones animated only in other clips.
            accessor = glb.add(data[:1] if constant else data,'VEC4' if path=='rotation' else 'VEC3')
            if constant:
                if 'zero' not in inputs:
                    inputs['zero'] = glb.add([0.],'SCALAR',bounds=True)
                input_id = inputs['zero']
            else:
                input_id = time
            track['channels'].append({'sampler':len(track['samplers']),
                                      'target':{'node':index+1,'path':path}})
            track['samplers'].append({'input':input_id,'output':accessor})

        inputs = {}
        for i, used in enumerate(active):
            if used[:3].any():
                rotation = Rotation.from_euler('xyz',values[:,i,:3],degrees=True)
                quaternion = rotation.as_quat()[:,[1,2,0,3]]
                for j in range(1,len(times)):
                    if np.dot(quaternion[j-1],quaternion[j]) < 0:
                        quaternion[j] *= -1
                channel(i,'rotation',quaternion)
            if used[3:].any():
                channel(i,'translation',values[:,i,[4,5,3]] * scale + nodes[i+1]['translation'])
        glb.doc['animations'].append(track)
    glb.save(path)
    print(f"{path.name}: {len(pos)//3} faces, {len(names)} joints, {list(samples)}")


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('species',nargs='*')
    parser.add_argument('--out',type=Path,default=OUT)
    args = parser.parse_args()
    args.out.mkdir(parents=True,exist_ok=True)
    for species in args.species or SPECIES:
        factory = getattr(import_module(SPECIES[species]),species)
        build(factory(), args.out / (species+'.glb'), MODEL_SCALE.get(species, 1.0))

