#!/usr/bin/env python3
"""Erzeugt assets/figur.bin + figur.json (realistische, geskinnte Spielerfigur) aus den CC0-Daten von MakeHuman.
Aufruf:  python3 bake.py <makehuman>/makehuman/data <node_modules mit meshoptimizer> <Ausgabeordner>
Koordinaten: Meter, Boden y=0, Blick +Z, links = +X.  Siehe docs/ARCHITEKTUR.md."""
import numpy as np, json, sys, os, subprocess, tempfile
from collections import defaultdict
R, NM, OUT = sys.argv[1].rstrip('/') + '/', sys.argv[2], sys.argv[3]
rng = np.random.default_rng(5)

# ------------------------------------------------------------------ Laden
V=[];F=[];G=[];g=''
for l in open(R+'3dobjs/base.obj'):
    p=l.split()
    if not p: continue
    if p[0]=='v': V.append([float(x) for x in p[1:4]])
    elif p[0]=='g': g=p[1]
    elif p[0]=='f': F.append([int(q.split('/')[0])-1 for q in p[1:]]);G.append(g)
V=np.array(V);G=np.array(G);F=np.array(F)
def target(name):
    d=np.zeros_like(V)
    for l in open(R+'targets/'+name+'.target'):
        p=l.split()
        if len(p)==4 and p[0][0]!='#': d[int(p[0])]=[float(x) for x in p[1:]]
    return d
T=lambda n:target(n)
M='macrodetails/'
def body(eth, muscle=.45, child=.2, extra=()):
    b=V.copy()
    for e,w in eth.items():
        b+=T(f'{M}{e}-male-young')*w*(1-child)+T(f'{M}{e}-male-child')*w*child
    b+=(T(M+'universal-male-young-averagemuscle-averageweight')*(1-muscle)+T(M+'universal-male-young-maxmuscle-averageweight')*muscle)*(1-child)
    b+=T(M+'universal-male-child-averagemuscle-averageweight')*child
    for n,w in extra: b+=T(n)*w
    return b
SHAPE=dict(muscle=.45,child=.16)
VAR=[body({'caucasian':1},**SHAPE),
     body({'caucasian':1},**SHAPE,extra=[('head/head-rectangular',.6),('nose/nose-hump-incr',.5),('nose/nose-scale-horiz-incr',.3),('chin/chin-width-incr',.4) if os.path.exists(R+'targets/chin/chin-width-incr.target') else ('head/head-square',.2)]),
     body({'african':1},**SHAPE),
     body({'caucasian':.5,'asian':.5},**SHAPE,extra=[('head/head-oval',.5)])]
gv=defaultdict(set)
for f,gg in zip(F,G): gv[gg].update(f)
def J(b,n): return b[list(gv['joint-'+n])].mean(0)
# Alle Varianten teilen den Körper von Variante 0, nur Kopf und Hals unterscheiden sich
B0=VAR[0]; ny=J(B0,'neck')[1]
for k in range(1,len(VAR)):
    d=VAR[k]-B0; w=np.clip((B0[:,1]-(ny-.1))/1.0,0,1)[:,None]
    d-= (J(VAR[k],'head')-J(B0,'head')); VAR[k]=B0+d*w
ground=B0[list(gv['body'])][:,1].min(); top=B0[list(gv['body'])][:,1].max()
S=1.80/(top-ground)
z0=J(B0,'l-upper-leg')[2]
def norm(b): b=b.copy(); b[:,1]-=ground; b[:,2]-=z0; return b*S
VAR=[norm(b) for b in VAR]; B0=VAR[0]

# ------------------------------------------------------------------ Skelett (Gelenke) und Gewichte
names=['pelvis','spine','chest','neck','head']+[a+s for s in 'LR' for a in ('clav','uarm','farm','twist','hand','fing','tip','thumb','thigh','shin','foot','toe')]
BI={n:i for i,n in enumerate(names)}
jj=lambda n:J(B0,n)
joints={'pelvis':(jj('l-upper-leg')+jj('r-upper-leg'))/2,'spine':jj('spine-3'),'chest':jj('spine-2'),'neck':jj('neck'),'head':jj('head'),'headTop':jj('head-2'),'eyeL':jj('l-eye')}
for s,c in (('L','l'),('R','r')):
    joints.update({'clav'+s:jj(c+'-clavicle'),'uarm'+s:jj(c+'-shoulder'),'farm'+s:jj(c+'-elbow'),'hand'+s:jj(c+'-hand'),'fing'+s:(jj(c+'-finger-3-1')+jj(c+'-finger-4-1'))/2,'tip'+s:(jj(c+'-finger-3-2')+jj(c+'-finger-4-2'))/2,'tipEnd'+s:jj(c+'-finger-3-4'),'thumb'+s:jj(c+'-finger-1-2'),'thumbEnd'+s:jj(c+'-finger-1-4'),'index'+s:jj(c+'-finger-2-1'),'pinky'+s:jj(c+'-finger-5-1'),
      'thigh'+s:jj(c+'-upper-leg'),'shin'+s:jj(c+'-knee'),'foot'+s:jj(c+'-ankle'),'toe'+s:jj(c+'-foot-1'),'toeEnd'+s:jj(c+'-foot-2')})
def bmap(n):
    s='';
    if n[-2:] in('.L','.R'): s=n[-1]; n=n[:-2]
    m=None
    if n in('root','pelvis'): m='pelvis'
    elif n in('spine05','spine04'): m='pelvis' if n=='spine05' else 'spine'
    elif n=='spine03': m='spine'
    elif n in('spine02','spine01','breast'): m='chest'
    elif n in('neck01',): m='neck'
    elif n in('neck02','neck03'): m='neck'
    elif n in('clavicle',): m='clav'+s
    elif n=='shoulder01': m='clav'+s
    elif n.startswith('upperarm'): m='uarm'+s
    elif n=='lowerarm01': m='farm'+s
    elif n=='lowerarm02': m='twist'+s
    elif n=='wrist' or n.startswith('metacarpal'): m='hand'+s
    elif n.startswith('finger1'): m='thumb'+s if n!='finger1-1' else 'hand'+s
    elif n.startswith('finger'): m=('fing' if n.endswith('-1') else 'tip')+s
    elif n.startswith('upperleg'): m='thigh'+s
    elif n.startswith('lowerleg'): m='shin'+s
    elif n=='foot': m='foot'+s
    elif n.startswith('toe'): m='toe'+s
    else: m='head'
    return BI[m]
W=np.zeros((len(V),len(names)))
for n,l in json.load(open(R+'rigs/default_weights.mhw'))['weights'].items():
    b=bmap(n)
    for i,w in l: W[int(i),b]+=w
print('ohne Gewicht:',(W.sum(1)==0).sum())
W[W.sum(1)==0,BI['head']]=1; W/=W.sum(1,keepdims=True)

# ------------------------------------------------------------------ Netz-Werkzeuge: Netz = dict(p:[Varianten,n,3], w:[n,b], a:{Name:[n,k]}, f:[m,3])
def part(sel):
    q=F[sel]; ids=np.unique(q); inv=-np.ones(len(V),int); inv[ids]=np.arange(len(ids)); q=inv[q]
    return dict(p=np.stack([b[ids] for b in VAR]),w=W[ids],a={},f=np.concatenate([q[:,[0,1,2]],q[:,[0,2,3]]]),q=q)
def subdiv(m):
    f=m['f']; e=np.sort(np.concatenate([f[:,[0,1]],f[:,[1,2]],f[:,[2,0]]]),1); u,inv=np.unique(e,axis=0,return_inverse=True); inv=inv.reshape(-1); n=m['p'].shape[1]; k=len(f)
    mid=lambda x:(x[...,u[:,0],:]+x[...,u[:,1],:])/2
    a,b,c=inv[:k]+n,inv[k:2*k]+n,inv[2*k:]+n
    nf=np.concatenate([np.stack([f[:,0],a,c],1),np.stack([a,f[:,1],b],1),np.stack([c,b,f[:,2]],1),np.stack([a,b,c],1)])
    return dict(p=np.concatenate([m['p'],mid(m['p'])],1),w=np.concatenate([m['w'],mid(m['w'])]),a={k2:np.concatenate([x,mid(x)]) for k2,x in m['a'].items()},f=nf)
def adj(m):
    f=m['f']; e=np.concatenate([f[:,[0,1]],f[:,[1,2]],f[:,[2,0]]]); e=np.concatenate([e,e[:,::-1]]); return np.unique(e,axis=0)
def smooth(m,it,lam=.5,mask=None,keep=None):
    e=adj(m); n=m['p'].shape[1]; deg=np.bincount(e[:,0],minlength=n)[:,None]
    f=m['f']; ed=np.sort(np.concatenate([f[:,[0,1]],f[:,[1,2]],f[:,[2,0]]]),1); u,c=np.unique(ed,axis=0,return_counts=True); bd=np.zeros(n,bool); bd[u[c==1].reshape(-1)]=True
    mk=np.ones(n) if mask is None else mask.copy(); mk[bd]=0
    for _ in range(it):
        for v in range(len(m['p'])):
            s=np.zeros((n,3)); np.add.at(s,e[:,0],m['p'][v][e[:,1]]); m['p'][v]+=(s/np.maximum(deg,1)-m['p'][v])*lam*mk[:,None]
def edge(m,it=8,lam=.5):
    """glättet offene Ränder (Säume)"""
    f=m['f']; ed=np.sort(np.concatenate([f[:,[0,1]],f[:,[1,2]],f[:,[2,0]]]),1); u,c=np.unique(ed,axis=0,return_counts=True); u=u[c==1]; e=np.concatenate([u,u[:,::-1]]); n=m['p'].shape[1]; deg=np.bincount(e[:,0],minlength=n)[:,None]; on=(deg[:,0]>0)[:,None]
    for _ in range(it):
        for v in range(len(m['p'])):
            s=np.zeros((n,3)); np.add.at(s,e[:,0],m['p'][v][e[:,1]]); m['p'][v]+=(s/np.maximum(deg,1)-m['p'][v])*lam*on
def normals(p,f):
    fn=np.cross(p[f[:,1]]-p[f[:,0]],p[f[:,2]]-p[f[:,0]]); n=np.zeros_like(p)
    for k in range(3): np.add.at(n,f[:,k],fn)
    return n/np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-12)
def offset(m,d):
    for v in range(len(m['p'])): m['p'][v]+=normals(m['p'][v],m['f'])*np.asarray(d).reshape(-1,1)
def clip(m,val):
    """behält val>0, schneidet Dreiecke sauber an val=0"""
    f=m['f']; P=[m['p']];Ws=[m['w']];A={k:[x] for k,x in m['a'].items()}; n=m['p'].shape[1]; nf=[]; cache={}; ed=[]
    def cut(i,j):
        k=(min(i,j),max(i,j))
        if k not in cache: cache[k]=n+len(ed); ed.append(k)
        return cache[k]
    for t in f:
        s=[val[i]>0 for i in t]; c=sum(s)
        if c==3: nf.append(t)
        elif c==1:
            k=s.index(True); a,b,d=t[k],t[(k+1)%3],t[(k+2)%3]; nf.append([a,cut(a,b),cut(a,d)])
        elif c==2:
            k=s.index(False); a,b,d=t[k],t[(k+1)%3],t[(k+2)%3]; x,y=cut(a,b),cut(a,d); nf.append([x,b,d]); nf.append([x,d,y])
    if ed:
        ed=np.array(ed); t=(val[ed[:,0]]/(val[ed[:,0]]-val[ed[:,1]]))[:,None]; mix=lambda x:x[...,ed[:,0],:]*(1-t)+x[...,ed[:,1],:]*t
        r=dict(p=np.concatenate([m['p'],mix(m['p'])],1),w=np.concatenate([m['w'],mix(m['w'])]),a={k:np.concatenate([x,mix(x)]) for k,x in m['a'].items()},f=np.array(nf))
    else: r=dict(p=m['p'],w=m['w'],a=m['a'],f=np.array(nf))
    return compact(r)
def compact(m):
    ids,f=np.unique(m['f'],return_inverse=True); return dict(p=m['p'][:,ids],w=m['w'][ids],a={k:x[ids] for k,x in m['a'].items()},f=f.reshape(-1,3))
def along(p,a,b): d=b-a; return ((p-a)@d)/(d@d)
def seg_axis(p,a,b):
    t=along(p,a,b); return p-(a+np.outer(t,b-a)),t
sm=lambda x,a,b:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))

wsum=lambda m,ns:m['w'][:,[BI[n] for n in ns]].sum(1)
ARM=lambda s:['clav'+s,'uarm'+s,'farm'+s,'twist'+s,'hand'+s,'fing'+s,'tip'+s,'thumb'+s]
j=joints
def arm_t(m,i=0):
    """Lage entlang des Arms: 0 Schulter, 1 Ellbogen, 2 Handgelenk; -1 außerhalb"""
    p=m['p'][i]; out=np.full(len(p),-1.); aw=wsum(m,[n for q in 'LR' for n in ARM(q)[1:]])
    for s in 'LR':
        sg=1 if s=='L' else -1; on=(p[:,0]*sg>0)&(aw>.45)
        a=along(p,j['uarm'+s],j['farm'+s]); b=along(p,j['farm'+s],j['hand'+s])
        out[on]=np.where(b[on]>0,1+b[on],a[on])
    return out
def leg_t(m,i=0):
    p=m['p'][i]; out=np.zeros(len(p))
    for s in 'LR':
        on=p[:,0]*(1 if s=='L' else -1)>=0
        out[on]=(j['thigh'+s][1]-p[on,1])/(j['thigh'+s][1]-j['shin'+s][1])
        b=(j['shin'+s][1]-p[:,1])/(j['shin'+s][1]-j['foot'+s][1]); k=on&(out>1); out[k]=1+b[k]
    return out

tights=part(G=='helper-tights'); skin0=part(G=='body')
hipY=j['pelvis'][1]; armY=j['uarmL'][1]-.13
noise=lambda p,f,s:sum(np.sin(p@(np.random.default_rng(s+k).normal(size=3)*f)+k*1.7) for k in range(5))/5

def trunk_axis(p): return np.stack([np.zeros(len(p)),p[:,1],np.full(len(p),j['chest'][2]-.005)],1)
def jersey(sleeve_end):
    m=subdiv(tights); m['a']['arm']=arm_t(m)[:,None]; at=m['a']['arm'][:,0]; p=m['p'][0]
    # Hüfthöhe bis Hals, Arme bis zum Ärmelende
    hem=hipY+.0
    f=np.where(at>=0,(sleeve_end-at)*.28,p[:,1]-hem); m=clip(m,f)
    p=m['p'][0]; at=m['a']['arm'][:,0]
    neck=j['neck']; f=np.maximum(np.hypot(p[:,0],(p[:,2]-(neck[2]-.012))*.95)-.090,(neck[1]-.074+.02*sm(.02-p[:,2],0,.05))-p[:,1]); f=np.minimum(f,neck[1]-.005-p[:,1]); m=clip(m,f); edge(m,6)
    smooth(m,5,.5); p=m['p'][0]; at=arm_t(m); arm=np.clip(at,0,3)
    y=p[:,1]; drop=sm(armY+.05-y,0,.35)
    d=.007+.012*drop+np.where(at>=0,.006+.013*np.minimum(arm,1),0)
    offset(m,d); smooth(m,3,.5)
    # Trikot fällt gerade von der Brust
    ax=trunk_axis(m['p'][0]); v=m['p'][0]-ax; th=np.arctan2(v[:,2],v[:,0]); r=np.hypot(v[:,0],v[:,2]); at=arm_t(m); tr=(at<0)
    band=tr&(np.abs(m['p'][0][:,1]-armY)<.05); bins=((th+np.pi)/(2*np.pi)*24).astype(int)%24
    prof=np.array([r[band&(bins==k)].max() if (band&(bins==k)).any() else np.nan for k in range(24)]); ok=~np.isnan(prof); prof=np.interp(np.arange(24),np.arange(24)[ok],prof[ok],period=24); prof=(np.roll(prof,1)+prof*2+np.roll(prof,-1))/4
    t=(th+np.pi)/(2*np.pi)*24-.5; pr=np.interp(t,np.arange(24),prof,period=24)
    low=sm(armY+.02-m['p'][0][:,1],0,.12)*tr; want=np.maximum(r,pr*(.985-.03*sm(armY-m['p'][0][:,1],0,.3))); 
    k=1+(want/np.maximum(r,1e-3)-1)*low; dv=np.stack([v[:,0]*(k-1),0*k,v[:,2]*(k-1)],1); m['p']+=dv
    smooth(m,4,.5)
    # Saum über die Hose ziehen
    p=m['p'][0]; lo=sm(hipY+.10-p[:,1],0,.10)*(arm_t(m)<0); m['p'][0][:,1]-=.055*lo; m['p'][0][:,0]*=1+.075*lo; m['p'][0][:,2]*=1+.09*lo
    w=m['w']; th=w[:,[BI['thighL'],BI['thighR']]].sum(1); w[:,BI['pelvis']]+=th*.65; w[:,BI['thighL']]*=.35; w[:,BI['thighR']]*=.35
    edge(m,14); smooth(m,2,.5)
    for v2 in range(1,len(m['p'])): m['p'][v2]=m['p'][0]
    p=m['p'][0]; nn=normals(p,m['f']); tr=(arm_t(m)<0)
    fold=noise(p*[1,.45,1],38,3)*.0035*sm(armY-p[:,1],0,.2)*tr+noise(p,46,9)*.0022
    m['p']+=(nn*fold[:,None])
    return m
def shorts(end):
    m=subdiv(tights); lt=leg_t(m); p=m['p'][0]; at=arm_t(m)
    m=clip(m,np.where(at>=0,-1.,np.minimum(hipY+.13-p[:,1],(end-lt)*.45)))
    smooth(m,6,.5); lt=leg_t(m); p=m['p'][0]
    d=.006+.032*sm(lt,-.1,.5) if end<1 else .012+.012*sm(lt,-.1,.4)
    offset(m,d); 
    smooth(m,3,.5); edge(m,14); smooth(m,1,.5)
    # Beine nicht ineinander
    p=m['p'][0]; lt=leg_t(m)
    if end<1:
        for s in (1,-1):
            on=(p[:,0]*s>0)&(lt>.12); m['p'][:,on,0]=np.where(m['p'][:,on,0]*s<.006,.006*s,m['p'][:,on,0])
    p=m['p'][0]; nn=normals(p,m['f']); m['p']+=(nn*(noise(p*[1,.5,1],34,21)*.004*sm(lt,-.2,.3))[:,None])
    for v2 in range(1,len(m['p'])): m['p'][v2]=m['p'][0]
    return m
def socks():
    m=subdiv(tights); lt=leg_t(m); m=clip(m,np.where(arm_t(m)>=0,-1.,np.minimum(lt-1.22,2.05-lt)*.4)); edge(m,8); offset(m,.0045); return m
def shoes():
    m=subdiv(tights); lt=leg_t(m); m=clip(m,np.where(arm_t(m)>=0,-1.,(.074+.026*sm(m['p'][0][:,2],.03,.085)-m['p'][0][:,1]))); edge(m,8); smooth(m,6,.5); p=m['p'][0]
    offset(m,.0100+.002*sm(.05-p[:,1],0,.03)); m['p'][...,1]=np.maximum(m['p'][...,1],.0)
    p=m['p'][0]; low=p[:,1]<.026; nn=normals(p,m['f']); nn[:,1]=0; m['p']+=(nn*(low*.004)[:,None]); m['p'][:,p[:,1]<.012,1]=0
    m['a']['sole']=sm(.030-m['p'][0][:,1],0,.006)[:,None]; return m
earw=np.zeros(len(V))
for n in os.listdir(R+'targets/ears'):
    if n.endswith('.target') and 'scale' in n: earw=np.maximum(earw,np.linalg.norm(target('ears/'+n[:-7]),axis=1))
earw/=earw.max()
lip=np.zeros(len(V))
for n in ('mouth/mouth-lowerlip-volume-incr','mouth/mouth-upperlip-volume-incr'): d=np.linalg.norm(target(n),axis=1); lip=np.maximum(lip,d/d.max())

def skin(hide):
    m=part(G=='body'); ids=np.unique(F[G=='body']); m['a']['lip']=lip[ids][:,None]; m['a']['ear']=earw[ids][:,None]
    at=arm_t(m); lt=leg_t(m); p=m['p'][0]; neck=j['neck']
    head=p[:,1]-(neck[1]-.055)+.35*(p[:,2]-neck[2]); arm=np.where(at>=0,(at-hide['arm'])*.28,-1); leg=np.where((at<0)&(lt>.1),np.minimum(lt-hide['leg'],1.30-lt)*.4,-1) if hide['leg'] else np.full(len(p),-1.)
    m=clip(m,np.where(at>=0,arm,np.where(p[:,1]>1.2,head,leg)))
    return m
def scalp(style):
    sel=(G=='body'); m=part(sel); ids=np.unique(F[sel]); m['a']['ear']=earw[ids][:,None]
    hc=(j['head']+j['headTop'])/2; hc=hc+[0,-.005,.0]; p=m['p'][0]; m=clip(m,p[:,1]-(j['head'][1]-.05)); m=subdiv(m)
    q=m['p'][0]-hc; r=np.linalg.norm(q,axis=1); ph=np.abs(np.degrees(np.arctan2(q[:,0],q[:,2]))) # 0 vorn, 180 hinten
    line=np.interp(ph,[0,28,48,62,74,84,100,118,150,180],[.047,.048,.040,.012,-.030,-.036,-.012,-.040,-.066,-.074])
    f=(q[:,1]-line)-np.maximum(0,m['a']['ear'][:,0]-.45)*.07; f=np.where((q[:,2]>.0)&(np.abs(q[:,0])<.05)&(q[:,1]<.03),-1,f); f=np.where(r<.06,-1,f)
    m['a']['f']=f[:,None]; m['a']['az']=(np.arctan2(q[:,0],q[:,2])/(2*np.pi)+.5)[:,None]; m['a']['up']=q
    m=clip(m,f)
    # nur größte Zusammenhangskomponente
    e=adj(m); n=m['p'].shape[1]; lab=np.arange(n)
    for _ in range(200):
        l2=lab.copy(); np.minimum.at(l2,e[:,0],lab[e[:,1]])
        if (l2==lab).all(): break
        lab=l2
    c=np.bincount(lab,minlength=n); m['f']=m['f'][lab[m['f'][:,0]]==c.argmax()]; m=compact(m)
    q=m['a']['up']; f=m['a']['f'][:,0]; top=sm(q[:,1],.02,.085); fr=sm(q[:,2],-.02,.09)
    if style==0: h=.005+.020*top+.014*top*fr
    elif style==1: h=.003+.006*top
    else: h=.008+.020*top+.010*sm(-q[:,2],0,.08)
    h=h*sm(f,-.002,.022)+.0015
    smooth(m,4,.4); offset(m,h); p=m['p'][0]; nn=normals(p,m['f'])
    if style!=1:
        m['p']+=nn[None]*(noise(q*[1.6,.6,.6],95,40+style)*.0045*sm(f,.005,.03)*(top+.35))[None,:,None]
    return m
def eyes():
    m=part((G=='helper-l-eye')|(G=='helper-r-eye')); p=m['p'][0]
    m['a']['e']=np.zeros((p.shape[0],2))
    for s in (1,-1):
        on=p[:,0]*s>0; c=(p[on].min(0)+p[on].max(0))/2; r=(p[on].max(0)-p[on].min(0))[0]/2; m['a']['e'][on]=(p[on]-c)[:,:2]/r
    return m

# ------------------------------------------------------------------ UV-Bereiche (Atlas siehe js/kit.js)
def uv_cloth(m,kind):
    p=m['p'][0]; f=m['f']
    if kind=='jersey':
        at=arm_t(m); isarm=(at[f]>.12).all(1); fc=p[f].mean(1); nn=np.cross(p[f[:,1]]-p[f[:,0]],p[f[:,2]]-p[f[:,0]]); front=nn[:,2]>0
        parts=[]
        for cls in (0,1,2):
            sel=np.where(isarm,2,np.where(front,0,1))==cls; mm=compact(dict(p=m['p'],w=m['w'],a=m['a'],f=f[sel])); q=mm['p'][0]
            if cls<2:
                u=np.clip(q[:,0]/.62+.5,0,1); v=(q[:,1]-(hipY-.02))/.62
                if cls==1: u=1-u
                uv=np.stack([.5*cls+.5*(.01+.98*u),.5+.5*(.01+.98*np.clip(v,0,1))],1)
            else:
                uv=np.zeros((len(q),2)); 
                for s in 'LR':
                    on=q[:,0]*(1 if s=='L' else -1)>0; o,t=seg_axis(q[on],j['uarm'+s],j['farm'+s]); a2=arm_t(mm)[on]; ang=np.arctan2(o[:,2],o[:,1])
                    uv[on]=np.stack([.5*(.02+.96*np.abs(ang)/np.pi),.25+.25*(.98-.96*np.clip(a2/2.05,0,1))],1)
            mm['uv']=uv; parts.append(mm)
        return merge(parts)
    if kind=='shorts':
        lt=leg_t(m); out=np.zeros((len(p),2))
        for s in 'LR':
            on=p[:,0]*(1 if s=='L' else -1)>=0; c=j['thigh'+s]; ang=np.arctan2(p[on,2]-c[2],(p[on,0]-c[0]*.6)*(1 if s=='L' else -1)); out[on]=np.stack([.5+.5*(.02+.96*(np.abs(ang)/np.pi)),.25+.25*(.98-.96*np.clip((hipY+.14-p[on,1])/1.0,0,1))],1)
        m['uv']=out
    if kind=='socks':
        out=np.zeros((len(p),2)); lt=leg_t(m)
        for s in 'LR':
            on=p[:,0]*(1 if s=='L' else -1)>=0; o,_=seg_axis(p[on],j['shin'+s],j['foot'+s]); ang=np.arctan2(o[:,2],o[:,0]); out[on]=np.stack([.25*(.03+.94*np.abs(ang)/np.pi),.25*(.97-.94*np.clip((lt[on]-1.2)/.85,0,1))],1)
        m['uv']=out
    if kind=='shoes':
        z=(p[:,2]+.10)/.34; m['uv']=np.stack([.25+.5*(.02+.96*np.clip(z,0,1)),.25*(.03+.94*np.clip(p[:,1]/.13,0,1))],1); m['uv'][m['a']['sole'][:,0]>.5,1]*=1
    if kind=='eyes': m['uv']=np.stack([.875+m['a']['e'][:,0]*.115,.125+m['a']['e'][:,1]*.115],1)
    return m
def merge(ps):
    n=0;fs=[]
    for m in ps: fs.append(m['f']+n); n+=m['p'].shape[1]
    ks=set.intersection(*[set(m['a']) for m in ps]); r=dict(p=np.concatenate([m['p'] for m in ps],1),w=np.concatenate([m['w'] for m in ps]),a={k:np.concatenate([m['a'][k] for m in ps]) for k in ks},f=np.concatenate(fs))
    if all('uv' in m for m in ps): r['uv']=np.concatenate([m['uv'] for m in ps])
    if all('n' in m for m in ps): r['n']=np.concatenate([m['n'] for m in ps],1)
    return r
def withN(m):
    # Normalen über Dopplungen (UV-Nähte) hinweg
    ns=[]
    for v in range(len(m['p'])):
        p=m['p'][v]; key=np.round(m['p'][0]*1e5).astype(np.int64); _,inv=np.unique(key,axis=0,return_inverse=True); inv=inv.reshape(-1); f=m['f']; fn=np.cross(p[f[:,1]]-p[f[:,0]],p[f[:,2]]-p[f[:,0]]); n=np.zeros((inv.max()+1,3))
        for k in range(3): np.add.at(n,inv[f[:,k]],fn)
        n=n[inv]; ns.append(n/np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-12))
    m['n']=np.stack(ns); return m
def uv_skin(m):
    """Kopf: Zylinderabwicklung (Gesicht mittig, gespiegelt nicht nötig), Körper: eigener Streifen"""
    p=m['p'][0]; hc=(j['head']+j['headTop'])/2; q=p-hc; head=p[:,1]>j['neck'][1]-.08
    # Gesicht frontal, damit Brauen/Lippen/Bart genau sitzen
    m['uv']=np.where(head[:,None],np.stack([.5+q[:,0]/.26*.5+0*q[:,2],np.clip(.62+q[:,1]/.30*.5,0,1)],1),np.stack([p[:,0]*1.3%1,np.full(len(p),.02)],1)); return m

outfits={}
for name,sl,sh in (('feld',.62,.62),('lang',1.94,1.93)):
    cl=[withN(uv_cloth(jersey(sl),'jersey')),withN(uv_cloth(shorts(sh),'shorts')),withN(uv_cloth(shoes(),'shoes')),withN(uv_cloth(eyes(),'eyes'))]
    if name=='feld': cl.append(withN(uv_cloth(socks(),'socks')))
    sk=withN(uv_skin(skin(dict(arm=sl-.16,leg=sh-.14 if name=='feld' else None))))
    outfits[name]=dict(cloth=merge(cl),clothparts=cl,skin=sk)
hairs=[]
for st in range(3):
    h=withN(scalp(st)); h['uv']=np.concatenate([h['a']['az']*3,np.clip(h['a']['f']/.16,0,1)],1); hairs.append(h)

# ------------------------------------------------------------------ Umgebungsverdeckung (AO)
import trimesh
from trimesh.ray.ray_pyembree import RayMeshIntersector
d=rng.normal(size=(64,3)); d/=np.linalg.norm(d,axis=1,keepdims=True)
def ao(m,full):
    tm=trimesh.Trimesh(full['p'][0],full['f'],process=False); ri=RayMeshIntersector(tm); p=m['p'][0]; n=m['n'][0]; acc=np.zeros(len(p)); tot=np.zeros(len(p))
    for k in range(64):
        c=n@d[k]; on=c>.05; o=p[on]+n[on]*.004+d[k]*.002; loc,ir,_=ri.intersects_location(o,np.repeat(d[k][None],on.sum(),0),multiple_hits=False) if on.any() else (np.zeros((0,3)),np.zeros(0,int),0)
        vis=np.ones(on.sum())
        if len(ir): dist=np.linalg.norm(loc-o[ir],axis=1); vis[ir]=np.clip(dist/.35,0,1)
        acc[on]+=vis*c[on]; tot[on]+=c[on]
    return acc/np.maximum(tot,1e-6)
fullO={k:merge([dict(p=o['cloth']['p'],w=o['cloth']['w'],a={},f=o['cloth']['f']),dict(p=o['skin']['p'],w=o['skin']['w'],a={},f=o['skin']['f'])]) for k,o in outfits.items()}
for k,o in outfits.items(): 
    for c in ('cloth','skin'): o[c]['ao']=ao(o[c],fullO[k])
# Haaransatz: Kopfhaut dunkelt weich ab (Übergang wie beim Kurzhaarschnitt)
for o in outfits.values():
    m=o['skin']; hc=(j['head']+j['headTop'])/2+[0,-.005,.0]; q=m['p'][0]-hc; ph=np.abs(np.degrees(np.arctan2(q[:,0],q[:,2])))
    line=np.interp(ph,[0,28,48,62,74,84,100,118,150,180],[.050,.050,.044,.016,-.030,-.040,-.034,-.052,-.076,-.084]); f=q[:,1]-line; r=np.linalg.norm(q[:,[0,2]],axis=1)
    ear=np.zeros(len(ph)) if 'ear' not in m['a'] else m['a']['ear'][:,0]
    o['skin']['fade']=np.where((q[:,1]>-.13)&(np.linalg.norm(q,axis=1)<.17),sm(f,-.026,.012),0)*np.where(ph<50,.6,1)*(1-sm(ear,.35,.6)); m['ao']=m['ao']*(1-.80*o['skin']['fade'])-.45*o['skin']['fade']; m['ao']=np.clip(m['ao'],-.5,1)
for h in hairs: h['ao']=np.clip(.65+h['a']['up'][:,1]*4,.55,1)

# ------------------------------------------------------------------ Vereinfachen (meshoptimizer) + Schreiben
def simplify(m,ratio,wn=.35,wuv=.6):
    if ratio>=1: return m['f']
    with tempfile.TemporaryDirectory() as t:
        m['p'][0].astype('f4').tofile(t+'/p'); np.concatenate([m['n'][0]*wn,m['uv']*wuv],1).astype('f4').tofile(t+'/a'); m['f'].astype('u4').tofile(t+'/i')
        key=np.round(m['p'][0]*1e5).astype(np.int64)
        subprocess.run(['node',os.path.join(os.path.dirname(os.path.abspath(__file__)),'simplify.mjs'),NM,t,str(ratio)],check=True)
        return np.fromfile(t+'/o','u4').reshape(-1,3).astype(int)
blob=bytearray(); info=dict(bones=names,joints={k:[round(float(x),5) for x in v] for k,v in joints.items()},variants=len(VAR),meshes={})
def put(a,typ):
    while len(blob)%4: blob.append(0)
    o=len(blob); blob.extend(np.ascontiguousarray(a).astype(typ).tobytes()); return o
def write(name,m,f,var=True):
    ids,f2=np.unique(f,return_inverse=True); f2=f2.reshape(-1,3); n=len(ids); w=m['w'][ids]; o4=np.argsort(-w,1)[:,:4]; w4=np.take_along_axis(w,o4,1); w4/=w4.sum(1,keepdims=True); w8=np.round(w4*255).astype(int); w8[:,0]+=255-w8.sum(1)
    e=dict(n=n,tri=len(f2),index=put(f2,'u2'),skin=put(o4,'u1'),weight=put(w8,'u1'),uv=put(np.clip(m['uv'][ids]/4,0,1)*65535,'u2'),ao=put(np.clip((m['ao'][ids]+.5)/1.5,0,1)*255,'u1'),pos=[],nor=[])
    for v in range(len(VAR) if var else 1):
        e['pos'].append(put(np.round(m['p'][v][ids]*10000),'i2')); nn=m['n'][v][ids]; e['nor'].append(put(np.concatenate([np.round(nn*127),np.zeros((n,1))],1),'i1'))
    info['meshes'][name]=e; print(name,n,len(f2))
LOD=[(.60,.55,.8),(.26,.24,.35),(.11,.09,.14),(.012,.012,.03)] # letzte Stufe: Zuschauer
for k,o in outfits.items():
    for L,(rc,rs,rh) in enumerate(LOD if k=='lang' else LOD[:3]):
        fs=[];off=0
        for m in o['clothparts']: fs.append(simplify(m,rc)+off); off+=m['p'].shape[1]
        write(f'{k}.cloth.{L}',o['cloth'],np.concatenate(fs),False); write(f'{k}.skin.{L}',o['skin'],simplify(o['skin'],rs,.25,.0))
for s,h in enumerate(hairs):
    for L,(rc,rs,rh) in enumerate(LOD): write(f'haar{s}.{L}',h,simplify(h,rh,.2,.05))
info['lip']=0
os.makedirs(OUT,exist_ok=True); open(OUT+'/figur.bin','wb').write(bytes(blob)); json.dump(info,open(OUT+'/figur.json','w'),separators=(',',':'))
# Gesichtsmaße für die Hauttextur (UV)
m=outfits['feld']['skin']; L=m['a']['lip'][:,0]>.45; print('Lippen-UV',m['uv'][L].min(0),m['uv'][L].max(0)); hc=(j['head']+j['headTop'])/2; print('Auge',j['eyeL']-hc,'bin',len(blob)); print({k:v.round(3).tolist() for k,v in joints.items()})
