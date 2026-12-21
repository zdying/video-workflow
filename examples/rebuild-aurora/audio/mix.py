# 原版合成配乐整片参数（120BPM、26-32与114.5后收薄、无whoosh/铃音/风声）
import numpy as np, soundfile as sf
SR=48000; DUR=120.0; N=int(SR*DUR)
rng=np.random.default_rng(7)
music=np.zeros(N); foley=np.zeros(N)
def add(buf,sig,t,gain=1.0):
    i=int(t*SR); j=min(N,i+len(sig)); 
    if j>i: buf[i:j]+=sig[:j-i]*gain
def env(n,a=0.005,d=0.2):
    t=np.arange(n)/SR; return np.minimum(1,t/a)*np.exp(-t/d)
def tone(freq,dur,decay=0.25,harmonics=(1,0.4,0.15)):
    n=int(dur*SR); t=np.arange(n)/SR; s=np.zeros(n)
    for k,h in enumerate(harmonics,1): s+=h*np.sin(2*np.pi*freq*k*t)
    return s*env(n,0.004,decay)
def kick():
    n=int(0.28*SR); t=np.arange(n)/SR; f=120*np.exp(-t*18)+45
    return np.sin(2*np.pi*np.cumsum(f)/SR)*np.exp(-t*14)
def hat(open_=False):
    n=int((0.18 if open_ else 0.05)*SR); s=rng.standard_normal(n)
    s=np.diff(np.concatenate([[0],s])); return s*np.exp(-np.arange(n)/SR/(0.06 if open_ else 0.018))
# 120 BPM: beat .5s. Music 0-26, hard stop at freeze (silence), wind bed only after.
roots=[110.0,87.31,98.0,110.0]  # A2 F2 G2 A2
scale=[220,261.63,329.63,392,440,523.25,659.25]
beat=0
t=0.0
while t<120.0:
    bar=int(t//2)%4; root=roots[bar]
    freeze=(26.0<=t<32.0) or t>=114.5
    if not freeze and beat%2==0: add(music,kick(),t,0.9)
    if not freeze: add(music,hat(beat%8==7),t+0.25,0.16)
    # eighth-note bass
    add(music,tone(root,0.24,0.16,(1,0.5,0.2)),t,0.30 if freeze else 0.42)
    if not freeze: add(music,tone(root*1.5 if beat%4==3 else root,0.24,0.16,(1,0.5,0.2)),t+0.25,0.30)
    # marimba-like ostinato (wooden, no bell): 16ths sparse pattern
    for s16 in range(4):
        if not freeze and (beat*4+s16)%3!=1:
            note=scale[(beat*2+s16+bar)%len(scale)]*2
            add(music,tone(note,0.22,0.09,(1,0.25)),t+s16*0.125,0.10)
    # low pad at bar start
    if beat%4==0:
        n=int(2.0*SR); tt=np.arange(n)/SR
        pad=(np.sin(2*np.pi*root*2*tt)+0.6*np.sin(2*np.pi*root*3*tt))*np.minimum(1,tt/0.4)*np.minimum(1,(2-tt)/0.4)
        add(music,pad,t,0.10)
    beat+=1; t+=0.5
# hook hit
add(music,kick(),0.0,1.2); add(music,tone(110,1.2,0.5,(1,0.6,0.3)),0.0,0.5)
add(music,kick(),42.3,1.3); add(music,tone(220,1.4,0.6,(1,0.5,0.25)),42.3,0.45)
add(music,tone(110,3.5,1.4,(1,0.6,0.3)),114.5,0.5); add(music,tone(164.81,3.5,1.4,(1,0.5)),114.5,0.35); add(music,tone(220,3.5,1.4,(1,0.5)),114.5,0.35)
# foley: counter roller ticks (approved), whoosh into diagrams (approved). No dings/bells.
tick=tone(1800,0.03,0.012,(1,))*0.5
tt=0.15
while tt<0.95:
    add(foley,tick,tt,0.35); tt+=0.045

# wind bed (polar night), louder in freeze silence
wind=np.zeros(N); s=rng.standard_normal(N); acc=0.0
for i in range(N):
    acc+=0.002*(s[i]-acc); wind[i]=acc
wind/= (np.max(np.abs(wind))+1e-9)
wind_gain=np.zeros(N)  # no wind bed: audience cannot tell what it is (daiying 2026-12-20)
# voice
voice=np.zeros(N)
for name,start in [("P1",0.4),("P2",17.7),("P3",53.9),("P4",75.3),("P5",108.4)]:
    d,sr=sf.read(f"audio/vo/{name}.wav")
    if sr!=SR:
        idx=np.linspace(0,len(d)-1,int(len(d)*SR/sr)); d=np.interp(idx,np.arange(len(d)),d)
    add(voice,d,start,1.0)
voice=np.tanh(voice*1.6)*0.75
# duck music under voice
duck=np.ones(N)
active=np.abs(voice)>0.02
# smooth active mask
k=int(0.15*SR); mask=np.convolve(active.astype(float),np.ones(k)/k,mode='same')
duck=1-0.55*np.clip(mask*2,0,1)
mix=voice+music*duck*0.55+foley+wind*wind_gain
mix=np.tanh(mix*1.05)
import os; os.makedirs("out",exist_ok=True); sf.write("out/mix.wav",np.column_stack([mix,mix]),SR)
print("mix",len(mix)/SR,"peak",np.max(np.abs(mix)))
