# who wins short games and who wins long ones from here? The gap is the role: + can wait, - has to press
import json,numpy as np,scipy.sparse as sp,fit2 as F
from scipy.optimize import minimize
Q=[g for g in F.load(['q1.jsonl','q2.jsonl'])];Vv=[g for i,g in enumerate(F.load(['v1.jsonl','v2.jsonl'])) if i%2==0]
I=[];J=[];V=[];y=[];gi=[];rem=[];k=0
for gn,g in enumerate(Q+Vv):
    last=g['T'][-1][0]
    for t in (g['T'][:2] if 'q' in g else g['T'][::2]):
        if t[0]<3: continue
        r=F.rowof(t,g);r={i:v for i,v in r.items() if F.grp[i] in('base','cf')}
        J+=r.keys();V+=r.values();I+=[k]*len(r);y.append(g['w']==t[1]);gi.append(hash(g.get('q',str(gn)))%5);rem.append(last-t[0]);k+=1
N=len(F.names);X=sp.csr_matrix((V,(I,J)),shape=(k,N));y=np.array(y,float);gi=np.array(gi);rem=np.array(rem);G=np.array(F.grp);keep=np.isin(G,['base','cf']);X=X[:,keep];nm=[n for n,b in zip(F.names,keep) if b];lam=np.where(G[keep]=='base',4.,20.)
print(k,'positions, turns left',np.percentile(rem,[25,50,75]))
def fit(m,w0=None,l=lam):
    w0=np.zeros(X.shape[1]) if w0 is None else w0;A=X[m];b=y[m]
    f=lambda w:((np.logaddexp(0,A@w)-b*(A@w)).sum()+.5*(l*(w-w0)**2).sum(),A.T@(1/(1+np.exp(-(A@w)))-b)+l*(w-w0));return minimize(f,w0.copy(),jac=True,method='L-BFGS-B',options=dict(maxiter=300)).x
S=rem<=3;L=rem>=6
def roles(tr):
    a=fit(tr);return fit(tr&L,a,lam*3)-fit(tr&S,a,lam*3)
d=roles(gi!=0);te=gi==0;z=X[te]@d;w=fit(gi!=0);p=1/(1+np.exp(-(X[te]@w)))
q=np.quantile(z,[0,.1,.25,.5,.75,.9,1]);print('role quantiles',q.round(2))
for a,b in zip(q[:-1],q[1:]):
    m=(z>=a)&(z<=b);s=m&S[te];l=m&L[te];print(f'{a:.2f}..{b:.2f}: judged {p[m].mean():.2f} | short games won-judged {100*(y[te][s]-p[s]).mean():+.1f} (n {s.sum()}) | long games won-judged {100*(y[te][l]-p[l]).mean():+.1f} (n {l.sum()})')
RUN2=1
zw=X@w;beta=np.polyfit(zw[~te],X[~te]@d,1);res=X[te]@d-np.polyval(beta,zw[te]);print("beta",beta,"left",res.std().round(2));qq=np.quantile(res,[0,.15,.4,.6,.85,1])
for a,b in zip(qq[:-1],qq[1:]):
    m=(res>=a)&(res<=b)&(p>.25)&(p<.75);s=m&S[te];l=m&L[te];print(f"{a:.2f}..{b:.2f}: judged {p[m].mean():.2f} | short {100*(y[te][s]-p[s]).mean():+.1f} ({s.sum()}) | long {100*(y[te][l]-p[l]).mean():+.1f} ({l.sum()})")
d=roles(gi>=0);print(sorted([(round(v,2),n) for v,n in zip(d,nm)])[:12],sorted([(round(v,2),n) for v,n in zip(d,nm)])[-12:])
w=fit(gi>=0);zw=X@w;beta=np.polyfit(zw,X@d,1);d2=d-beta[0]*w;R=X@d2-beta[1]
json.dump({'w':{n:round(float(v),3) for n,v in zip(nm,d2) if abs(v)>.01},'b':round(float(-beta[1]),3),'q':[round(float(x),2) for x in np.quantile(R,[.15,.3,.7,.85])]},open('role.json','w'));print(json.load(open('role.json'))['q'])
