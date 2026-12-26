using System;
using System.IO;
using System.Diagnostics;
using System.IO.Pipes;
using System.Runtime.InteropServices;
using System.Security.AccessControl;
using System.Security.Principal;
using System.Text;
using System.Threading;
using System.Windows.Forms;
using System.Drawing;
using Microsoft.Win32.SafeHandles;

// The tray runs without elevation. Its only elevated peer is the one Dispatch
// process launched by this instance after interactive Windows consent.
internal static class Session {
    [DllImport("kernel32.dll")] static extern bool GetNamedPipeClientProcessId(SafePipeHandle h,out int pid);
    [DllImport("kernel32.dll")] static extern bool GetNamedPipeServerProcessId(SafePipeHandle h,out int pid);
    [DllImport("user32.dll")] static extern bool AllowSetForegroundWindow(int pid);
    static readonly int desktop=Process.GetCurrentProcess().SessionId;
    static readonly SecurityIdentifier user=WindowsIdentity.GetCurrent().User;
    static readonly string name="scaledive.Tray."+user.Value+"."+desktop+"."+Application.ExecutablePath.ToUpperInvariant().GetHashCode().ToString("x8");
    static readonly string gate=@"Local\"+name;
    static bool Peer(int id){
        using(var p=Process.GetProcessById(id))
            return p.SessionId==desktop && string.Equals(p.MainModule.FileName,Application.ExecutablePath,StringComparison.OrdinalIgnoreCase);
    }
    static NamedPipeServerStream Pipe(string key){
        var acl=new PipeSecurity();
        acl.SetAccessRuleProtection(true,false);
        acl.AddAccessRule(new PipeAccessRule(new SecurityIdentifier(WellKnownSidType.NetworkSid,null),PipeAccessRights.FullControl,AccessControlType.Deny));
        acl.AddAccessRule(new PipeAccessRule(user,PipeAccessRights.FullControl,AccessControlType.Allow));
        return new NamedPipeServerStream(key,PipeDirection.InOut,1,PipeTransmissionMode.Byte,PipeOptions.Asynchronous,4096,4096,acl);
    }
    public static void OpenSky() {
        Process.Start(new ProcessStartInfo(Path.Combine(Environment.SystemDirectory,"..","explorer.exe"),
            @"shell:AppsFolder\OpenAI.Codex_2p2nqsd0c76g0!Skydive"){UseShellExecute=true});
    }
    public static int Client(string action){
        if(action!="probe" && action!="submit" && action!="status" && action!="stop")return 11;
        using(var conn=new NamedPipeClientStream(".",name,PipeDirection.InOut,PipeOptions.None,TokenImpersonationLevel.Identification)){
            try {conn.Connect(700);} catch(TimeoutException){return 21;}
            int pid;
            if(!GetNamedPipeServerProcessId(conn.SafePipeHandle,out pid) || !Peer(pid))return 19;
            AllowSetForegroundWindow(pid);
            using(var reader=new StreamReader(conn,Encoding.ASCII)){
                string command=action=="submit"?Console.ReadLine():action;
                if(command==null || command.Length>6000 || (action=="submit" && command.Split(' ').Length!=3))return 11;
                byte[] bytes=Encoding.ASCII.GetBytes(command+"\n");
                conn.Write(bytes,0,bytes.Length);
                int code;
                return int.TryParse(reader.ReadLine(),out code)?code:16;
            }
        }
    }
    static void Serve(StreamReader replies,StreamWriter jobs,Process child) {
        using(var port=Pipe(name)){
            while(!child.HasExited){
                port.WaitForConnection();
                try{
                    int pid;
                    if(!GetNamedPipeClientProcessId(port.SafePipeHandle,out pid)||!Peer(pid))continue;
                    using(var reader=new StreamReader(port,Encoding.ASCII,false,4096,true))
                    using(var writer=new StreamWriter(port,Encoding.ASCII,4096,true){AutoFlush=true}){
                        var input=reader.ReadLineAsync();
                        if(!input.Wait(3000))continue;
                        string line=input.Result;
                        if(line==null || line.Length>6000)continue;
                        if(line=="stop"){writer.WriteLine("0");return;}
                        if(line=="status"){writer.WriteLine("0");continue;}
                        if(line!="probe" && line.Split(' ').Length!=3){writer.WriteLine("11");continue;}
                        AllowSetForegroundWindow(child.Id);
                        jobs.WriteLine(line);
                        string status=replies.ReadLine();
                        if(status=="open"){
                            OpenSky();
                            status=replies.ReadLine();
                        }
                        if(status==null)return;
                        writer.WriteLine(status);
                    }
                }catch(IOException){if(child.HasExited)return;}
                 catch(ArgumentException){}
                 catch(System.ComponentModel.Win32Exception){}
                 finally{
                     try{port.WaitForPipeDrain();}catch(IOException){}catch(InvalidOperationException){}
                     try{port.Disconnect();}catch(InvalidOperationException){}
                 }
            }
        }
    }
    public static int Host(string stalled=null) {
        bool created;
        using(var singleton=new Mutex(true,gate,out created)){
            if(!created)return 22;
            string key="scaledive-"+Guid.NewGuid().ToString("N");
            using(var pipe=Pipe(key)) {
                var connect=pipe.BeginWaitForConnection(null,null);
                var info=new ProcessStartInfo(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"Dispatch.exe"),
                     key+" "+Process.GetCurrentProcess().Id+(stalled==null?"":" "+stalled)){UseShellExecute=true,Verb="runas",WindowStyle=ProcessWindowStyle.Hidden};
                using(var child=Process.Start(info)){
                    if(!connect.AsyncWaitHandle.WaitOne(7000))return 19;
                    pipe.EndWaitForConnection(connect);
                    int id;
                    if(!GetNamedPipeClientProcessId(pipe.SafePipeHandle,out id) || id!=child.Id)return 19;
                    using(var reader=new StreamReader(pipe,Encoding.ASCII))
                    using(var writer=new StreamWriter(pipe,Encoding.ASCII){AutoFlush=true})
                    using(var tray=new NotifyIcon())
                    using(var menu=new ContextMenu())
                    using(var watch=new System.Windows.Forms.Timer()){
                        if(stalled!=null){
                            int recovery;
                            if(!int.TryParse(reader.ReadLine(),out recovery))return 19;
                            Console.WriteLine("stop-stalled "+recovery);
                            Console.Out.Flush();
                        }
                        if(reader.ReadLine()!="ready")return 19;
                        tray.Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
                        tray.Text="scaledive · 已授权，右键退出";
                        menu.MenuItems.Add("结束 scaledive 授权并退出",delegate{Application.ExitThread();});
                        tray.ContextMenu=menu;
                        tray.Visible=true;
                        var worker=new Thread(()=>{try{Serve(reader,writer,child);}catch(Exception){ /* close both peers */ }});
                        worker.IsBackground=true;
                        worker.SetApartmentState(ApartmentState.STA);
                        worker.Start();
                        watch.Interval=300;
                        watch.Tick+=delegate{if(!worker.IsAlive || child.HasExited)Application.ExitThread();};
                        watch.Start();
                        Application.Run();
                        tray.Visible=false;
                    }
                }
            }
        }
        return 0;
    }
}
