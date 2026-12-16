import cairocffi as C,numpy as np,math,sys,subprocess,os
from PIL import Image,ImageDraw,ImageFont
W,H,FPS,T=1080,1920,30,20.0
MF='/usr/share/fonts/truetype/google-fonts/ofl/montserrat/Montserrat[wght].ttf'
def F(s,w=900):
    f=ImageFont.truetype(MF,s);f.set_variation_by_axes([w]);return f
hx=lambda h:tuple(int(h[i:i+2],16)/255 for i in(1,3,5))
CREAM,WALL,FLOOR,DARK,OR,RED,GR,BL=map(hx,('#F6EEE3','#E7DAC7','#BFA384','#2B2018','#E07A2C','#D93A2E','#25A95C','#3C8FD0'))
WD,WD2,WD3,PAN=map(hx,('#9A6236','#80502B','#4A2E1A','#B57A48'))
cl=lambda x,a=0.,b=1.:max(a,min(b,x))
def E(t,a,d):
    x=cl((t-a)/d);return 1-(1-x)**3
def IO(t,a,d):
    x=cl((t-a)/d);return x*x*(3-2*x)
def back(t,a,d):
    x=cl((t-a)/d);return 0 if x<=0 else 1+2.4*(x-1)**3+1.4*(x-1)**2
def surf(im):
    a=np.array(im).astype(np.float32);a[...,:3]*=a[...,3:]/255;b=np.ascontiguousarray(a[...,[2,1,0,3]].round().astype(np.uint8))
    return C.ImageSurface.create_for_data(bytearray(b.tobytes()),C.FORMAT_ARGB32,im.width,im.height,im.width*4)
I=lambda c:tuple(int(v*255) for v in c)
def txt(s,size,col,w=900):
    f=F(size,w);x0,y0,x1,y1=f.getbbox(s);im=Image.new('RGBA',(x1-x0+8,y1-y0+8),I(col)+(0,));ImageDraw.Draw(im).text((4-x0,4-y0),s,font=f,fill=I(col)+(255,));return surf(im)
def pill(s,size,bg,fg,logo=False):
    f=F(size,800);w=int(f.getlength(s))+64+(96 if logo else 0);h=108 if logo else int(size*1.8)
    im=Image.new('RGBA',(w*2,h*2),I(bg)+(0,));ImageDraw.Draw(im).rounded_rectangle((0,0,w*2-1,h*2-1),h,fill=I(bg)+(255,));im=im.resize((w,h),Image.LANCZOS)
    x=32
    if logo:
        src=Image.open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'logo.png')).convert('RGB').resize((92,92),Image.LANCZOS)
        m=Image.new('L',(368,368),0);ImageDraw.Draw(m).ellipse((2,2,365,365),fill=255);im.paste(src,(8,8),m.resize((92,92),Image.LANCZOS));x=118
    ImageDraw.Draw(im).text((x,h/2),s,font=f,fill=I(fg)+(255,),anchor='lm');return surf(im)
def blit(c,s,cx,cy,k=1.,a=1.,rot=0):
    if k<=0.01 or a<=0:return
    c.save();c.translate(cx,cy);c.rotate(rot);c.scale(k,k);c.set_source_surface(s,-s.get_width()/2,-s.get_height()/2);c.paint_with_alpha(a);c.restore()
def rr(c,x,y,w,h,r,col=None):
    c.new_path();c.arc(x+w-r,y+r,r,-math.pi/2,0);c.arc(x+w-r,y+h-r,r,0,math.pi/2);c.arc(x+r,y+h-r,r,math.pi/2,math.pi);c.arc(x+r,y+r,r,math.pi,1.5*math.pi);c.close_path()
    if col:c.set_source_rgb(*col);c.fill()
def line(c,p,w,col,a=1):
    c.set_line_cap(1);c.set_line_join(1);c.set_line_width(w);c.set_source_rgba(*col,a);c.move_to(*p[0]);[c.line_to(*q) for q in p[1:]];c.stroke()
HD=[(0,None,'¿SE VEN LOS CABLES','DE TU TELE?',RED),(1.80,None,'SE ARREGLA CON','3 DETALLES',OR),(4.15,'DETALLE 1','PASACABLES','ATRÁS DEL MUEBLE',OR),(8.59,'DETALLE 2','MULTICONTACTO','ADENTRO',OR),(12.38,'DETALLE 3','ESPACIO ABIERTO','PARA VENTILAR',OR),(16.67,None,'¿A LA VISTA','O ESCONDIDOS?',OR)]
HS=[(t,pill(p,38,c,(1,1,1)) if p else None,txt(a,80,DARK),txt(b,88,c)) for t,p,a,b,c in HD]
PA,PB=pill('A',70,RED,(1,1,1)),pill('B',70,GR,(1,1,1));PL=pill('House Lite · 378 170 8278',42,DARK,(1,1,1),True)
N123=[txt(str(i),120,(1,1,1)) for i in(1,2,3)]
def room(c):
    c.set_source_rgb(*WALL);c.rectangle(-900,-400,2900,1880);c.fill();c.set_source_rgb(*FLOOR);c.rectangle(-900,1480,2900,1200);c.fill();c.set_source_rgb(*CREAM);c.rectangle(-900,1456,2900,24);c.fill()
def tv(c,t,sh=0):
    c.save();c.translate(sh,0);rr(c,220,540,640,380,18,(.1,.1,.11));rr(c,234,554,612,346,8,hx('#24506B'));rr(c,234,554,612,346,8);c.clip()
    c.set_source_rgb(*hx('#F2B35A'));c.arc(690,650+10*math.sin(t*1.6),52,0,7);c.fill()
    for k,(col,b,s) in enumerate(((hx('#3F7F6B'),800,.9),(hx('#2C5E50'),845,1.5))):
        c.move_to(234,910);[c.line_to(x,b+30*math.sin(x/85+t*s+k*2)) for x in range(234,852,12)];c.line_to(846,910);c.close_path();c.set_source_rgb(*col);c.fill()
    c.restore()
CB=[((.13,.13,.14),430,95,1.5,0),(hx('#C23B30'),505,120,2.,1.4),(hx('#4C6E9E'),585,105,1.5,2.7),(hx('#777777'),655,90,2.,4.1),((.2,.2,.2),545,150,1.,5.2)]
def mess(c,t,keep=0.):
    for col,x,A,n,ph in CB:
        p=[]
        for i in range(91):
            s=i/90
            if s<keep:continue
            env=math.sin(math.pi*s)**.7 if 0<s<1 else 0
            p.append((x+(540-x)*s*.7+A*env*math.sin(6.283*n*s+ph+.5*math.sin(t*2.4+ph)),905-170*keep+520*s+62*env*math.sin(6.283*n*2*s+ph+t*1.1)))
        if len(p)>1:line(c,p,17,(1,1,1),.25);line(c,p,13,col)
    strip(c,430,1420-190*keep,220)
def strip(c,x,y,w,led=0,n=3):
    rr(c,x,y,w,44,10,(.96,.96,.95));c.set_line_width(2);c.set_source_rgb(.75,.75,.74);rr(c,x,y,w,44,10);c.stroke()
    for i in range(n):
        cx=x+28+i*(w-76)/(n-1);rr(c,cx-13,y+9,26,26,5,(.82,.82,.8))
        for d in(-5,5):c.set_source_rgb(.2,.2,.2);c.rectangle(cx+d-1.5,y+16,3,11);c.fill()
    c.set_source_rgb(*(GR if led else(.7,.25,.2)));c.arc(x+w-18,y+22,7,0,7);c.fill()
def cab(c,t,dy=0):
    c.save();c.translate(0,dy)
    for x in(190,850):c.set_source_rgb(*WD3);c.rectangle(x,1385,34,95);c.fill()
    rr(c,120,1110,840,285,10,WD)
    rr(c,340,1146,400,224,4,WD3)
    c.set_source_rgb(*PAN);c.rectangle(120,1110,840,26);c.fill()
    for x in(140,756):
        for y in(1148,1262):
            rr(c,x,y,184,106,6,WD2);rr(c,x+62,y+46,60,12,6,hx('#E9D7BE'))
    c.restore()
def scene(c,t,clean):
    """clean: True = mueble terminado; si no, sigue la historia en t"""
    room(c)
    if clean:
        panel(c,1);tv(c,t);hole(c,1);wire(c,1,t);cab(c,t);inside(c,99,t);return
    hit=.0 if t<2.25 else math.exp(-(t-2.25)*7)*math.sin((t-2.25)*40)*12
    tv(c,t,hit)
    keep=IO(t,4.2,.75)
    if keep<1:mess(c,t,keep*.97)
def panel(c,k):
    if k<=0:return
    y=1112-640*k;rr(c,170,y,740,1112-y+6,8,PAN);c.save();rr(c,170,y,740,1112-y+6,8);c.clip();c.set_source_rgba(*WD2,.35);c.set_line_width(3)
    for x in range(170,911,92):c.move_to(x,y);c.line_to(x,1120);c.stroke()
    c.restore()
def hole(c,k):
    if k<=0:return
    c.save();c.translate(540,1040);c.scale(k,k);c.set_source_rgb(.15,.12,.1);c.arc(0,0,36,0,7);c.fill();c.set_line_width(10);c.set_source_rgb(.88,.86,.82);c.arc(0,0,36,0,7);c.stroke();c.restore()
def wire(c,k,t):
    if k<=0:return
    y=1040-130*k;line(c,[(540,1044),(540,y)],16,(.13,.13,.14));rr(c,524,y-8,32,34,6,(.3,.3,.32))
    if k>=1:
        for j in range(2):
            u=(t*.9+j*.5)%1;c.set_source_rgba(*hx('#FFD166'),math.sin(math.pi*u));c.arc(540,1036-120*u,10,0,7);c.fill()
def inside(c,t,tt):
    k=E(t,8.75,.6)
    if k>0:
        c.save();c.rectangle(340,1146,400,224);c.clip()
        x=366-420*(1-k)
        for i in range(3):
            q=E(t,9.5+i*.4,.3)
            if q>0:
                cx=x+28+i*62;y=1313-110*(1-q);col=[(.13,.13,.14),hx('#C23B30'),hx('#4C6E9E')][i]
                line(c,[(cx,y-14),(cx,y-60),(cx+(540-cx)*.5,1180),(540,1140)],9,col)
        strip(c,x,1316,200,t>10.75)
        for i in range(3):
            q=E(t,9.5+i*.4,.3)
            if q>0:rr(c,x+28+i*62-15,1313-110*(1-q)-14,30,34,6,(.25,.25,.27))
        g=E(t,12.45,.5)
        if g>0:
            hot=IO(t,12.9,.8)*(1-IO(t,14.7,.8));bx=590+260*(1-g);b=np.array((.2,.21,.24))*(1-hot)+np.array(RED)*hot
            rr(c,bx,1296,128,64,10,tuple(b));rr(c,bx+14,1322,44,8,4,(.1,.1,.1));c.set_source_rgb(*(hx('#FFD166') if hot>.3 else GR));c.arc(bx+106,1326,7,0,7);c.fill()
            if hot>0:
                for j in range(3):
                    p=[(bx+28+j*36+9*math.sin(v/9+tt*7+j),1286-v) for v in range(0,96,4)];line(c,p,9,hx('#FF8A5C'),hot)
        c.restore()
    if 14.5<t<16.9:
        a=IO(t,14.5,.4)*(1-IO(t,16.5,.3))
        for j in range(3):
            u=(tt*1.1+j/3)%1;x=700-330*u;y=1196+j*46;al=a*math.sin(math.pi*u)
            p=[(x+v,y+7*math.sin(v/14+tt*5)) for v in range(0,96,6)];line(c,p,11,hx('#8FD0FF'),al);line(c,[(x+22,y-18),(x-4,y),(x+22,y+18)],11,hx('#8FD0FF'),al)
K=[(0,540,1010,1.),(1.6,540,1090,1.14),(2.0,540,1010,1.),(4.15,540,1000,1.03),(5.2,540,1010,1.3),(8.4,540,1010,1.42),(9.1,540,1262,2.15),(12.3,540,1262,2.3),(16.5,540,1256,2.2)]
def cam(t):
    for a,b in zip(K,K[1:]):
        if t<b[0]:
            u=(t-a[0])/(b[0]-a[0]);u=u*u*(3-2*u);return[a[i]+(b[i]-a[i])*u for i in(1,2,3)]
    return K[-1][1:]
def frame(t):
    s=C.ImageSurface(C.FORMAT_RGB24,W,H);c=C.Context(s);CY=1090
    if t<16.67:
        x,y,z=cam(t);c.save();c.translate(540,CY);c.scale(z,z);c.translate(-x,-y)
        if t<4.15:scene(c,t,False)
        else:
            room(c);k=IO(t,4.2,.75);tvf=lambda:tv(c,t)
            if k<1:mess(c,t,k*.97)
            panel(c,E(t,4.75,.65));tvf();hole(c,back(t,5.4,.4));wire(c,E(t,5.9,.6),t)
        if t>=1.8:
            q=cl((t-1.8)/.45);d=-1500*(1-q*q) if q<1 else -34*abs(math.sin((t-2.25)*11))*math.exp(-(t-2.25)*7)
            cab(c,t,d);inside(c,t,t)
        c.restore()
        if t<1.8:
            for j in range(3):
                a=-.5+.5*j+math.pi;r=1+.12*math.sin(t*16+j)
                for sg in(-1,1):line(c,[(540+sg*(300+0)*r,1330-110+110*j),(540+sg*(375)*r,1330-140+140*j)],14,RED)
        if 2.5<t<4.15:
            for i in range(3):
                k=back(t,2.55+i*.3,.35)
                if k>0:
                    c.save();c.translate(270+270*i,1040);c.scale(k,k);c.set_source_rgb(*OR);c.arc(0,0,92,0,7);c.fill();c.restore();blit(c,N123[i],270+270*i,1040,k)
        if 10.9<t<12.38:
            k=back(t,10.9,.35);c.save();c.translate(880,620);c.scale(k,k);c.set_source_rgb(*GR);c.arc(0,0,84,0,7);c.fill();line(c,[(-36,2),(-10,30),(40,-28)],20,(1,1,1));c.restore()
    else:
        sp=540+(250*math.sin((t-16.67)*1.9+1.57) if t<18.9 else 250*math.sin(2.23*1.9+1.57)*(1-IO(t,18.9,.6)))
        if t<17:sp=1080-(1080-(540+250*math.sin((t-16.67)*1.9+1.57)))*E(t,16.67,.33)
        for side in(0,1):
            c.save();c.rectangle(*((0,0,sp,H) if side==0 else(sp,0,W-sp,H)));c.clip();c.translate(540,CY);c.scale(1.02,1.02);c.translate(-540,-1010)
            if side==0:room(c);tv(c,t);mess(c,t)
            else:scene(c,t,True)
            c.restore()
        c.set_source_rgb(1,1,1);c.rectangle(sp-6,0,12,H);c.fill();c.arc(sp,1180,38,0,7);c.fill();line(c,[(sp-10,1166),(sp-22,1180),(sp-10,1194)],7,DARK);line(c,[(sp+10,1166),(sp+22,1180),(sp+10,1194)],7,DARK)
        blit(c,PA,96,540,back(t,16.8,.35));blit(c,PB,984,540,back(t,17.1,.35))
        k=E(t,18.2,.35);blit(c,PL,540,1640+40*(1-k),1,k)
    c.set_source_rgb(*CREAM);c.rectangle(0,0,W,452);c.fill();c.set_source_rgba(0,0,0,.08);c.rectangle(0,452,W,8);c.fill()
    i=max(j for j,h in enumerate(HS) if t>=h[0]-1e-6);h=HS[i];u=1 if i==0 else back(t,h[0],.3);v=1 if i==0 else back(t,h[0]+.12,.3);yo=32 if h[1] else 0
    if h[1]:blit(c,h[1],540,160,u)
    blit(c,h[2],540,235+yo,min(1,960/h[2].get_width())*(.7+.3*u),cl(u*2));blit(c,h[3],540,340+yo,min(1,960/h[3].get_width())*(.7+.3*v),cl(v*2))
    s.flush();return s.get_data()
if sys.argv[1]=='s':
    ts=[float(x) for x in sys.argv[2].split(',')];ims=[Image.frombuffer('RGBA',(W,H),bytes(frame(t)),'raw','BGRA',0,1).convert('RGB').resize((360,640)) for t in ts]
    n=6;o=Image.new('RGB',(n*366,-(-len(ims)//n)*646));[o.paste(m,(k%n*366,k//n*646)) for k,m in enumerate(ims)];o.save('as.jpg',quality=88)
else:
    p=subprocess.Popen(f'ffmpeg -v error -y -f rawvideo -pix_fmt bgr0 -s {W}x{H} -r {FPS} -i - -c:v libx264 -crf 18 -preset veryfast -pix_fmt yuv420p -movflags +faststart tmpa.mp4'.split(),stdin=subprocess.PIPE)
    for n in range(int(T*FPS)):p.stdin.write(frame(n/FPS))
    p.stdin.close();assert p.wait()==0;os.rename('tmpa.mp4','cables_animado_mudo.mp4')
