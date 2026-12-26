using System;
using System.IO;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;

// Six scallops with an iridescent rim, rendered independently for each DPI.
class IconArt {
    static readonly Color[] colors={Color.FromArgb(255,82,161),Color.FromArgb(163,56,255),
        Color.FromArgb(37,109,255),Color.FromArgb(8,221,252),Color.FromArgb(65,255,181),
        Color.FromArgb(255,222,58),Color.FromArgb(255,116,56)};
    static Color Mix(Color a,Color b,double t){
        t=Math.Max(0,Math.Min(1,t));
        return Color.FromArgb((int)(a.R+(b.R-a.R)*t),(int)(a.G+(b.G-a.G)*t),(int)(a.B+(b.B-a.B)*t));
    }
    static Bitmap Cloud(int width,bool small){
        var bmp=new Bitmap(width,width,PixelFormat.Format32bppArgb);
        int[] data=new int[width*width];
        for(int y=0;y<width;y++)for(int x=0;x<width;x++){
            double u=(x+.5)*128/width-64, v=(y+.5)*128/width-64;
            double angle=Math.Atan2(v,u);
            double lobe=Math.Cos(6*(angle+1.75));
            double radius=52.5+10.3*Math.Sqrt(.53+.47*lobe);
            double r=Math.Sqrt(u*u+v*v), edge=radius-r;
            if(edge<0)continue;
            double t=colors.Length*((angle+Math.PI*2+.20+.50*(r/62-1))/(2*Math.PI));
            int i=(int)t;
            Color c=Mix(colors[i%colors.Length],colors[(i+1)%colors.Length],t-i);
            c=Mix(c,Color.FromArgb(111,65,255),.62*Math.Pow(1-r/64,2));
            double rim=small?.20*Math.Exp(-edge*.3):.7*Math.Exp(-Math.Pow((edge-2)/3,2))+.23*Math.Exp(-Math.Pow((edge-7)/7,2));
            c=Mix(c,Color.White,rim);
            data[y*width+x]=c.ToArgb();
        }
        var rect=new Rectangle(0,0,width,width);
        var pixels=bmp.LockBits(rect,ImageLockMode.WriteOnly,PixelFormat.Format32bppArgb);
        Marshal.Copy(data,0,pixels.Scan0,data.Length);
        bmp.UnlockBits(pixels);
        return bmp;
    }
    static byte[] Render(int n) {
        int size=Math.Max(n*3,256);
        using(var src=Cloud(size,n<=24))
        using(var g=Graphics.FromImage(src)){
            g.SmoothingMode=SmoothingMode.AntiAlias;
            float scale=size/128f;
            g.ScaleTransform(scale,scale);
            if(n<=24){g.TranslateTransform(-6.4f,-6.4f);g.ScaleTransform(1.1f,1.1f);}
            using(var mark=new GraphicsPath())
            using(var brush=new LinearGradientBrush(new Point(62,38),new Point(62,92),
                Color.FromArgb(10,43,84),Color.FromArgb(19,3,78))){
                mark.AddBezier(41,54,37,44,45,36,55,40);
                mark.AddLine(55,40,84,50);
                mark.AddBezier(84,50,94,54,94,66,84,70);
                mark.AddLine(84,70,76,73);
                mark.AddBezier(76,73,74,74,73,75,73,77);
                mark.AddLine(73,77,70,85);
                mark.AddBezier(70,85,67,95,54,95,51,85);
                mark.CloseFigure();
                using(var highlight=new Pen(Color.FromArgb(95,255,255,255),1.9f))
                    g.DrawPath(highlight,mark);
                g.FillPath(brush,mark);
            }
            using(var dest=new Bitmap(n,n,PixelFormat.Format32bppArgb))
            using(var down=Graphics.FromImage(dest))
            using(var ms=new MemoryStream()){
                down.InterpolationMode=InterpolationMode.HighQualityBicubic;
                down.PixelOffsetMode=PixelOffsetMode.HighQuality;
                down.DrawImage(src,new Rectangle(0,0,n,n),0,0,src.Width,src.Height,GraphicsUnit.Pixel);
                dest.Save(ms,ImageFormat.Png);
                return ms.ToArray();
            }
        }
    }
    static void Main(string[] args) {
        var dir=args[0]; Directory.CreateDirectory(dir);
        File.WriteAllBytes(Path.Combine(dir,"scaledive.png"),Render(256));
        int[] sizes={16,20,24,32,40,48,64,128,256};
        byte[][] parts=Array.ConvertAll(sizes,Render);
        using(var w=new BinaryWriter(File.Create(Path.Combine(dir,"scaledive.ico")))){
            w.Write((short)0);w.Write((short)1);w.Write((short)sizes.Length);
            int pos=6+16*sizes.Length;
            for(int i=0;i<sizes.Length;i++){
                w.Write((byte)sizes[i]);w.Write((byte)sizes[i]);w.Write((short)0);
                w.Write((short)1);w.Write((short)32);w.Write(parts[i].Length);w.Write(pos);pos+=parts[i].Length;
            }
            foreach(var bytes in parts)w.Write(bytes);
        }
    }
}
