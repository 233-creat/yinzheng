"""Cross-check the distributed fixtures with independent signature and hash APIs.
Read-only, no private key. The pinned public key is for this example only.
"""
from pathlib import Path
from hashlib import sha256
from struct import pack
import json
from PIL import Image
from cryptography.hazmat.primitives import hashes,serialization
from cryptography.hazmat.primitives.asymmetric import ec,utils
from cryptography.exceptions import InvalidSignature

ROOT=Path(__file__).resolve().parents[1]/'results'
PIN='cec8607306988b808cc4aa9b5d9c22aba202ac53fed613bdfda2d78f8af5eb11'

def authenticate(path):
    packet=json.loads((ROOT/path).read_bytes())
    manifest=packet['manifest']
    key=(ROOT/'trusted.spki').read_bytes()
    if not sha256(key).hexdigest()==PIN==manifest['keyId']:
        raise ValueError('public key mismatch')
    parsed=serialization.load_der_public_key(key)
    if not isinstance(parsed,ec.EllipticCurvePublicKey) or not isinstance(parsed.curve,ec.SECP256R1):
        raise ValueError('expected P-256')
    sig=bytes.fromhex(packet['signature'])
    if len(sig)!=64:
        raise ValueError('expected 64 signature bytes')
    der=utils.encode_dss_signature(int.from_bytes(sig[:32],'big'),int.from_bytes(sig[32:],'big'))
    raw=b'YZ-MANIFEST-v1\n'+json.dumps(manifest,ensure_ascii=False,separators=(',',':')).encode()
    parsed.verify(der,raw,ec.ECDSA(hashes.SHA256()))
    return manifest

def locate(m,path):
    with Image.open(ROOT/path) as src:
        image=src.convert('RGBA')
    w,h=image.size
    assert (w,h)==(m['width'],m['height'])
    ref=iter(m['hashes'])
    changes=[]
    for y in range(0,h,32):
        for x in range(0,w,32):
            dx,dy=min(32,w-x),min(32,h-y)
            head=b'YZ01'+bytes.fromhex(m['id'])+pack('>6I',w,h,x,y,dx,dy)
            data=image.crop((x,y,x+dx,y+dy)).tobytes()
            if sha256(head+data).hexdigest()!=next(ref):
                changes.append(dict(x=x,y=y,w=dx,h=dy))
    assert next(ref,None) is None
    return changes

if __name__=='__main__':
    m=authenticate('record.json')
    print('PASS: P-256 signature and pinned SPKI digest')
    for path,record in [('issued.png','png'),('patch.png','patch'),('pixel.png','pixel')]:
        blocks=locate(m,path)
        assert blocks==json.loads((ROOT/(record+'.json')).read_bytes())['changed']
        print(path,len(blocks),'matching JSON coordinates')
    try:
        authenticate('edited-record.json')
    except InvalidSignature:
        print('PASS: altered author rejected')
    else:
        raise AssertionError('expected InvalidSignature')
