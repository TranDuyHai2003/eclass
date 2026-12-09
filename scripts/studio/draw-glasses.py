"""
Vẽ lại tranh "Kính học bá" (acc-glasses) → public/shop-art/acc-glasses.webp, nền trong suốt (vẽ khung 360×360 rồi cắt sát).
Vì sao: ô tiệm 24 của sprite gốc (shop.webp) vẽ kính tràn khỏi ô — mắt kính trái và 2 càng bị cụt (thầy báo 09/12/2026).
Cùng tông với tranh cũ: gọng tím nhạt viền mực, tròng xanh trong có vệt sáng, bóng mềm dưới đất.
Chạy: python scripts/studio/draw-glasses.py   (cần numpy, pillow)
"""
import os

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
K=4; N=360; W=N*K
INK=(62,56,96,255); FRAME=(152,150,214,255); FRAME_HI=(196,194,240,255)
def P(*xy): return [v*K for v in xy]
def ring(d,c,rx,ry,wo,wi,col=FRAME):
    x,y=c
    d.ellipse(P(x-rx-wo/2,y-ry-wo/2,x+rx+wo/2,y+ry+wo/2),fill=INK)
    d.ellipse(P(x-rx-wi/2,y-ry-wi/2,x+rx+wi/2,y+ry+wi/2),fill=col)
def thick_line(d,pts,w,col):
    """nét dày liền mạch: đóng dấu tròn dày đặc dọc đường (PIL line nhiều đoạn bị vằn ở chỗ nối)"""
    p=np.array(pts,float)
    seg=np.hypot(*np.diff(p,axis=0).T); r=w*K/2
    for (a,b),L in zip(zip(p[:-1],p[1:]),seg):
        for t in np.linspace(0,1,max(2,int(L*2))):
            x,y=(a+(b-a)*t)*K; d.ellipse([x-r,y-r,x+r,y+r],fill=col)
def bez(p0,p1,p2,n=30):
    t=np.linspace(0,1,n)[:,None]; p0,p1,p2=map(np.array,(p0,p1,p2))
    return [tuple(v) for v in ((1-t)**2*p0+2*(1-t)*t*p1+t**2*p2)]
img=Image.new("RGBA",(W,W),(0,0,0,0))
# bóng mềm dưới đất
sh=Image.new("RGBA",(W,W),(0,0,0,0)); ImageDraw.Draw(sh).ellipse(P(60,262,310,292),fill=(120,150,140,70))
img.alpha_composite(sh.filter(ImageFilter.GaussianBlur(8*K)))
L=(108,190); R=(254,183); rl=(57,56); rr=(52,51)
d=ImageDraw.Draw(img)
# càng kính (phía sau): trái vòng ra sau lên trên, phải chéo xuống ra sau
lt=bez((52,170),(64,144),(92,124))+bez((92,124),(100,118),(106,128))[1:]
rt=bez((306,167),(320,150),(332,138))+bez((332,138),(340,131),(344,142))[1:]
for pts in (lt,rt): thick_line(d,pts,13,INK)
for pts in (lt,rt): thick_line(d,pts,7.5,FRAME)
# cầu mũi
br=bez((163,176),(182,156),(203,172))
thick_line(d,br,13,INK); thick_line(d,br,7.5,FRAME)
# tròng kính: xanh nhạt trong, đậm dần xuống dưới
for c,(rx,ry) in ((L,rl),(R,rr)):
    lens=Image.new("RGBA",(W,W),(0,0,0,0)); ld=ImageDraw.Draw(lens)
    x,y=c
    for i in range(40):
        t=i/39; col=(int(214-24*t),int(236-14*t),int(252-4*t),int(150+40*t))
        ld.ellipse(P(x-rx,y-ry+2*ry*t*0.98,x+rx,y+ry),fill=col)
    m=Image.new("L",(W,W),0); ImageDraw.Draw(m).ellipse(P(x-rx,y-ry,x+rx,y+ry),fill=255)
    lens.putalpha(Image.fromarray((np.array(lens)[...,3].astype(float)*np.array(m)/255).astype(np.uint8)))
    # vệt sáng chéo
    g=Image.new("RGBA",(W,W),(0,0,0,0)); gd=ImageDraw.Draw(g)
    gd.line(P(x-rx*0.55,y+ry*0.15,x-rx*0.05,y-ry*0.55),fill=(255,255,255,235),width=int(9*K))
    gd.line(P(x-rx*0.2,y+ry*0.45,x+rx*0.3,y-ry*0.2),fill=(255,255,255,170),width=int(5*K))
    g.putalpha(Image.fromarray((np.array(g)[...,3].astype(float)*np.array(m)/255).astype(np.uint8)))
    img.alpha_composite(lens); img.alpha_composite(g)
d=ImageDraw.Draw(img)
# gọng tròn: viền mực + màu tím nhạt + vệt sáng trên gọng (vẽ vòng = elip đặc rồi khoét lòng)
for c,(rx,ry) in ((L,rl),(R,rr)):
    x,y=c; ringimg=Image.new("RGBA",(W,W),(0,0,0,0)); rd=ImageDraw.Draw(ringimg)
    ring(rd,c,rx,ry,15,8.5)
    rd.arc(P(x-rx-2,y-ry-2,x+rx+2,y+ry+2),start=200,end=290,fill=FRAME_HI,width=int(2.5*K))
    hole=Image.new("L",(W,W),255); ImageDraw.Draw(hole).ellipse(P(x-rx+7.5,y-ry+7.5,x+rx-7.5,y+ry-7.5),fill=0)
    a=np.array(ringimg)[...,3].astype(float)*np.array(hole)/255; ringimg.putalpha(Image.fromarray(a.astype(np.uint8)))
    img.alpha_composite(ringimg)
d=ImageDraw.Draw(img)
out=img.resize((N,N),Image.LANCZOS)
# cắt sát tranh (chừa 6px) để thẻ tiệm hiện kính to, không phí chỗ trống phía trên
x0,y0,x1,y1=out.getchannel("A").point(lambda v: 255 if v>6 else 0).getbbox()
out=out.crop((max(0,x0-6),max(0,y0-6),min(N,x1+6),min(N,y1+6)))
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
os.makedirs(os.path.join(ROOT, "public", "shop-art"), exist_ok=True)
out.save(os.path.join(ROOT, "public", "shop-art", "acc-glasses.webp"), "WEBP", quality=90, method=6)
