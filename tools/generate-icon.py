"""Generate ARJO Story icons. Copyright (c) A.R.J. All rights reserved.
Flat 2D, bold glossy red dominant, gold accents, black only inside the
frame, transparent outside, no white or off-white anywhere."""
from PIL import Image, ImageDraw
import math, os
ROOT = os.path.join(os.path.dirname(__file__), "..")

def render(size):
    S = 4
    W = size * S
    k = size / 512.0
    img = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    def sc(v): return v * k * S
    def rr(box, r, **kw):
        d.rounded_rectangle([sc(box[0]), sc(box[1]), sc(box[2]), sc(box[3])], radius=sc(r), **kw)
    BLACK=(11,11,15,255); RED=(217,4,41,255); RED2=(255,46,77,255)
    GOLD=(245,214,110,255); DARKRED=(143,2,30,255)
    rr((18,18,494,494),108,fill=BLACK,outline=RED,width=max(1,int(sc(16))))
    d.polygon([(sc(60),sc(470)),(sc(250),sc(40)),(sc(340),sc(40)),(sc(150),sc(470))],fill=(28,8,16,255))
    rr((150,66,362,446),34,fill=RED,outline=GOLD,width=max(1,int(sc(10))))
    d.rounded_rectangle([sc(150),sc(66),sc(362),sc(152)],radius=sc(34),fill=RED2)
    d.rectangle([sc(150),sc(118),sc(362),sc(152)],fill=RED2)
    d.rectangle([sc(150),sc(150),sc(362),sc(156)],fill=DARKRED)
    rr((150,66,362,446),34,outline=GOLD,width=max(1,int(sc(10))))
    d.ellipse([sc(232),sc(85),sc(280),sc(133)],fill=BLACK,outline=GOLD,width=max(1,int(sc(8))))
    cx,cy,R,r=256,238,66,30
    pts=[]
    for i in range(10):
        a=-math.pi/2+i*math.pi/5; rad=R if i%2==0 else r
        pts.append((sc(cx+math.cos(a)*rad),sc(cy+math.sin(a)*rad)))
    d.polygon(pts,fill=GOLD,outline=BLACK,width=max(1,int(sc(7))))
    rr((188,330,324,350),10,fill=BLACK)
    rr((206,366,306,382),8,fill=GOLD)
    rr((222,398,290,410),6,fill=DARKRED)
    def spark(cx,cy,r,fill):
        pts=[(cx,cy-r),(cx+r*0.22,cy-r*0.22),(cx+r,cy),(cx+r*0.22,cy+r*0.22),
             (cx,cy+r),(cx-r*0.22,cy+r*0.22),(cx-r,cy),(cx-r*0.22,cy-r*0.22)]
        d.polygon([(sc(x),sc(y)) for x,y in pts],fill=fill)
    spark(404,150,27,GOLD); spark(108,368,24,RED2)
    d.ellipse([sc(96),sc(114),sc(128),sc(146)],fill=GOLD)
    d.ellipse([sc(384),sc(362),sc(424),sc(402)],fill=RED,outline=GOLD,width=max(1,int(sc(7))))
    return img.resize((size,size),Image.LANCZOS)

if __name__ == "__main__":
    for name,size in [("icon-512.png",512),("icon-1024.png",1024),("icon-192.png",192),("apple-touch-icon.png",180)]:
        render(size).save(os.path.join(ROOT,name))
    base = render(512)
    small = base.resize((410,410),Image.LANCZOS)
    maskable = Image.new("RGBA",(512,512),(0,0,0,0))
    maskable.paste(small,(51,51),small)
    maskable.save(os.path.join(ROOT,"icon-maskable-512.png"))
    base.save(os.path.join(ROOT,"favicon.ico"),
              sizes=[(16,16),(24,24),(32,32),(48,48),(64,64),(128,128),(256,256)])
    print("icons generated")
