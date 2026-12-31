# the network as teacher: its win estimate for every position, including changed ones, is the label
import json,sys,glob,numpy as np,scipy.sparse as sp,fit2 as F
from scipy.optimize import minimize
from sklearn.metrics import roc_auc_score as AU
D=json.load(open(sys.argv[1]));W=D['w'];KN=[0,1,2,3,4.5,6.5,9]
def hats(d,b):
    t=min(9,d/max(1,b or 1.6));o=np.zeros(6)
    for i in range(6):
        if KN[i]<=t<=KN[i+1]:
            f=(t-KN[i])/(KN[i+1]-KN[i]);o[i]+=1-f
            if i<5:o[i+1]+=f
            break
    return o
G=[g for f in sorted(glob.glob('g[1-9].jsonl')) for g in F.load([f])]
R=[];H=[];v=[];y=[];gi=[];ch=[]
for n,g in enumerate(G):
    for kind,rows in((0,g['T']),(1,g['P'])):
        for t in rows:
            if t[0]<3 or t[4] is None: continue
            me,op=t[1],3-t[1];r=F.rowof(t[:4],g);R.append({i:x for i,x in r.items() if F.names and i not in(F.names.get('mdeck'),F.names.get('odeck'))});H.append(hats(t[1+me]['d'],t[4+me])-hats(t[1+op]['d'],t[4+op]));v.append((t[4]+1)/2);y.append(g['w']==me);gi.append(n%5);ch.append(kind)
nm=list(F.names);N=len(nm);X=sp.csr_matrix(([x for r in R for x in r.values()],([k for k,r in enumerate(R) for _ in r],[i for r in R for i in r])),shape=(len(R),N));H=np.array(H);A=sp.hstack([X,sp.csr_matrix(H)]).tocsr()
v=np.clip(np.array(v),.005,.995);y=np.array(y,float);gi=np.array(gi);ch=np.array(ch);print(len(G),'games',len(v),'positions',int(ch.sum()),'changed')
w0=np.array([0 if (n.startswith('D:') or n in('mdeck','odeck')) else W.get(n,0) for n in nm]+[W[f'mclk{i}'] for i in range(6)])
gp=np.array(F.grp+['clk']*6);lam0=dict(base=.05,cf=.3,card=2.,lead=.5,deck=1e9,syn=3.,bl=1,clk=.3)
ll=lambda z,t:np.mean(np.logaddexp(0,z)-t*z);T0=ch==0
def fit(m,k):
    l=np.array([lam0[g] for g in gp])*k;B=A[m];t=v[m]
    f=lambda w:((np.logaddexp(0,B@w)-t*(B@w)).sum()+.5*(l*(w-w0)**2).sum(),B.T@(1/(1+np.exp(-(B@w)))-t)+l*(w-w0));return minimize(f,w0.copy(),jac=True,method='L-BFGS-B',options=dict(maxiter=400)).x
zn=np.log(v/(1-v));best=None;z0=A@w0
rmse=lambda z,m:np.sqrt(np.mean((1/(1+np.exp(-z[m]))-v[m])**2));wr=lambda z,m:np.mean((z[m]>0)==(y[m]>0))
print(f'REAL TURNS who won: network ll {ll(zn[T0],y[T0]):.3f} auc {AU(y[T0],zn[T0]):.3f} | coach now ll {ll(z0[T0],y[T0]):.3f} auc {AU(y[T0],z0[T0]):.3f} | gap to network now {rmse(z0,T0):.3f}, changed {rmse(z0,~T0):.3f}')
for k in(1,3,10,30):
    z=np.zeros(len(v))
    for f in range(5): m=gi!=f;z[~m]=A[~m]@fit(m,k)
    e=ll(z,v);print('strength',k,f'll {e:.4f} gap real {rmse(z,T0):.3f} changed {rmse(z,~T0):.3f} | who won ll {ll(z[T0],y[T0]):.3f} auc {AU(y[T0],z[T0]):.3f}')
    if best is None or e<best[0]: best=(e,k,z)
w=fit(gi>=0,best[1]);O={}
for n,x,g in zip(nm+[f'mclk{i}' for i in range(6)],w,gp):
    if n.startswith('D:') or n in('mdeck','odeck'): continue
    if abs(x)>=(.025 if g=='syn' else .003): O[n]=round(float(x),4)
for i in range(6): O[f'mclk{i}']=round(float(w[N+i]),4);O[f'oclk{i}']=-O[f'mclk{i}']
print('deck clock',[O[f'mclk{i}'] for i in range(6)])
avg=[]
from collections import Counter
for ph in range(3):
    c=Counter()
    for g in G:
        for t in g['T']:
            if F.phase(t[0]//2+1 if t[0]<20 else 10)==ph:
                for s in t[2:4]: c.update(s['h'])
    tot=sum(c.values());avg.append(round(sum(q*(sum(O.get(f'h{ph}.{k}',0)*x for k,x in F.C[i]['f'].items())+O.get(f'h:{i}',0)) for i,q in c.items())/max(1,tot),4))
D['w']=O;D['info'].update(avg=avg,teacher=len(G),teacherSpots=len(v));json.dump(D,open(sys.argv[2],'w'),separators=(',',':'));print('average card',avg)
