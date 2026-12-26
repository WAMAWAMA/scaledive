using System;
using System.Diagnostics;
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
        if(s=="stop" || s=="停止" || s=="停止任务")return 20;
        return 0;
    }
    internal static int Inspect(Func<int,bool> official){
        int result=0;
        bool visible=false,controls=false;
        var kinds=new OrCondition(
            new PropertyCondition(AutomationElement.ControlTypeProperty,ControlType.Button),
            new PropertyCondition(AutomationElement.ControlTypeProperty,ControlType.Text));
        foreach(var app in Process.GetProcessesByName("Skydive")){
            using(app){
                if(app.SessionId!=Process.GetCurrentProcess().SessionId || !official(app.Id))continue;
                var pid=new PropertyCondition(AutomationElement.ProcessIdProperty,app.Id);
                foreach(AutomationElement w in AutomationElement.RootElement.FindAll(TreeScope.Children,pid)){
                    if(w.Current.IsOffscreen)continue;
                    if(w.Current.ClassName=="WinUIDesktopWin32WindowClass")visible=true;
                    foreach(AutomationElement e in w.FindAll(TreeScope.Descendants,kinds)){
                        var c=e.Current;
                        if(c.ProcessId!=app.Id || c.IsOffscreen || c.IsPassword)continue;
                        controls=true;
                        bool button=c.ControlType==ControlType.Button;
                        if(button && !c.IsEnabled)continue;
                        int code=Prompt(c.Name,button);
                        if(code==31)return code;
                        if(code==32 || (code==33 && result!=32))result=code;
                        if(result==0 && button && (code==20 || c.AutomationId=="Stop"))result=20;
                    }
                }
            }
        }
        return visible && !controls?34:result;
    }
}
