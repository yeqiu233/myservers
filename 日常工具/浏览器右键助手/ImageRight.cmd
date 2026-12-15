@echo off
setlocal
set "IMAGE_INSTALLER=%~f0"
powershell.exe -NoLogo -NoProfile -Command "$s=[IO.File]::ReadAllText($env:IMAGE_INSTALLER); & ([scriptblock]::Create(($s -split '(?m)^#START\r?$',2)[1]))"
pause
exit /b
#START
$ErrorActionPreference='Stop'
[Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12
$root=Join-Path $env:LOCALAPPDATA 'ImageRight'
$dest=Join-Path $root 'extension'
$stage=Join-Path $root ('stage-'+[guid]::NewGuid())
$backup=Join-Path $root 'previous'
if(Test-Path $backup){$backup+='-'+[guid]::NewGuid()}
try{
 $sha=(Invoke-RestMethod -Uri 'https://api.github.com/repos/yeqiu233/myservers/commits/main' -TimeoutSec 30).sha
 if($sha -notmatch '^[0-9a-f]{40}$'){throw 'Invalid GitHub revision'}
 $base="https://raw.githubusercontent.com/yeqiu233/myservers/$sha/%E6%97%A5%E5%B8%B8%E5%B7%A5%E5%85%B7/%E6%B5%8F%E8%A7%88%E5%99%A8%E5%8F%B3%E9%94%AE%E5%8A%A9%E6%89%8B/extension/"
 New-Item -ItemType Directory -Path $stage -Force | Out-Null
 foreach($file in 'manifest.json','worker.js','image.js','popup.js','popup.html'){
  $target=Join-Path $stage $file
  Invoke-WebRequest -UseBasicParsing -Uri ($base+$file) -OutFile $target -TimeoutSec 30
  if((Get-Item $target).Length -eq 0){throw "Empty file: $file"}
 }
 $m=Get-Content "$stage\manifest.json" -Encoding UTF8 -Raw | ConvertFrom-Json
 if($m.manifest_version -ne 3 -or !$m.version){throw '无效的扩展版本'}
 $next=[version]$m.version
 if(Test-Path $dest){
  $old=Get-Content "$dest\manifest.json" -Encoding UTF8 -Raw | ConvertFrom-Json
  if($old.name -ne $m.name){throw '目标目录已有其他项目，停止安装'}
  Write-Host "当前版本 $($old.version)"
  if([version]$old.version -ge $next){Write-Host '已是最新版本';return}
 }
 if((Read-Host "确认安装图片右键助手 v$next 到 $dest 吗？输入 Y 确认") -ne 'Y'){return}
 if(Test-Path $dest){Move-Item -LiteralPath $dest -Destination $backup}
 try{Move-Item -LiteralPath $stage -Destination $dest}
 catch{if((Test-Path $backup) -and !(Test-Path $dest)){Move-Item -LiteralPath $backup -Destination $dest};throw}
 Write-Host "文件已就绪。打开 chrome://extensions/ ，首次请开启开发者模式并加载已解压的扩展程序，升级请点击重新加载。"
 Write-Host $dest
 Start-Process explorer.exe -ArgumentList ('"'+$dest+'"')
} catch {Write-Host "安装失败：$_" -ForegroundColor Red}
finally{
 if((Test-Path -LiteralPath $stage) -and ((Split-Path $stage -Parent) -eq $root) -and ((Split-Path $stage -Leaf) -match '^stage-[a-f0-9-]{36}$')){
  foreach($name in 'manifest.json','worker.js','image.js','popup.js','popup.html'){
   $item=Join-Path $stage $name
   if(Test-Path -LiteralPath $item){Remove-Item -LiteralPath $item}
  }
  [IO.Directory]::Delete($stage)
 }
}