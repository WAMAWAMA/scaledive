using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Automation;

internal static class Signals {
    // Inspect only visible controls of the packaged app. No text is returned or stored.
    static int Prompt(string label,bool button){
        string s=(label??"").Trim().Replace("’","'").ToLowerInvariant();
        if(System.Text.RegularExpressions.Regex.IsMatch(s,
           @"(?:quota|credits?|usage limit|time limit|rate limit|included usage|message limit|额度|用量|配额|限额|使用上限|时长上限|积分).{0,35}(?:exhaust|exceed|insufficient|reached|reset|remaining|left|不足|不够|已用|剩余|耗尽|用尽|达到|重置|上限)|(?:out of|reached|hit|insufficient|no more|low on|run out|已达|超出|用完|剩余).{0,35}(?:quota|credits?|usage|limit|time left|额度|用量|配额|限额|使用上限|积分)|(?:purchase|buy|use additional|购买|额外使用).{0,12}(?:credits?|额度|积分)|(?:more time|minutes? left|分钟后重置|已达上限|达到上限)"))return 31;
        if(!button)return 0;
        if(System.Text.RegularExpressions.Regex.IsMatch(s,@"^(?:continue|resume|keep going|继续|继续执行|继续使用|继续运行|恢复任务)(?:\b.*|[（(].*)?$"))return 32;
        if(System.Text.RegularExpressions.Regex.IsMatch(s,@"^(?:retry|try again|重试|再试一次|重新尝试)$"))return 33;
        if(s=="stop" || s=="stop task" || s=="stop controlling computer" || s=="停止" || s=="停止任务" || s=="停止控制电脑")return 20;
        return 0;
    }
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h,int attribute,out int value,int size);
    static bool Hidden(int handle){
        if(handle==0)return false;
        IntPtr hwnd=new IntPtr(handle);
        int cloaked;
        return !IsWindowVisible(hwnd) || IsIconic(hwnd) ||
            (DwmGetWindowAttribute(hwnd,14,out cloaked,4)==0 && cloaked!=0);
    }
    static bool InputFailure(string label){
        string s=(label??"").Trim().TrimEnd('.','。').Replace("’","'").ToLowerInvariant();
        return s=="couldn't detect keyboard or mouse input" || s=="could not detect keyboard or mouse input" ||
            s=="未检测到键盘或鼠标输入" || s=="无法检测到键盘或鼠标输入" || s=="无法检测键盘或鼠标输入";
    }
    static bool StopButton(int code,string id){
        return code==20 || (code==0 && id=="Stop");
    }
    // The error banner and Stop toolbar may live in different WinUI windows.
    // Keep raw UI text out of the pipe. A retry never implies permission to click it.
    sealed class Scan {
        internal int retries,stops,retryPid,stopPid,retryWindow,stopWindow;
        internal bool input,confirm;
        internal AutomationElement stop;
        internal int Result(){
            if(confirm)return 32;
            if(retries==0)return stops>0?20:0;
            if(retries!=1 || !input)return 33;
            return stops==1 && stopPid==retryPid && stop!=null?36:35;
        }
    }
    internal static int Inspect(Func<int,bool> official){
        return Inspect(official,new Scan());
    }
    static int Inspect(Func<int,bool> official,Scan scan){
        bool visible=false,controls=false;
        var kinds=new OrCondition(
            new PropertyCondition(AutomationElement.ControlTypeProperty,ControlType.Button),
            new PropertyCondition(AutomationElement.ControlTypeProperty,ControlType.Text));
        foreach(var app in Process.GetProcessesByName("Skydive")){
            using(app){
                if(app.SessionId!=Process.GetCurrentProcess().SessionId || !official(app.Id))continue;
                var pid=new PropertyCondition(AutomationElement.ProcessIdProperty,app.Id);
                foreach(AutomationElement w in AutomationElement.RootElement.FindAll(TreeScope.Children,pid)){
                    var window=w.Current;
                    if(window.IsOffscreen || Hidden(window.NativeWindowHandle))continue;
                    bool winui=window.ClassName=="WinUIDesktopWin32WindowClass";
                    if(winui)visible=true;
                    bool failure=false,retry=false;
                    foreach(AutomationElement e in w.FindAll(TreeScope.Descendants,kinds)){
                        var c=e.Current;
                        if(c.ProcessId!=app.Id || c.IsOffscreen || c.IsPassword)continue;
                        controls=true;
                        bool button=c.ControlType==ControlType.Button;
                        if(button && !c.IsEnabled)continue;
                        int code=Prompt(c.Name,button);
                        if(code==31)return code;
                        if(code==32)scan.confirm=true;
                        if(!button && winui && InputFailure(c.Name))failure=true;
                        if(code==33){
                            scan.retries++;retry=true;
                            scan.retryPid=app.Id;scan.retryWindow=window.NativeWindowHandle;
                        }
                        if(button && (code==20 || c.AutomationId=="Stop")){
                            scan.stops++;scan.stopPid=app.Id;scan.stopWindow=window.NativeWindowHandle;
                            if(winui && StopButton(code,c.AutomationId))
                                scan.stop=e;
                        }
                    }
                    if(retry && failure)scan.input=true;
                }
            }
        }
        return visible && !controls?34:scan.Result();
    }
    // Optional, single-use startup recovery. No pipe request can trigger this.
    internal static int StopStalled(Func<int,bool> official,string target){
        try{
            Scan previous=null;
            for(int pass=0;pass<2;pass++){
                var current=new Scan();
                int code=Inspect(official,current);
                if(code!=36)return code==0?11:code;
                if(!Matches(target,current.retryPid,current.stopPid,current.retryWindow,current.stopWindow))return 11;
                if(previous!=null){
                    if(!Automation.Compare(previous.stop,current.stop))return 11;
                    var button=current.stop.Current;
                    if(!button.IsEnabled || button.IsOffscreen || !StopButton(Prompt(button.Name,true),button.AutomationId) ||
                        button.ProcessId!=current.stopPid || !official(button.ProcessId))return 11;
                    var action=(InvokePattern)current.stop.GetCurrentPattern(InvokePattern.Pattern);
                    action.Invoke();
                    return 0;
                }
                previous=current;
                Thread.Sleep(350);
            }
        }catch(Exception){return 18;}
        return 11;
    }
    static bool Matches(string target,int retryPid,int stopPid,int retryWindow,int stopWindow){
        return retryPid>0 && retryPid==stopPid && retryWindow!=0 && stopWindow!=0 &&
            retryWindow!=stopWindow && target==retryPid+":"+retryWindow+":"+stopWindow;
    }
}
