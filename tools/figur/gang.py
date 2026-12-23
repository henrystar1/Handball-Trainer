#!/usr/bin/env python3
"""Erzeugt js/gang.js: Gangzyklen (Gehen, Traben, Laufen) aus frei nutzbaren Bewegungsaufnahmen (CMU Motion Capture Database, BVH).
Aufruf: python3 gang.py <Ordner mit 35_01.bvh 35_17.bvh 09_01.bvh und bvh.py> <Ausgabe js/gang.js>"""
import sys, json, numpy as np
sys.path.insert(0, sys.argv[1]); from bvh import load
N=32
def eul(M):  # YXZ → yaw, pitch, roll
    return np.arctan2(M[:,0,2],M[:,2,2]), np.arcsin(np.clip(-M[:,1,2],-1,1)), np.arctan2(M[:,1,0],M[:,1,1])
def fit(p,v,K=6):
    a=[np.ones_like(p)]+[f(2*np.pi*k*p) for k in range(1,K+1) for f in (np.cos,np.sin)]; A=np.stack(a,1); c,*_=np.linalg.lstsq(A,v,rcond=None)
    q=np.arange(N)/N; B=np.stack([np.ones(N)]+[f(2*np.pi*k*q) for k in range(1,K+1) for f in (np.cos,np.sin)],1); return B@c
out=[]
for f,lo,hi in (('35_01',20,340),('35_17',12,160),('09_01',4,146)):
    P,Q,dt=load(f'{sys.argv[1]}/{f}.bvh'); T=lambda n:P[n]
    leg=np.linalg.norm(T('LeftUpLeg')[5]-T('LeftLeg')[5])+np.linalg.norm(T('LeftLeg')[5]-T('LeftFoot')[5]); S=.889/leg
    arm=np.linalg.norm(T('LeftArm')[5]-T('LeftForeArm')[5])+np.linalg.norm(T('LeftForeArm')[5]-T('LeftHand')[5]); SA=.546/arm
    h=T('Hips')*S; hi=min(hi,len(h)-2); v=(h[hi]-h[lo]); v[1]=0; spd=np.linalg.norm(v)/((hi-lo)*dt); head=np.arctan2(v[0],v[2]); c,s=np.cos(-head),np.sin(-head); H=np.array([[c,0,s],[0,1,0],[-s,0,c]])
    loc=lambda a:a@H.T
    fl={k:loc(T(k+'Foot')*S) for k in('Left','Right')}; tl={k:loc(T(k+'ToeBase')*S) for k in('Left','Right')}; hp=loc(h)
    floor=min(np.percentile(tl[k][lo:hi,1],3) for k in tl)
    # Aufsatz: Fuß vor dem Körper am weitesten → Fersen-/Fußkontakt
    st={}
    for k in fl:
        z=fl[k][:,2]-hp[:,2]; vz=np.gradient(fl[k][:,2],dt); on=[i for i in range(max(lo,3),hi-3) if vz[i]<.35*spd and vz[i-1]>=.35*spd and z[i]>0]; off=[i for i in range(max(lo,3),hi-3) if vz[i]>.35*spd and vz[i-1]<=.35*spd and z[i]<0]; st[k]=(on,off)
    L=st['Left'][0]; Rr=st['Right'][0]; per=np.mean(np.diff(L)) if len(L)>1 else np.mean(np.diff(Rr)) if len(Rr)>1 else 2*abs(L[0]-Rr[0])
    base=L[0]; ph=(np.arange(len(h))-base)/per
    du=[ (o-n)/per for k in st for n in st[k][0] for o in st[k][1] if 0<(o-n)/per<.8]; duty=float(np.median(du))
    sel=np.arange(lo,hi)
    Q0=lambda n:Q[n]@np.transpose(Q[n][0])
    py,pp,pr=eul(H@Q0('Hips')); cy,cp,cr=eul(np.transpose(H@Q0('Hips'),(0,2,1))@(H@Q0('Spine1')))
    e=dict(v=round(spd,2),duty=round(duty,3),period=round(per*dt,3))
    sym=lambda a,b,sg:(fit(ph[sel],a[sel])+sg*np.roll(fit(ph[sel],b[sel]),N//2))/2   # Rechts um halben Zyklus versetzt
    e['py']=sym(hp[:,1],hp[:,1],1); e['py']-=e['py'].mean()
    e['pp']=sym(pp,pp,1); e['pp']-=e['pp'].mean(); e['pyaw']=sym(py,py,-1); e['pr']=sym(pr,pr,-1); e['cp']=sym(cp,cp,1); e['cp']-=e['cp'].mean(); e['cyaw']=sym(cy,cy,-1); e['cr']=sym(cr,cr,-1)
    for nm,k in (('L','Left'),('R','Right')):
        w=loc(T(k+'Hand')-T(k+'Arm'))*SA; el=loc(T(k+'ForeArm')-(T(k+'Hand')+T(k+'Arm'))/2); el/=np.linalg.norm(el,axis=1,keepdims=True)
        if nm=='L': WL,EL=w,el
        else: WR,ER=w,el
    m=np.array([-1,1,1])
    for i,a in enumerate('xyz'): e['w'+a]=sym(WL[:,i],WR[:,i]*m[i],1); e['e'+a]=sym(EL[:,i],ER[:,i]*m[i],1)
    a0,t0=fl,tl
    e['fy']=sym(fl['Left'][:,1]-floor,fl['Right'][:,1]-floor,1); 
    ang=lambda k:-np.arctan2(tl[k][:,1]-fl[k][:,1],np.linalg.norm((tl[k]-fl[k])[:,[0,2]],axis=1))
    e['fp']=sym(ang('Left'),ang('Right'),1); stance=[int(duty*.35*N),int(duty*.5*N)]; e['fp']-=np.mean(e['fp'][stance]); e['fy']-=np.mean(e['fy'][stance])
    e['fz']=sym(fl['Left'][:,2]-hp[:,2],fl['Right'][:,2]-hp[:,2],1); e['fx']=sym(fl['Left'][:,0]-hp[:,0],-(fl['Right'][:,0]-hp[:,0]),1)
    print(f,{k:v if not hasattr(v,'shape') else (round(float(v.min()),2),round(float(v.max()),2)) for k,v in e.items()})
    out.append({k:([round(float(x),3) for x in v] if np.ndim(v) else float(v)) for k,v in e.items()})
open(sys.argv[2],'w').write('// Gangzyklen aus Bewegungsaufnahmen echter Menschen (CMU Motion Capture Database, frei nutzbar), erzeugt mit tools/figur/gang.py.\n// Phase 0 = linker Fuß setzt auf. p* Becken, c* Brust zum Becken, w* Handgelenk zur Schulter (links), e* Ellbogenrichtung, f* Fuß.\nexport const GANG = '+json.dumps(out,separators=(',',':'))+';\n')
