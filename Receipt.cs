using System;
using System.Drawing;
using System.Text;
using System.Threading;
using System.Windows.Forms;

// Small, task-specific return target. No clipboard, keystroke recording or screen capture.
internal sealed class Receipt : Form {
    readonly TextBox input=new TextBox();
    readonly Label label=new Label();
    readonly System.Windows.Forms.Timer timer=new System.Windows.Forms.Timer();
    readonly DateTime limit;
    volatile bool ended;
    bool done;
    static void Emit(string message) {Console.WriteLine(message);Console.Out.Flush();}
    void Finish(string message) {
        if(done)return;
        done=true;
        Emit(message);
        Close();
    }
    void Submit() {
        string text=input.Text.Trim().Replace((char)0xff5c,'|');
        var parts=text.Split(new char[]{'|'},3);
        if(parts.Length!=3 || (parts[0]!="OK" && parts[0]!="STOP") || String.IsNullOrWhiteSpace(parts[1]) || String.IsNullOrWhiteSpace(parts[2])){
            label.Text="请填写 OK|操作|结果 或 STOP|已做|原因";
            return;
        }
        Finish("receipt "+Convert.ToBase64String(Encoding.UTF8.GetBytes(text)));
    }
    protected override bool ShowWithoutActivation {get{return true;}}
    Receipt(string id,int seconds){
        limit=DateTime.UtcNow.AddSeconds(seconds);
        Text="scaledive  "+id;
        Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        Font=new Font("Microsoft YaHei UI",9);
        AutoScaleMode=AutoScaleMode.Dpi;
        ClientSize=new Size(365,74);
        FormBorderStyle=FormBorderStyle.FixedDialog;
        StartPosition=FormStartPosition.Manual;
        MaximizeBox=false; TopMost=true; BackColor=Color.White;
        label.Text="等待 Skydive 自动回传 · 无需填写";
        label.ForeColor=Color.Teal;
        label.SetBounds(10,8,285,23);
        input.SetBounds(11,36,268,27);
        input.MaxLength=320;
        input.AccessibleName="回执 OK|操作|结果 或 STOP|已做|原因";
        var submit=new Button{Text="回传",Bounds=new Rectangle(287,34,68,28),BackColor=Color.Teal,ForeColor=Color.White,FlatStyle=FlatStyle.Flat};
        submit.Click+=delegate { Submit(); };
        var cancel=new LinkLabel{Text="取消接收",Bounds=new Rectangle(289,8,72,23)};
        cancel.Click+=delegate{Finish("cancelled");};
        Controls.AddRange(new Control[]{label,input,submit,cancel});
        AcceptButton=submit;
        FormClosing+=(sender,e)=>{
            if(!done && e.CloseReason==CloseReason.UserClosing) {
                e.Cancel=true;
                WindowState=FormWindowState.Minimized;
            }
        };
        Shown+=delegate {
            var area=Screen.PrimaryScreen.WorkingArea;
            Location=new Point(area.Right-Width-14,area.Bottom-Height-14);
            timer.Interval=250;
            timer.Tick+=delegate {
                if(ended) Finish("cancelled");
                else if(DateTime.UtcNow>=limit) Finish("timeout");
            };
            timer.Start();
            new Thread(()=>{try{Console.ReadLine();}finally{ended=true;}}){IsBackground=true}.Start();
            Emit("ready");
        };
    }
    [STAThread] static int Main(string[] args) {
        try {
            if(args.Length==1 && args[0]=="session")return Session.Host();
            if(args.Length==3 && args[0]=="session" && args[1]=="--stop-stalled"){
                if(!System.Text.RegularExpressions.Regex.IsMatch(args[2],@"\A[0-9]{1,10}:[0-9]{1,10}:[0-9]{1,10}\z"))return 11;
                return Session.Host(args[2]);
            }
            if(args.Length==1 && args[0]!="open")return Session.Client(args[0]);
            if(args.Length==1 && args[0]=="open"){Session.OpenSky();return 0;}
            if(args.Length!=2)return 1;
            if(args[1]=="headless"){Emit("ready");Console.ReadLine();return 0;}
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new Receipt(args[0],int.Parse(args[1])));
            return 0;
        } catch(Exception){return 19;}
    }
}
