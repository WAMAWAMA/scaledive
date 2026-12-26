using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;


// This unprivileged helper never receives the task and cannot submit text.
internal static class Focus {
    const string Family="OpenAI.Codex_2p2nqsd0c76g0";
    const string ClassName="WinUIDesktopWin32WindowClass";
    [ComImport, Guid("2E941141-7F97-4756-BA1D-9DECDE894A3D"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IActivation {
        [PreserveSig] int ActivateApplication([MarshalAs(UnmanagedType.LPWStr)]string app,
            [MarshalAs(UnmanagedType.LPWStr)]string arguments,uint options,out uint process);
    }
    delegate bool EnumWindow(IntPtr window, IntPtr data);
    [DllImport("user32.dll")] static extern bool EnumWindows(EnumWindow callback,IntPtr data);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr w);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr w);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr window);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h,out int pid);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr h,StringBuilder sb,int len);
    [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(int access,bool inherit,int pid);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
    [DllImport("kernel32.dll",CharSet=CharSet.Unicode)] static extern int GetPackageFamilyName(IntPtr h,ref int len,StringBuilder sb);

    static bool Official(int pid){
        if(pid<=0)return false;
        using(var p=Process.GetProcessById(pid)){
            if(!p.ProcessName.Equals("Skydive",StringComparison.OrdinalIgnoreCase))return false;
        }
        var h=OpenProcess(4096,false,pid);
        if(h==IntPtr.Zero)return false;
        try {
            var s=new StringBuilder(256);int n=s.Capacity;
            return GetPackageFamilyName(h,ref n,s)==0 && s.ToString()==Family;
        }finally{CloseHandle(h);}
    }
    static bool Composer(IntPtr w){
        if(w==IntPtr.Zero || !IsWindowVisible(w) || IsIconic(w))return false;
        var s=new StringBuilder(128);
        GetClassName(w,s,s.Capacity);
        if(s.ToString()!=ClassName)return false;
        int pid; GetWindowThreadProcessId(w,out pid);
        try{return Official(pid);}catch(Exception){return false;}
    }
    static bool Ready(int milliseconds){
        var clock=Stopwatch.StartNew();
        do{
            IntPtr w=GetForegroundWindow();
            if(Composer(w)){
                Thread.Sleep(160);
                if(GetForegroundWindow()==w && Composer(w))return true;
            }
            Thread.Sleep(70);
        }while(clock.ElapsedMilliseconds<milliseconds);
        return false;
    }
    static bool ActivateVisible(){
        IntPtr target=IntPtr.Zero;
        int count=0;
        EnumWindows(delegate(IntPtr w, IntPtr unused){
            if(Composer(w)){target=w; count++;}
            return true;
        },IntPtr.Zero);
        if(count!=1 || !Composer(target))return false;
        SetForegroundWindow(target);
        return Ready(600);
    }
    static bool ActivateApp(){
        var cls=Type.GetTypeFromCLSID(new Guid("45BA127D-10A8-46EA-8AB7-56EA9078943C"));
        var api=(IActivation)Activator.CreateInstance(cls);
        try {
            uint pid;
            int result=api.ActivateApplication(Family+"!Skydive",null,0,out pid);
            return result>=0 && Ready(3000);
        }finally{Marshal.ReleaseComObject(api);}
    }
    [DllImport("user32.dll")] static extern bool RegisterHotKey(IntPtr window,int id,uint modifiers,uint key);
    [DllImport("user32.dll")] static extern bool UnregisterHotKey(IntPtr window,int id);
    [DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);
    static bool Shortcut(bool reopen=false){
        // Never synthesize a configurable sequence. Only the confirmed stock app shortcut.
        var path=System.IO.Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),".codex","skydive-tested-shortcut.json");
        if(!System.IO.File.Exists(path) || System.IO.File.ReadAllText(path).Trim()!="{\"modifiers\":6,\"key\":32}")return false;
        bool running=false;
        foreach(var app in Process.GetProcessesByName("Skydive")){
            using(app)if(Official(app.Id) && app.SessionId==Process.GetCurrentProcess().SessionId)running=true;
        }
        if(!running)return false;
        if(RegisterHotKey(IntPtr.Zero,41,6,32)){
            UnregisterHotKey(IntPtr.Zero,41);
            return false;
        }
        for(int i=0;i<25;i++){
            bool clear=true;
            foreach(int k in new int[]{1,2,13,16,17,18,32,91,92})if(GetAsyncKeyState(k)<0)clear=false;
            if(clear)break;
            if(i==24)return false;
            Thread.Sleep(80);
        }
        var w=GetForegroundWindow();
        if(w==IntPtr.Zero)return false;
        if(Composer(w) && !reopen)return Ready(300);
        if(GetForegroundWindow()!=w || Keyboard.Send(true)!=0)return false;
        return Ready(2600) && GetAsyncKeyState(17)>=0 && GetAsyncKeyState(16)>=0 && GetAsyncKeyState(32)>=0;
    }
    static int BeforeInput(){
        var prompt=Signals.Inspect(Official);
        if(prompt!=0 && prompt!=34)return prompt;
        foreach(int key in new int[]{13,16,17,18,32,91,92})
            if(GetAsyncKeyState(key)<0)return 25;
        return 0;
    }
    [STAThread] static int Main(string[] args){
        try{
            if(args.Length!=0){
                if(args.Length!=1)return 11;
                if(args[0]=="reopen")return Shortcut(true)?4:13;
                if(args[0]=="probe")return Signals.Inspect(Official);
                if(args[0]=="before")return BeforeInput();
                return 11;
            }
            if(Ready(150))return 0;
            if(ActivateVisible())return 1;

            if(ActivateApp())return 2;
            if(ActivateVisible())return 3;
            if(Shortcut())return 4;
            return 13;
        }catch(Exception){return 18;}
    }
}
