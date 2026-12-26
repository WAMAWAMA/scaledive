# Offline integration. Compile a private copy without RunAs and use only expired requests.
$ErrorActionPreference='Stop'
$root=Split-Path $PSScriptRoot -Parent
$fixture=Join-Path $root '.test-home\native'
New-Item -ItemType Directory -Path $fixture -Force | Out-Null
New-Item -ItemType Directory -Path "$fixture\plugins\scaledive" -Force | Out-Null
foreach ($file in 'build.ps1','IconArt.cs','Dispatch.cs','Receipt.cs','Focus.cs','Keyboard.cs','Signals.cs') {Copy-Item -LiteralPath "$root\$file" -Destination $fixture -Force}
$source=(Get-Content -Raw -Encoding UTF8 "$root\Session.cs").Replace('Verb="runas",','')
$offline=(Get-Content -Raw -Encoding UTF8 "$root\Signals.cs").Replace('Process.GetProcessesByName("Skydive")','new Process[0]')
if($offline.Contains('GetProcessesByName')){throw 'Offline test must not inspect Skydive'}
Set-Content "$fixture\Signals.cs" -Encoding utf8 -Value $offline
if ($source.Contains('runas')) {throw 'Offline test must run unprivileged'}
Set-Content "$fixture\Session.cs" -Encoding utf8 -Value $source
& "$fixture\build.ps1"
foreach ($name in 'Dispatch','Focus') {
    $binary=[Reflection.Assembly]::Load([IO.File]::ReadAllBytes("$fixture\plugins\scaledive\$name.exe"))
    if($name -eq 'Focus'){
        $prompt=$binary.GetType('Signals').GetMethod('Prompt',[Reflection.BindingFlags]'Static,NonPublic')
        foreach($case in @(
            @('Continue',$true,32),@('继续',$true,32),@('Retry',$true,33),@('再试一次',$true,33),
            @('Continue',$false,0),@('额度不足，继续使用',$false,31),@('Usage limit reached',$false,31),
            @("You've hit your limit",$false,31),@('Buy credits',$true,31),@('Stop',$true,20),@('Hello',$false,0)
        )){
            if($prompt.Invoke($null,@($case[0],$case[1])) -ne $case[2]){throw "Bad prompt classification $($case[0])"}
        }
        'PASS quota and confirmation labels'
    }
    $method=$binary.GetType('Keyboard').GetMethod('Sequence',[Reflection.BindingFlags]'Static,NonPublic')
    $ptr=[Runtime.InteropServices.Marshal]::AllocHGlobal(40)
    try {
        foreach ($shortcut in $false,$true) {
            $keys=$method.Invoke($null,@($shortcut))
            $expected=if($shortcut){17,16,32,32,16,17}else{13,13}
            if($keys.Length -ne $expected.Length){throw 'Bad sequence length'}
            for($i=0;$i -lt $keys.Length;$i++){
                $key=$keys[$i]
                if([Runtime.InteropServices.Marshal]::SizeOf($key) -ne 40){throw 'Bad INPUT size'}
                [Runtime.InteropServices.Marshal]::StructureToPtr($key,$ptr,$false)
                $flags=if($i -ge $keys.Length/2){2}else{0}
                if([Runtime.InteropServices.Marshal]::ReadInt32($ptr,0) -ne 1 -or
                   [Runtime.InteropServices.Marshal]::ReadInt16($ptr,8) -ne $expected[$i] -or
                   [Runtime.InteropServices.Marshal]::ReadInt32($ptr,12) -ne $flags -or
                   [Runtime.InteropServices.Marshal]::ReadInt32($ptr,16) -ne 0){throw "Bad KEYBDINPUT $name $i"}
            }
        }
    } finally {[Runtime.InteropServices.Marshal]::FreeHGlobal($ptr)}
    "PASS $name x64 key sequence including KEYEVENTF_KEYUP"
}
$exe="$fixture\plugins\scaledive\Receipt.exe"
function Start-LocalFixture([string]$arguments) {
    $info=[System.Diagnostics.ProcessStartInfo]::new($exe,$arguments)
    $info.UseShellExecute=$false
    $info.RedirectStandardInput=$true
    $info.RedirectStandardOutput=$true
    $p=[System.Diagnostics.Process]::Start($info)
    $line=$p.StandardOutput.ReadLineAsync()
    if(!$line.Wait(8000) -or $line.Result -ne 'ready'){ $p.StandardInput.Close();throw 'Fixture failed to start' }
    return $p
}
$tray=Start-Process -FilePath $exe -ArgumentList 'session' -PassThru -WindowStyle Hidden
function Invoke-LocalClient([string]$op) {
    $info=[System.Diagnostics.ProcessStartInfo]::new($exe,$op)
    $info.UseShellExecute=$false
    $info.RedirectStandardInput=$true
    $client=[System.Diagnostics.Process]::Start($info)
    if($op -eq 'submit'){$client.StandardInput.WriteLine("invalid 0 $($client.Id)")}
    $client.StandardInput.Close()
    if(!$client.WaitForExit(4000)){throw 'No client reply'}
    return $client.ExitCode
}
try {
    Start-Sleep -Milliseconds 900
    if($tray.HasExited){throw "Already exited "}; if((Invoke-LocalClient 'status') -ne 0){throw 'Not connected'}
    if((Invoke-LocalClient 'probe') -notin 0,18,20,31,32,33,34){throw 'Bad probe reply'}
    foreach($n in 1..8){
        if((Invoke-LocalClient 'submit') -ne 11){throw "Wrong reply $n"}
    }
    if($tray.HasExited -or (Invoke-LocalClient 'status') -ne 0){throw 'Lost resident helper'}
    'PASS 8 separate clients, expired requests rejected, still running'
}finally{
    $stop=Invoke-LocalClient 'stop'
    if(!$tray.WaitForExit(3000)){throw 'Did not stop'}
    if ($stop -ne 0) {throw "Stop failed: $stop"}
}
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
$p=Start-LocalFixture '123456789abc 30'
try{
    $test=[System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::ProcessIdProperty,$p.Id)
    $w=[System.Windows.Automation.AutomationElement]::RootElement.FindFirst([System.Windows.Automation.TreeScope]::Children,$test)
    $edit=$w.FindFirst([System.Windows.Automation.TreeScope]::Descendants,[System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::ControlTypeProperty,[System.Windows.Automation.ControlType]::Edit))
    $msg='OK|本地模拟|模拟通过'
    $edit.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern).SetValue($msg)
    $button=$w.FindFirst([System.Windows.Automation.TreeScope]::Descendants,[System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::NameProperty,'回传'))
    $button.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
    $line=$p.StandardOutput.ReadLineAsync()
    if(!$line.Wait(4000) -or $line.Result -ne ('receipt '+[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($msg)))){throw 'Wrong receipt'}
    'PASS local receipt window and UTF-8 return'
}finally{$p.StandardInput.Close()}
