$ErrorActionPreference='Stop'
$pkg=Get-AppxPackage -Name OpenAI.Codex | Select-Object -First 1
if (!$pkg) {throw 'Install the Windows ChatGPT app with Skydive first.'}
$cli=Join-Path $pkg.InstallLocation 'app\resources\codex.exe'
if (!(Test-Path -LiteralPath $cli)) {throw 'Missing bundled Codex CLI.'}
if ([int](& node -p 'process.versions.node.split(".")[0]') -lt 20) {throw 'Node.js 20+ required.'}
& "$PSScriptRoot\build.ps1"
$homePath=if($env:CODEX_HOME){$env:CODEX_HOME}else{Join-Path $env:USERPROFILE '.codex'}
$config=Join-Path $homePath 'config.toml'
if (!(Test-Path -LiteralPath $config) -or !(Select-String -Path $config -Pattern '^\[marketplaces\."?scaledive-local"?\]' -Quiet)){
  & $cli plugin marketplace add $PSScriptRoot
  if ($LASTEXITCODE){throw 'Marketplace installation failed.'}
}
$json=& $cli plugin add scaledive@scaledive-local --json
if($LASTEXITCODE){throw 'Plugin installation failed.'}
$data=$json|ConvertFrom-Json
$installed=$data.installedPath
foreach($path in 'LICENSE','server.mjs','bridge.mjs','windows.mjs','file-return.mjs','assets\scaledive.ico','assets\scaledive.png','Receipt.exe','Dispatch.exe','Focus.exe','.mcp.json','.codex-plugin\plugin.json','skills\scaledive\SKILL.md'){
    $source=Join-Path "$PSScriptRoot\plugins\scaledive" $path
    if((Get-FileHash -LiteralPath $source).Hash -ne (Get-FileHash -LiteralPath (Join-Path $installed $path)).Hash){throw "Plugin cache mismatch: $path"}
}
$data|Select-Object pluginId,version,installedPath
& $cli mcp get scaledive --json
if ($LASTEXITCODE){throw 'MCP config not found.'}
