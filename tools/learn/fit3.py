# learn from positions that were changed at random and then played out, so life, cards and board get the credit they earn
import json,sys,glob,numpy as np,scipy.sparse as sp,time
import fit2 as F
from scipy.optimize import minimize
Q=[g for g in F.load(sorted(glob.glob('q?.jsonl')))]
qid={};[qid.setdefault(g['q'],len(qid)) for g in Q]
def build(Gs,first,gid):
    I=[];J=[];V=[];y=[];gi=[];tn=[];wt=[];k=0
    for g in Gs:
        for q,t in enumerate(g['T']):
            if t[0]<3 or (first and q>0): continue
            r=F.rowof(t,g);J+=r.keys();V+=r.values();I+=[k]*len(r);y.append(g['w']==t[1]);gi.append(gid(g));tn.append(t[0]);k+=1
    return I,J,V,np.array(y,float),np.array(gi),np.array(tn)
n=[0]
def cnt(g): n[0]+=1; return n[0]
A=build(Q,True,lambda g:qid[g['q']]);
ctr={'i':0}
B=[g for g in F.G];BI=build(B,False,lambda g:-1)
N=len(F.names);mk=lambda a:sp.csr_matrix((a[2],(a[0],a[1])),shape=(len(a[3]),N))
XA,yA,gA,tA=mk(A),A[3],A[4],A[5];XB,yB=mk(BI),BI[3];print('changed positions',XA.shape,'watched',XB.shape)
Gp=np.array(F.grp);lam0=dict(base=.3,cf=3.,card=100.,lead=6.,deck=6.,syn=100.,bl=8.);lam=np.array([lam0[g] for g in Gp])
def fit(X,y,lam,w0,sw=None):
    sw=np.ones(len(y)) if sw is None else sw
    def f(w):
        z=X@w;p=1/(1+np.exp(-z));d=w-w0;return (sw*(np.logaddexp(0,z)-y*z)).sum()+.5*(lam*d*d).sum(),X.T@(sw*(p-y))+lam*d
    return minimize(f,w0.copy(),jac=True,method='L-BFGS-B',options=dict(maxiter=300)).x
LL=lambda z,y:np.mean(np.logaddexp(0,z)-y*z)
te=gA%5==0;tr=~te
w1=fit(XB,yB,lam,np.zeros(N));print('watched only -> changed positions',round(LL(XA[te]@w1,yA[te]),4))
w2=fit(XA[tr],yA[tr],lam,np.zeros(N));print('changed only',round(LL(XA[te]@w2,yA[te]),4))
best=None
for b,c in ((.3,10),(.3,30),(.3,100),(1,60),(1,200),(3,300)):
    l=np.where(Gp=='base',b,np.where(Gp=='cf',c,np.where(Gp=='lead',c,c*4.)));w=fit(XA[tr],yA[tr],l,w1);e=LL(XA[te]@w,yA[te]);print('start from watched',b,c,round(e,4))
    if best is None or e<best[0]: best=(e,b,c,l)
w=fit(XA,yA,best[3],w1)

def causal(name,w):
    rows=[];z=XA@w;p=1/(1+np.exp(-z));k=0
    f=[]
    for g in Q:
        t=g['T'][0]
        if t[0]<3: f.append(None);continue
        P,O=(t[2],t[3]) if t[1]==1 else (t[3],t[2]);pw=lambda Z:sum(F.C[c.rstrip('-')]['cost'] for c in Z['b'])
        f.append((len(P['l']),len(O['l']),len(P['h']),len(O['h']),pw(P)/5,pw(O)/5))
    f=np.array([x for x in f if x is not None],float);assert len(f)==len(yA)
    m=te;gg=gA[m];u,inv=np.unique(gg,return_inverse=True);dm=lambda v:v-(np.bincount(inv,v)/np.bincount(inv))[inv]
    Y=dm(yA[m]);pp=dm(p[m]);X=np.column_stack([pp]+[dm(f[m][:,j]) for j in range(6)])
    s1=(pp@Y)/(pp@pp);b,*_=np.linalg.lstsq(X,Y,rcond=None);r=Y-X@b;C=np.linalg.inv(X.T@X)*r.var();print(f'{name:18s} predicted change of 10 points really was {10*s1:.1f}; left over per my life, their life, my card, their card, my 5 cost, their 5 cost:',' '.join(f'{100*v:+.1f}({100*2*np.sqrt(c):.1f})' for v,c in zip(b[1:],np.diag(C)[1:])))
wt=fit(XA[tr],yA[tr],best[3],w1)
causal('watched only',w1);causal('mixed',wt)
from sklearn.metrics import roc_auc_score as AU
wt=fit(XA[tr],yA[tr],best[3],w1);z=XA[te]@wt;print('auc',round(AU(yA[te],z),4));p=1/(1+np.exp(-z));q=np.digitize(p,np.arange(.1,1,.1));print([(round(float(p[q==i].mean()),2),round(float(yA[te][q==i].mean()),2)) for i in range(10)])
nm=list(F.names);cut=np.array([.025 if g=='syn' else .002 for g in Gp]);W={nm[i]:round(float(v),4) for i,v in enumerate(w) if abs(v)>=cut[i] and not nm[i].startswith('D:')}
# the average card in hand, for cards nobody has seen
from collections import Counter
avg=[]
for ph in range(3):
    c=Counter()
    for g in F.G[:6000]:
        for t in g['T']:
            if F.phase(t[0]//2+1 if t[0]<20 else 10)==ph:
                for s in t[2:]: c.update(s['h'])
    T=sum(c.values());avg.append(round(sum(v*(sum(W.get(f'h{ph}.{k}',0)*x for k,x in F.C[i]['f'].items())+W.get(f'h:{i}',0)) for i,v in c.items())/max(1,T),4))
print('average card',avg)
json.dump({'w':W,'info':{'games':len(F.G),'tests':len(yA),'avg':avg,'auc':round(float(AU(yA[te],z)),3)}},open('value.json','w'),separators=(',',':'))
