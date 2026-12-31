import json,glob,numpy as np,fit2 as F
role=json.load(open('live.json'))['role'];W=role['w'];G=[g for f in ('g1.jsonl','g2.jsonl') for g in F.load([f])]
z=[];p=[];y=[];rem=[]
for g in G:
    last=g['T'][-1][0]
    for t in g['T']:
        if t[0]<4: continue
        r=F.rowof(t[:4],g);nm=F.names;z.append(r);p.append((t[4]+1)/2);y.append(g['w']==t[1]);rem.append(last-t[0])
N=list(F.names);z=np.array([sum(W.get(N[i],0)*v for i,v in r.items())+role['b'] for r in z]);p=np.array(p);y=np.array(y,float);rem=np.array(rem)
print('turns left',np.percentile(rem,[25,50,75]),'cuts',role['q']);S=rem<=3;L=rem>=5;mid=(p>.25)&(p<.75)
for n,m in (('has to press',z<=role['q'][0]),('leans press',(z>role['q'][0])&(z<=role['q'][1])),('even',(z>role['q'][1])&(z<role['q'][2])),('leans wait',(z>=role['q'][2])&(z<role['q'][3])),('can wait',z>=role['q'][3])):
    a=m&mid&S;b=m&mid&L;e=lambda q:100*(y[q]-p[q]).mean();se=lambda q:200*np.sqrt(.25/max(1,q.sum()));print(f'{n:13s} short {e(a):+.1f} (+-{se(a):.0f}, {a.sum()}) long {e(b):+.1f} (+-{se(b):.0f}, {b.sum()})')
