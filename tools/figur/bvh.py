import numpy as np,sys
def load(fn):
    L=open(fn).read().split('\n'); J=[];st=[];i=0
    while 'MOTION' not in L[i]:
        t=L[i].split()
        if t and t[0] in('ROOT','JOINT'): J.append(dict(n=t[1],p=st[-1] if st else -1,ch=[]));st.append(len(J)-1)
        elif t and t[0]=='End': st.append(-9)
        elif t and t[0]=='OFFSET' and st[-1]!=-9: J[st[-1]]['o']=np.array([float(x) for x in t[1:4]])
        elif t and t[0]=='CHANNELS': J[st[-1]]['ch']=t[2:]
        elif t and t[0]=='}': st.pop()
        i+=1
    n=int(L[i+1].split()[1]);dt=float(L[i+2].split()[2]); D=np.array([[float(x) for x in l.split()] for l in L[i+3:i+3+n] if l.strip()])
    def R(a,ax):
        a=np.radians(a);c,s=np.cos(a),np.sin(a);M=np.zeros((len(a),3,3));k='XYZ'.index(ax);u,v=(k+1)%3,(k+2)%3;M[:,k,k]=1;M[:,u,u]=c;M[:,v,v]=c;M[:,u,v]=-s;M[:,v,u]=s;return M
    P={};Q={};c=0
    for k,j in enumerate(J):
        r=np.tile(np.eye(3),(len(D),1,1));pos=np.tile(j['o'],(len(D),1))
        for ch in j['ch']:
            if 'position' in ch: pos[:,'XYZ'.index(ch[0])]=D[:,c]+(0)
            else: r=r@R(D[:,c],ch[0])
            c+=1
        if j['p']>=0: q=Q[j['p']]; P[k]=P[j['p']]+np.einsum('nij,nj->ni',q,pos);Q[k]=q@r
        else: P[k]=pos;Q[k]=r
    return {j['n']:P[k] for k,j in enumerate(J)},{j['n']:Q[k] for k,j in enumerate(J)},dt
if __name__=='__main__':
    for f in sys.argv[1:]:
        P,Q,dt=load(f); h=P['Hips'];leg=np.linalg.norm(P['LeftUpLeg'][5]-P['LeftLeg'][5])+np.linalg.norm(P['LeftLeg'][5]-P['LeftFoot'][5]);S=.889/leg
        v=np.linalg.norm(np.gradient(h[:,[0,2]],dt,axis=0),axis=1)*S
        print(f,len(h),'leg',leg.round(2),'v',v[20::max(1,len(v)//12)].round(1),'hipY',(h[:,1]*S).min().round(2),(h[:,1]*S).max().round(2))
