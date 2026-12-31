# lessons from stronger play (self-play and human files), as small corrections to the current values
import json,sys,glob,numpy as np,scipy.sparse as sp,fit2 as F
from scipy.optimize import minimize
D=json.load(open(sys.argv[1]));W=D['w'];KN=[0,1,2,3,4.5,6.5,9]
def hats(d,b):
    t=min(9,d/max(1,b or 1.6));o=np.zeros(6)
    for i in range(6):
        if KN[i]<=t<=KN[i+1]:
            f=(t-KN[i])/(KN[i+1]-KN[i]);o[i]+=1-f
            if i<5:o[i+1]+=f
            break
    return o
clk=np.array([W[f'mclk{i}'] for i in range(6)])
S=[(g,1.) for f in sorted(glob.glob('s?.jsonl')) for g in F.load([f])]
for f in glob.glob('human*.json')+['mine.json']:
    j=json.load(open(f))
    for g in j['games']:
        bad=any(c and str(c).rstrip('-') not in F.C for t in g['T'] for z in t[2:4] for c in z['h']+z['b'])
        if not bad: S.append((g,{0:1,1:.7,2:1.5,3:3}[j.get('level',0)]))
R=[];z0=[];y=[];gi=[];wt=[]
for n,(g,q) in enumerate(S):
    dk={1:[],2:[]}
    for t in g['T']:
        dk[t[1]].append(t[1+t[1]]['d'])
        if t[0]<3: continue
        tt=[t[0],t[1]]+[{**z,'h':[c for c in z['h'] if c],'b':[c for c in z['b'] if c!='-'],'l':z['l']} for z in t[2:4]]
        r=F.rowof(tt,g);nm=list(F.names) if len(R)==0 or len(F.names)!=len(nm) else nm
        b=lambda o:(lambda d:(d[0]-d[-1])/(len(d)-1) if len(d)>1 else None)(dk[o][-5:]);me,op=t[1],3-t[1]
        z0.append(sum(W.get(nm[i],0)*v for i,v in r.items() if nm[i] not in('mdeck','odeck'))+clk@(hats(t[1+me]['d'],b(me))-hats(t[1+op]['d'],b(op))))
        R.append(r);y.append(g['w']==t[1]);gi.append(n%5);wt.append(q)
N=len(F.names);nm=list(F.names);G=np.array(F.grp);X=sp.csr_matrix(([v for r in R for v in r.values()],([k for k,r in enumerate(R) for _ in r],[i for r in R for i in r])),shape=(len(R),N));z0=np.array(z0);y=np.array(y,float);gi=np.array(gi);wt=np.array(wt)
print(len(S),'games',len(y),'positions; exam',sum(g['h'] for g,_ in S if g.get('h') is not None),'of',sum(g.get('h') is not None for g,_ in S))
base=dict(base=1,cf=2,lead=.6,deck=1e9,card=8,syn=8,bl=1)
def fit(m,k):
    l=np.array([base[g] for g in G])*k;A=X[m];b=y[m];q=wt[m];o=z0[m]
    f=lambda w:((q*(np.logaddexp(0,o+A@w)-b*(o+A@w))).sum()+.5*(l*w*w).sum(),A.T@(q*(1/(1+np.exp(-(o+A@w)))-b))+l*w);return minimize(f,np.zeros(N),jac=True,method='L-BFGS-B',options=dict(maxiter=300)).x
ll=lambda z,b:np.mean(np.logaddexp(0,z)-b*z)
print('current values on stronger play',round(ll(z0,y),4));best=None
for k in(5,15,40,120,400):
    e=0
    for f in range(5):
        m=gi!=f;e+=ll(z0[~m]+X[~m]@fit(m,k),y[~m])*(~m).sum()
    e/=len(y);print('correction strength',k,round(e,4))
    if best is None or e<best[0]: best=(e,k)
w=fit(gi>=0,best[1]);O=dict(W)
for n,v,g in zip(nm,w,G):
    if n in('mdeck','odeck') or n.startswith('D:'): continue
    a=O.get(n,0)+float(v)
    if n in O or abs(v)>=(.025 if g=='syn' else .004): O[n]=round(a,4)
D['w']=O;D['info']['self']=len(S);json.dump(D,open(sys.argv[2],'w'),separators=(',',':'))
print('biggest corrections',sorted([(round(float(v),2),n) for v,n in zip(w,nm)],key=lambda x:-abs(x[0]))[:14])
