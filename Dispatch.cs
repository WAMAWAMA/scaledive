using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Automation;
using System.IO;
using System.IO.Pipes;
using System.Security.Principal;
using Microsoft.Win32.SafeHandles;

// Only the packaged Skydive editor is supported. No file or shell commands.
internal static class Dispatch {
    [DllImport("kernel32.dll")] static extern bool GetNamedPipeServerProcessId(SafePipeHandle h,out int pid);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr window);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out int id);
    [DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);
    [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(int access, bool inherit, int pid);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
    [DllImport("advapi32.dll")] static extern bool OpenProcessToken(IntPtr process,uint access,out IntPtr token);
    [DllImport("advapi32.dll")] static extern bool GetTokenInformation(IntPtr token,int kind,IntPtr buffer,int size,out int used);
    [DllImport("kernel32.dll", CharSet=CharSet.Unicode)]
    static extern int GetPackageFamilyName(IntPtr h, ref int len, StringBuilder name);


    static int Foreground() {
        int id;
        GetWindowThreadProcessId(GetForegroundWindow(),out id);
        return id;
    }
    static bool IsSkydive(int id) {
        if (id<=0 || !Process.GetProcessById(id).ProcessName.Equals("Skydive",StringComparison.OrdinalIgnoreCase))
            return false;
        IntPtr h=OpenProcess(4096,false,id);
        try {
            var s=new StringBuilder(256);
            int n=256;
            return GetPackageFamilyName(h,ref n,s)==0 && s.ToString()=="OpenAI.Codex_2p2nqsd0c76g0";
        } finally { CloseHandle(h); }
    }
    // A lower-integrity UIA client may see only the WinUI host panes.
    // Query the mandatory label only. An unavailable label is not evidence of denial.
    static int Integrity(int id) {
        const int TokenIntegrityLevel=25, TokenQuery=8, ProcessQueryLimitedInformation=4096;
        IntPtr process=OpenProcess(ProcessQueryLimitedInformation,false,id);
        if(process==IntPtr.Zero)return -1;
        IntPtr token=IntPtr.Zero,buffer=IntPtr.Zero;
        try {
            if(!OpenProcessToken(process,TokenQuery,out token))return -1;
            int size=2*IntPtr.Size+SecurityIdentifier.MaxBinaryLength,used;
            buffer=Marshal.AllocHGlobal(size);
            if(!GetTokenInformation(token,TokenIntegrityLevel,buffer,size,out used))return -1;
            var label=new SecurityIdentifier(Marshal.ReadIntPtr(buffer)).Value;
            int level;
            return label.StartsWith("S-1-16-",StringComparison.Ordinal) &&
                int.TryParse(label.Substring(7),out level) ? level : -1;
        } finally {
            if(buffer!=IntPtr.Zero)Marshal.FreeHGlobal(buffer);
            if(token!=IntPtr.Zero)CloseHandle(token);
            CloseHandle(process);
        }
    }
    static bool LowerIntegrity(int caller,int target) {
        return caller>=0 && target>caller;
    }
    static AutomationElement Find(AutomationElement window,string name) {
        return window.FindFirst(TreeScope.Descendants,new PropertyCondition(AutomationElement.AutomationIdProperty,name));
    }
    static bool Busy(AutomationElement window) {
        var stop=Find(window,"Stop");
        return stop!=null && !stop.Current.IsOffscreen && stop.Current.IsEnabled;
    }
    static void ActivateComposer() {
        foreach(var app in Process.GetProcessesByName("Skydive")) {
            if (!IsSkydive(app.Id)) continue;
            var test=new PropertyCondition(AutomationElement.ProcessIdProperty,app.Id);
            foreach(AutomationElement w in AutomationElement.RootElement.FindAll(TreeScope.Children,test)) {
                if (w.Current.ClassName!="WinUIDesktopWin32WindowClass" || w.Current.IsOffscreen || Busy(w)) continue;
                var edit=Find(w,"TaskText");
                if(edit==null || edit.Current.IsOffscreen || !edit.Current.IsKeyboardFocusable)continue;
                SetForegroundWindow(new IntPtr(w.Current.NativeWindowHandle));
                return;
            }
        }
    }
    static AutomationElement Editor(int id) {
        var e=AutomationElement.FocusedElement;
        if (e==null || e.Current.ControlType!=ControlType.Edit) {
            var w=AutomationElement.FromHandle(GetForegroundWindow());
            if(w==null || w.Current.ProcessId!=id) return null;
            e=Find(w,"TaskText");
            if(e==null || e.Current.IsOffscreen || !e.Current.IsKeyboardFocusable || Foreground()!=id) return null;
            e.SetFocus();
            Thread.Sleep(100);
        }
        var c=e.Current;
        return c.ProcessId==id && c.ControlType==ControlType.Edit && !c.IsPassword &&
            c.HasKeyboardFocus && c.IsEnabled && !c.IsOffscreen &&
            (c.AutomationId=="TaskText" || c.Name=="Control computer") ? e : null;
    }
    // WinUI may replace the text peer when the one-line composer expands.
    // Always re-query and require a stable match. Never replace a nonempty draft.
    static int SubmitExact(int id,string text,DateTime limit,Process owner){
        int stable=0,last=23;
        for(int i=0;i<45;i++){
            Thread.Sleep(135);
            if(owner.HasExited || DateTime.UtcNow>=limit)return 11;
            if(Foreground()!=id){
                stable=0;last=23;
                if(i==8)ActivateComposer();
                continue;
            }
            try{
                var hwnd=GetForegroundWindow();
                var edit=Editor(id);
                if(edit==null){stable=0;last=23;continue;}
                var value=(ValuePattern)edit.GetCurrentPattern(ValuePattern.Pattern);
                if(value.Current.IsReadOnly || value.Current.Value!=text){
                    stable=0;last=24;continue;
                }
                bool clear=true;
                foreach(int k in new int[]{13,16,17,18,32,91,92}) if(GetAsyncKeyState(k)<0)clear=false;
                if(!clear){stable=0;last=25;continue;}
                if(++stable<4)continue;
                var win=AutomationElement.FromHandle(hwnd);
                if(win==null || win.Current.ProcessId!=id || !IsSkydive(id) || Busy(win))return 20;
                if(owner.HasExited || DateTime.UtcNow>=limit)return 11;
                if(value.Current.Value!=text || !edit.Current.HasKeyboardFocus || GetForegroundWindow()!=hwnd){
                    stable=0;last=23;continue;
                }
                return Keyboard.Send(false);
            }catch(ElementNotAvailableException){stable=0;last=23;}
             catch(InvalidOperationException){stable=0;last=23;}
        }
        return last;
    }
    static int Send(string line,Action open) {
        try {
            if(line=="probe")return Signals.Inspect(IsSkydive);
            string[] args=line.Split(' ');
            if (args.Length!=3) return 11;
            var limit=new DateTime(long.Parse(args[1]),DateTimeKind.Utc);
            var owner=Process.GetProcessById(int.Parse(args[2]));
            if (DateTime.UtcNow>=limit || limit>DateTime.UtcNow.AddSeconds(301) || owner.HasExited || owner.ProcessName!="Receipt") return 11;
            bool resume=args[0].StartsWith("resume:",StringComparison.Ordinal);
            string text=Encoding.UTF8.GetString(Convert.FromBase64String(resume?args[0].Substring(7):args[0]));
            if (string.IsNullOrWhiteSpace(text) || text.Length>1200 || Array.Exists(text.ToCharArray(),char.IsControl)) return 11;
            if(!string.Equals(Path.GetDirectoryName(owner.MainModule.FileName),AppDomain.CurrentDomain.BaseDirectory.TrimEnd((char)92),StringComparison.OrdinalIgnoreCase))return 11;
            if(!IsSkydive(Foreground()))open();
            int id=0;
            AutomationElement e=null;
            bool seen=false,denied=false;
            for(int i=0;i<90 && e==null;i++) {
                Thread.Sleep(150);
                if(owner.HasExited || DateTime.UtcNow>=limit)return 11;
                id=Foreground();
                if(i==20 && !seen && !IsSkydive(id)) {
                    ActivateComposer();
                    continue;
                }
                if(IsSkydive(id)) {
                    try { e=Editor(id); } catch(ElementNotAvailableException) { }
                    if(!seen && e==null && LowerIntegrity(Integrity(Process.GetCurrentProcess().Id),Integrity(id))){
                        denied=true;
                        break;
                    }
                    seen=true;
                }
            }
            int prompt=Signals.Inspect(IsSkydive);
            if(prompt!=0 && prompt!=34)return prompt;
            if(denied)return 17;
            if(e==null) return seen?12:13;
            var window=AutomationElement.FromHandle(GetForegroundWindow());
            if(window==null || window.Current.ProcessId!=id || Busy(window)) return 20;
            var value=(ValuePattern)e.GetCurrentPattern(ValuePattern.Pattern);
            if(value.Current.IsReadOnly) return 14;
            var draft=value.Current.Value;
            if(draft.Length!=0 && (!resume || draft!=text))return 14;
            if (Foreground()!=id || !e.Current.HasKeyboardFocus || DateTime.UtcNow>=limit || owner.HasExited) return 13;
            if(draft.Length==0){
                if(value.Current.Value.Length!=0)return 14;
                value.SetValue(text);
            }
            return SubmitExact(id,text,limit,owner);
        } catch(UnauthorizedAccessException) {return 17;}
          catch(Exception) {return 18;}
    }
    [STAThread] static int Main(string[] args) {
        try {
            if(args.Length==0){
                string line=Console.ReadLine();
                return Send(line,()=>{Console.WriteLine("open");Console.Out.Flush();});
            }
            if((args.Length!=2 && args.Length!=3) || !System.Text.RegularExpressions.Regex.IsMatch(args[0],@"^scaledive-[a-f0-9]{32}$"))return 11;

            using(var pipe=new NamedPipeClientStream(".",args[0],PipeDirection.InOut,PipeOptions.None,TokenImpersonationLevel.Identification)) {
                pipe.Connect(5000);
                int pid;
                if(!GetNamedPipeServerProcessId(pipe.SafePipeHandle,out pid) || pid!=int.Parse(args[1]))return 11;
                var host=Process.GetProcessById(pid);
                if(host.ProcessName!="Receipt" || Path.GetDirectoryName(host.MainModule.FileName)!=AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\'))return 11;
                using(var reader=new StreamReader(pipe,Encoding.ASCII))
                using(var writer=new StreamWriter(pipe,Encoding.ASCII){AutoFlush=true}){
                    if(args.Length==3)writer.WriteLine(Signals.StopStalled(IsSkydive,args[2]));
                    writer.WriteLine("ready");
                    while(!host.HasExited){
                        string line=reader.ReadLine();
                        if(line==null || host.HasExited || line.Length>6000)break;
                        int code=Send(line,()=>writer.WriteLine("open"));
                        writer.WriteLine(code);
                    }
                }
            }
            return 0;
        }catch(Exception){return 18;}
    }
}
