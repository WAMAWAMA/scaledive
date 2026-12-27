"""Generate both README animations on Windows. Python 3.8+, Pillow 10.2."""
import math
import sys
import os
from functools import lru_cache
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageFilter

OUT = Path(__file__).parent / 'assets'
W,H = 1280,700
BG,EDGE,WHITE,MUTED = '#060a18','#293852','#edf5ff','#9daec9'
CYAN,RED,GREEN = '#48caff','#ff607c','#51f5bc'
COLORS = [CYAN,RED]
TINT = ['#102842','#33192e']
LINE = ['#246598','#913951']
SENDERS = [1,1,0,1,0,1]
NAMES = ['Codex','Skydive']
TIMES = ['01','05','09','14','17','19']

@lru_cache(None)
def font(size,style):
    name={'mono':'consola.ttf','bold':'msyhbd.ttc','normal':'msyh.ttc'}[style]
    return ImageFont.truetype('C:/Windows/Fonts/'+name,size*2)

class Canvas:
    def __init__(self,im):
        self.im=im
        self.d=ImageDraw.Draw(im)
    def rect(self,x,y,w,h,r,c,b=None):
        self.d.rounded_rectangle((x*2,y*2,(x+w)*2,(y+h)*2),r*2,c,b,2)
    def oval(self,x,y,w,h,c,b=None):
        self.d.ellipse(((x-w)*2,(y-h)*2,(x+w)*2,(y+h)*2),c,b,2)
    def line(self,points,c,w=1):
        self.d.line([(x*2,y*2) for x,y in points],c,w*2,joint='curve')
    def label(self,x,y,s,size=20,c=WHITE,style='normal',align='lm',limit=None):
        f=font(size,style)
        while limit and self.d.textlength(s,font=f)>limit*2:
            size-=1
            f=font(size,style)
        self.d.text((x*2,y*2),s,font=f,fill=c,anchor=align)
    def glow(self,x,y,w,h,c,blur):
        k=blur*3
        patch=Image.new('RGBA',((w+k)*4,(h+k)*4))
        Canvas(patch).oval((w+k)*2/2,(h+k)*2/2,w,h,c)
        patch=patch.filter(ImageFilter.GaussianBlur(blur*2))
        self.im.paste(patch,(int(2*(x-w-k)),int(2*(y-h-k))),patch)

@lru_cache(None)
def logo(n,size):
    """Set SCALEDIVE_LOGOS to a folder with codex-logo.png and skydive.png."""
    path=Path(os.environ['SCALEDIVE_LOGOS'])/['codex-logo.png','skydive.png'][n]
    with path.open('rb') as source:
        icon=Image.open(source).convert('RGBA')
    return icon.crop(icon.getbbox()).resize((size*2,size*2),Image.Resampling.LANCZOS)

def background(zh):
    im=Image.new('RGB',(W*2,H*2),BG)
    a=Canvas(im)
    for n,x in enumerate([158,1122]):
        c=COLORS[n]
        a.glow(x,293,131,161,['#103364','#521830'][n],85)
        for i in range(-7,8):
            for j in range(-7,8):
                a.oval(x+i*20,299+j*20,1,1,LINE[n])
        for r in [102,123]:
            a.oval(x,283,r,r,None,LINE[n])
        for angle in [20,110,200,290]:
            a.d.arc(((x-123)*2,320,(x+123)*2,812),angle,angle+37,c,4)
        a.glow(x,398,78,9,c,21)
        a.oval(x,398,93,15,BG,LINE[n])
        a.oval(x,398,72,10,None,c)
        a.oval(x,398,45,5,LINE[n],c)
        badge=logo(n,52)
        im.paste(badge,((x-113+14*(1-n))*2,188),badge)
        a.label(x+32,120,NAMES[n],32,c,'bold','mm')
        a.rect(x-130,461,260,157,20,'#0b1225',LINE[n])
        a.line([(x-109,529),(x+109,529)],EDGE)
    a.rect(314,87,652,553,24,'#0c1426',EDGE)
    a.rect(340,111,19,23,3,None,MUTED)
    for y in [118,123,128]:
        a.line([(345,y),(354,y)],MUTED)
    a.label(373,122,'SD-demo.chat.txt',21,WHITE,'mono')
    a.line([(315,155),(965,155)],EDGE)
    for i in range(3):
        a.rect(34+i*6,26+i*8,21,5,2,CYAN)
    a.label(83,36,'scaledive',27,WHITE,'bold')
    a.label(640,36,'汇总周计划中的待办' if zh else 'Summarize open tasks in the weekly plan',24,WHITE,'bold','mm')
    a.oval(1097,36,5,5,GREEN)
    a.label(1114,36,'DEMO  /  01',20,GREEN,'mono')
    a.line([(30,71),(1250,71)],EDGE)
    return im

@lru_cache(None)
def bot(n,blink,send):
    im=Image.new('RGBA',(440,420))
    a=Canvas(im)
    c=COLORS[n]
    shell=['#d6edff','#ffdae3'][n]
    shade=['#528ccb','#c44363'][n]
    # The two agents have distinct silhouettes and matching chest badges.
    if n:
        for x,s in [(49,-1),(171,1)]:
            a.d.polygon([(2*x,140),(2*(x+20*s),48),(2*(x-27*s),107)],fill=shell)
            a.line([(x,57),(x+14*s,34)],RED,5)
    else:
        a.line([(106,48),(106,22)],shell,4)
        a.oval(106,17,8,8,c)
        a.oval(106,15,4,3,WHITE)
    a.rect(68,121,84,68,32,shade)
    a.rect(68,120,84,60,27,shell)
    a.oval(110,161,27,27,BG,c)
    im.alpha_composite(logo(n,43),(177,279))
    for side in [0,1]:
        y=131 if send and side!=n else 153
        x=45+130*side
        a.rect(x-12,y-4,24,36,12,shade)
        a.rect(x-12,y-7,24,33,12,shell)
        a.rect(x-7,y+5,14,6,3,c)
    a.rect(25,65,170,49,17,shade)
    a.rect(28,71,164,36,11,c)
    a.rect(37,43,146,96,39,shade)
    a.rect(37,37,146,96,39,shell)
    off=-6 if n else 6
    a.rect(49+off,54,122,68,29,'#162038')
    a.rect(53+off,58,114,59,26,'#070e20')
    a.line([(71+off,64),(102+off,64)],'#2c3851',2)
    for x in [88+off*2,132+off*2]:
        if blink:
            a.rect(x-9,86,18,4,2,c)
        elif send:
            a.line([(x-9,92),(x,81),(x+9,92)],c,5)
        else:
            a.rect(x-6,75,12,23,6,c)
            a.oval(x-1,80,3,3,WHITE)
    return im

def render(base,zh,i,k):
    a=Canvas(base.copy())
    t=i*20+k
    saved=k>=11
    count=i+int(saved)
    sender=SENDERS[i]
    done=i==5 and saved
    messages=(['已打开周计划，共 4 项任务。','按负责人还是按任务汇总？','按任务列出，只保留未完成项。','已筛出两项待办。需要按优先级排序吗？','不用，保留原顺序。','两项待办：复核图表、补充图注。'] if zh else
              ['I found four tasks in the weekly plan.','Group by owner or by task?','By task. Only include open items.','Two open items. Sort by priority?','Keep the original order.','Open tasks: review charts, add captions.'])
    work=(['等待桌面进度','等待问题','确定汇总范围','等待筛选结果','确定排列顺序','等待最终回执'],
          ['读取周计划','核对汇总方式','等待答复','筛选未完成项','等待答复','整理两项待办']) if zh else (
          ['Awaiting progress','Listening','Choosing scope','Awaiting results','Choosing order','Awaiting report'],
          ['Reading plan','Checking scope','Awaiting reply','Filtering tasks','Awaiting reply','Preparing report'])
    def tr(en,cn):
        return cn if zh else en
    a.label(938,122,tr('SAVED','已保存')+f'  {count:02}',19,GREEN,'bold','rm')
    for n,x in enumerate([158,1122]):
        c=COLORS[n]
        active=n==sender
        moving=active and 4<=k<=10
        y=283+int(5*math.sin(t*.28+n*3))
        agent=bot(n,(t+n*9)%35==2,moving)
        a.im.paste(agent,((x-110)*2,(y-105)*2),agent)
        angle=(t*0.043+n*math.pi)
        for off in [0,math.pi]:
            a.oval(x+123*math.cos(angle+off),283+123*math.sin(angle+off),4,4,c)
        for j in range(-12,13):
            h=3+int((10 if active else 3)*(1+math.sin(t*.65+j*.85))*.5)
            a.rect(x+j*8-2,436-h,4,h*2,2,c if active else LINE[n])
        state=work[n][i]
        if done:
            state=tr('Report received','已收到回执') if not n else tr('Task complete','已完成任务')
        elif saved and not active:
            state=tr('Reading reply','读取答复') if n else tr('Reading update','读取消息')
        a.label(x,495,state,23,WHITE,'bold','mm',232)
        action=tr('Listening','等待消息')
        if active:
            action=(tr('Composing','正在整理') if k<4 else tr('Sending','正在发送') if k<9 else
                    tr('Saving','正在保存') if k<11 else tr('Saved','已保存'))
        elif saved:
            action=tr('Received','已接收')
        a.oval(x-99,556,5,5,GREEN if saved else c)
        a.label(x-82,556,action,18,GREEN if saved else c,'bold')
        file='SD-demo.txt' if sender else 'SD-demo.txt.'+str(1+int(i>=4))+'.txt'
        a.label(x,590,file if active or saved else '...',17,MUTED,'mono','mm')
    if k<9:
        x=824 if sender else 333
        y=168+77*i
        a.rect(x,y,122,65,16,TINT[sender],LINE[sender])
        for j in range(3):
            a.oval(x+39+j*22,y+33+4*math.sin(k*.85-j),5,5,COLORS[sender])
    for j in range(i+int(k>=9)):
        n=SENDERS[j]
        x=333+43*n
        y=168+77*j
        a.rect(x,y,570,69,13,TINT[n],LINE[n] if j==i else None)
        a.oval(x+19,y+19,5,5,COLORS[n])
        a.label(x+32,y+19,NAMES[n].lower(),16,COLORS[n],'bold')
        tag=['LOG','ASK 01','REPLY 01','ASK 02','REPLY 02','OK'][j]
        a.label(x+123,y+19,tag,16,MUTED,'mono')
        a.label(x+550,y+19,'10:20:'+TIMES[j],16,MUTED,'mono','rm')
        a.label(x+15,y+47,messages[j],21,WHITE,limit=538)
    if 4<=k<=10:
        start=1026 if sender else 254
        end=944 if sender else 334
        for q in reversed(range(9)):
            u=max(0,(k-4-q*.22)/6)
            x=start+(end-start)*u
            y=313+(202+i*77-313)*(u*u*(3-2*u))
            a.oval(x,y,8-q*.7,8-q*.7,WHITE if q==0 else COLORS[sender])
    for j in range(6):
        a.rect(32+j*204,667,193,5,2,EDGE)
        if j<=i:
            a.rect(32+j*204,667,193 if j<i or done else int(193*(k+1)/20),5,2,COLORS[SENDERS[j]])
    return a.im.resize((W,H),Image.Resampling.LANCZOS)

def build(lang):
    zh=lang=='zh'
    base=background(zh)
    path=OUT/('dialogue-'+lang)
    still=render(base,zh,5,19)
    still.save(path.with_suffix('.png'))
    if '--preview' in sys.argv:
        return
    palette=still.quantize(240)
    frames=[]
    for i in range(6):
        for k in range(20):
            frame=render(base,zh,i,k)
            frames.append(frame.quantize(palette=palette,dither=Image.Dither.NONE))
    frames[0].save(path.with_suffix('.gif'),save_all=True,append_images=frames[1:],
                   duration=[120]*119+[1720],loop=0,disposal=1,optimize=True)

if __name__=='__main__':
    for language in ['zh','en']:
        build(language)
