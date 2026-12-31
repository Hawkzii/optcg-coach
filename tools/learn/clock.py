# fit the deck clock on positions with cut decks, on top of the card values
import json,sys,numpy as np,fit2 as F
from scipy.optimize import minimize
D=json.load(open('value.json'));W={k:v for k,v in D['w'].items() if k[1:4]!='clk' and k not in('mdeck','odeck')}
Q=[g for g in F.load(['q3.jsonl','q4.jsonl'])]
KN=[0,1,2,3,4.5,6.5,9]
def hats(d,b):
    t=min(9,d/max(1,b or 1.6));o=np.zeros(6)
    for i in range(6):
        if KN[i]<=t<=KN[i+1]:
            f=(t-KN[i])/(KN[i+1]-KN[i]);o[i]+=1-f
            if i+1<6:o[i+1]+=f
            break
    return o
z=[];H=[];y=[];gi=[];st=[]
for g in Q:
    for q,t in enumerate(g['T'][:4]):
        r=F.rowof(t,g);N=None
        me,op=(0,1) if t[1]==1 else (1,0)
        z.append(r);H.append(np.concatenate([hats(t[2+me]['d'],g['u'][me]),hats(t[2+op]['d'],g['u'][op])]));y.append(g['w']==t[1]);gi.append(hash(g['q'])%5);st.append((q,t[2+me]['d'],g['u'][me]))
nm=list(F.names);z=np.array([sum(W.get(nm[i],0)*v for i,v in r.items()) for r in z]);H=np.array(H);y=np.array(y,float);gi=np.array(gi);print(len(y),'positions')
def fit(m):
    X=np.column_stack([np.ones(m.sum()),z[m],H[m]]);l=np.array([.1,0]+[.5]*12)
    def f(w):
        s=X@w;p=1/(1+np.exp(-s));return (np.logaddexp(0,s)-y[m]*s).sum()+.5*(l*w*w).sum(),X.T@(p-y[m])+l*w
    return minimize(f,np.r_[0,1,np.zeros(12)],jac=True,method='L-BFGS-B').x
w=fit(gi!=0);m=gi==0;s=np.column_stack([np.ones(m.sum()),z[m],H[m]])@w;L=lambda s:np.mean(np.logaddexp(0,s)-y[m]*s)
s0=np.column_stack([np.ones((gi!=0).sum()),z[gi!=0]]);print('no deck clock',round(L(z[m]),4),'with',round(L(s),4))
w=fit(gi>=0);print('scale',w[1].round(2),'mine by turns left',dict(zip(KN,w[2:8].round(2))),'theirs',dict(zip(KN,w[8:].round(2))))
# both sides say the same thing: use the average
sy=(w[2:8]-w[8:])/2;print('used',sy.round(2))
for i in range(6): W[f'mclk{i}']=round(float(sy[i]/w[1]),4);W[f'oclk{i}']=-W[f'mclk{i}']
D['w']=W;D['info']['deckTests']=len(y);json.dump(D,open('value.json','w'),separators=(',',':'))
