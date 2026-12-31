# does the network's matrix work for net2.js. Frames: 4-byte length + json header, then float32 data
import sys,json,struct,numpy as np
from scipy.special import erf
d0=sys.argv[1];M=json.load(open(d0+'.json'));raw=np.fromfile(d0+'.bin',np.float32);T={k:raw[o:o+int(np.prod(s))].reshape(s) for k,(o,s) in M['t'].items()};C=M['config'];D=C['d'];H=C['heads'];hd=D//H
I=sys.stdin.buffer;O=sys.stdout.buffer
gelu=lambda x:(.5*x*(1+erf(x*np.float32(.70710678)))).astype(np.float32)
lin=lambda n,x:x@T[n+'.w']+T[n+'.b']
def norm(n,x):
    m=x.mean(-1,keepdims=True);v=x.var(-1,keepdims=True);return (x-m)/np.sqrt(v+1e-5)*T[n+'.weight']+T[n+'.bias']
def blocks(x,spans,ad):
    st=[];t=0
    while t<len(spans)//2: st.append((spans[2*t],spans[2*t+1]));t=spans[2*t+1]
    B=len(st);L=max(e-s for s,e in st);X=np.zeros((B,L,D),np.float32);mask=np.full((B,1,1,L),-1e9,np.float32)
    for b,(s,e) in enumerate(st): X[b,:e-s]=x[s:e];mask[b,...,:e-s]=0
    for l in range(C['layers']):
        p=f'blocks.{l}';m=ad[l][:,None] if ad else None;h=norm(p+'.norm1',X)
        if m is not None: h=h*(1+m[...,D:2*D])+m[...,:D]
        q,k,v=[a.reshape(B,L,H,hd).transpose(0,2,1,3) for a in np.split(lin(p+'.qkv',h),3,-1)]
        a=q@k.transpose(0,1,3,2)/np.float32(np.sqrt(hd))+mask;a-=a.max(-1,keepdims=True);a=np.exp(a);a/=a.sum(-1,keepdims=True)
        X=X+lin(p+'.out',(a@v).transpose(0,2,1,3).reshape(B,L,D));h=norm(p+'.norm2',X)
        if m is not None: h=h*(1+m[...,3*D:4*D])+m[...,2*D:3*D]
        X=X+lin(p+'.ff.layers.2',gelu(lin(p+'.ff.layers.0',h)))
    X=norm('norm',X);return np.concatenate([X[b,:e-s] for b,(s,e) in enumerate(st)])
def take(n): return np.frombuffer(I.read(4*n),np.float32)
while True:
    h=I.read(4)
    if len(h)<4: break
    J=json.loads(I.read(struct.unpack('<I',h)[0]));out=[]
    for r in J:
        if r.get('b'):
            x=take(r['n']).reshape(-1,D);ad=[take(n).reshape(-1,4*D) for n in r['ad']] if r['ad'] else None;out.append(blocks(x,r['b'],ad))
        else:
            x=take(r['n']).reshape(r['rows'],-1)
            for o in r['ops']: x=gelu(x) if o=='gelu' else lin(o,x)
            out.append(x)
    b=b''.join(np.ascontiguousarray(o,np.float32).tobytes() for o in out);O.write(struct.pack('<%dI'%(len(out)+1),len(out),*[o.size for o in out]));O.write(b);O.flush()
