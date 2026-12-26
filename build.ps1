$ErrorActionPreference = 'Stop'
$framework = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319'
$plugin = Join-Path $PSScriptRoot 'plugins\scaledive'
$generator=Join-Path $PSScriptRoot 'IconArt.exe'
& "$framework\csc.exe" /nologo /target:exe /platform:x64 /codepage:65001 "/out:$generator" "$PSScriptRoot\IconArt.cs"
if ($LASTEXITCODE) {throw "Icon compiler failed"}
& $generator "$plugin\assets"
if ($LASTEXITCODE) {throw "Icon generator failed"}
foreach ($name in 'Dispatch','Receipt','Focus') {
    $sources = @("$PSScriptRoot\$name.cs")
    if ($name -eq "Receipt") { $sources += "$PSScriptRoot\Session.cs" }
    if ($name -in "Focus","Dispatch") { $sources += "$PSScriptRoot\Keyboard.cs","$PSScriptRoot\Signals.cs" }
    & "$framework\csc.exe" /nologo /target:winexe "/win32icon:$plugin\assets\scaledive.ico" /platform:x64 /codepage:65001 /optimize+ /warnaserror+ "/out:$plugin\$name.exe" "/reference:$framework\WPF\UIAutomationClient.dll" "/reference:$framework\WPF\UIAutomationTypes.dll" "/reference:$framework\WPF\WindowsBase.dll" @sources
    if ($LASTEXITCODE) { throw "Failed to build $name" }
}
