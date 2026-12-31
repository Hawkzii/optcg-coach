import json,sys,glob,numpy as np,scipy.sparse as sp,time
from scipy.optimize import minimize
C=json.load(open('cards.json'));FN=list(next(iter(C.values()))['f']);FV={k:np.array([v['f'][f] for f in FN],float) for k,v in C.items()}
def load(fs):
    for f in fs:
        for l in open(f):
            try: yield json.loads(l)
            except Exception: pass
G=list(load(sorted(glob.glob('v?.jsonl'))));print(len(G),'games')
names={};grp=[]
def ix(n,g):
    i=names.get(n)
    if i is None: i=names[n]=len(names);grp.append(g)
    return i
LAM=dict(base=.3,cf=3.,card=float(sys.argv[1]) if len(sys.argv)>1 else 25.,lead=6.,deck=6.,syn=60.,bl=8.)
def phase(don): return 0 if don<=4 else 1 if don<=7 else 2
def rowof(t,g):
    n,o,a,b=t;P,Q=(a,b) if o==1 else (b,a);pl,ql=(g['A'],g['B']) if o==1 else (g['B'],g['A']);r={}
    def add(k,gr,v):
        i=ix(k,gr);r[i]=r.get(i,0)+v
    dn=lambda Z:Z['a']+Z['r'] if Z['a']>=0 else 0
    ph=phase(n//2+1 if n<20 else 10);add('one','base',1);add(f'ph{ph}','base',1);add('n','base',n/10)
    for s,Z,L,w in (('m',P,pl,1),('o',Q,ql,-1)):
        l=min(6,len(Z['l']));h=min(12,len(Z['h']));B=[x.rstrip('-') for x in Z['b']];nb=min(5,len(B))
        add(f'{s}life{l}','base',1);add(f'{s}hand{h}','base',1);add(f'{s}bd{nb}','base',1);add(f'{s}life*{ph}','base',l/5);add(f'{s}hand*{ph}','base',h/7);add(f'{s}deck','base',max(0,12-Z['d'])/12);add(f'{s}don','base',dn(Z)/10)
        pw=[C[c]['power'] for c in B];rest=[x.endswith('-') for x in Z['b']]
        add(f'{s}reach*{ph}','base',sum(p>=5 for p in pw)/3);add(f'{s}big*{ph}','base',sum(p>=7 for p in pw)/3);add(f'{s}rest','base',sum(rest)/3)
        # attackers against how little life the other side has
        O=Q if s=='m' else P;add(f'{s}press','base',(sum(p>=5 for p in pw)+1)/(1+len(O['l'])))
        ct=sum(C[c]['counter'] for c in Z['h']);add(f'{s}ctr/{min(4,len(Z["l"]))}','base',ct/6)
        bl=sum(C[c]['f']['blocker'] for c in B);add(f'{s}blk/{min(4,len(Z["l"]))}','base',bl/2)
        add('L:'+L[1],'lead',w)
        if L[0]>=0: add(f'D:{L[0]}','deck',w)
        for z,cs in (('h',Z['h']),('b',B),('s',[Z['s']] if Z['s'] else [])):
            for c in cs:
                f=FV[c]
                for k in np.nonzero(f)[0]: add(f'{z}{ph}.{FN[k]}','cf',w*f[k])
                add(f'{z}:{c}','card',w)
                add(f'{z}:{L[1]}|{c}','syn',w)
    return r
def build(Gs,grow=True):
    I=[];J=[];V=[];y=[];gi=[];ph=[];k=0;base=[]
    for q,g in enumerate(Gs):
        for t in g['T']:
            if t[0]<3: continue
            r=rowof(t,g);J+=r.keys();V+=r.values();I+=[k]*len(r);y.append(g['w']==t[1]);gi.append(q);ph.append(t[0]);k+=1
            base.append(None)
    return sp.csr_matrix((V,(I,J)),shape=(k,len(names))),np.array(y,float),np.array(gi),np.array(ph)
if __name__=='__main__':
    t0=time.time();X,y,gi,tn=build(G);te=gi%5==0;print(X.shape,round(time.time()-t0),'s');lam=np.array([LAM[g] for g in grp])
    def fit(X,y,lam):
        def f(w):
            z=X@w;p=1/(1+np.exp(-z));return np.logaddexp(0,z).sum()-y@z+.5*(lam*w*w).sum(),X.T@(p-y)+lam*w
        return minimize(f,np.zeros(X.shape[1]),jac=True,method='L-BFGS-B',options=dict(maxiter=400)).x
    def rep(n,z,y):
        from sklearn.metrics import roc_auc_score as A
        print(f'{n:34s} logloss {np.mean(np.logaddexp(0,z)-y*z):.4f} auc {A(y,z):.4f} right {np.mean((z>0)==y):.3f}')
    tr=~te;Gp=np.array(grp);import itertools
    best=None
    for card,syn in [(100,1e9),(100,100),(60,30),(150,60)]:
        l=lam.copy();l[Gp=='card']=card;l[Gp=='syn']=syn;w=fit(X[tr],y[tr],l);z=X[te]@w;rep(f'card {card} syn {syn}',z,y[te]);L=np.mean(np.logaddexp(0,z)-y[te]*z)
        if best is None or L<best[0]: best=(L,card,syn,w)
    w=best[3];cut=np.array([.025 if g=='syn' else .002 for g in grp]);w=np.where(np.abs(w)>=cut,w,0);z=X[te]@w;rep('as shipped',z,y[te]);p=1/(1+np.exp(-z));q=np.digitize(p,np.arange(.1,1,.1));print('says vs won',[(round(p[q==i].mean(),2),round(y[te][q==i].mean(),2)) for i in range(10)])
    for a,b in ((3,5),(6,8),(9,11),(12,40)):
        m=(tn[te]>=a)&(tn[te]<=b);rep(f'turns {a}-{b}',z[m],y[te][m])
    # GBM on the plain counts + this score: is something big being missed?
    from sklearn.ensemble import HistGradientBoostingClassifier as H
    B=np.isin(Gp,['base']);ztr=X[tr]@w;import numpy as _n
    n=list(names);out={n[i]:round(float(v),4) for i,v in enumerate(w) if abs(v)>=(.025 if '|' in n[i] else .002) and not n[i].startswith('D:')};json.dump({'w':out,'info':{'games':len(G),'logloss':float(best[0])}},open('value.json','w'),separators=(',',':'));print(len(out),'numbers')
    np.save('w.npy',w)
