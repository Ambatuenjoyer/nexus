# Runs the Windows side of the server update against a stand-in for ssh that keeps what it was sent.
$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot\..\..
$test=Join-Path ([IO.Path]::GetTempPath()) 'nexus-server-update-check'
Remove-Item $test -Recurse -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory "$test\.ssh","$test\Nexus\Profiles" | Out-Null
Set-Content "$test\.ssh\nexus-unraid" 'stand-in'
Set-Content "$test\.ssh\known_hosts" @('github.com ssh-ed25519 AAAA','server.test,10.0.0.5 ssh-ed25519 AAAA')
Add-Type -OutputType ConsoleApplication -OutputAssembly "$test\ssh.exe" -TypeDefinition @'
using System;using System.IO;
class P{static int Main(string[] a){
    string folder=AppDomain.CurrentDomain.BaseDirectory;int n=Directory.GetFiles(folder,"*.args").Length;
    File.WriteAllLines(folder+n+".args",a);
    using(Stream input=Console.OpenStandardInput())using(Stream output=File.Create(folder+n+".input"))input.CopyTo(output);
    return a[a.Length-1].Contains("update.sh")?7:0;
}}
'@
python server/update/pack.py "$test\update.zip"
Expand-Archive "$test\update.zip" $test
$script="$test\Nexus server update\update.ps1"
function Check($what,$ok){if(!$ok){throw "Failed: $what"};"ok  $what"}
[Console]::InputEncoding=[Text.Encoding]::UTF8
$env:USERPROFILE=$test;$env:LOCALAPPDATA=$test;$env:NEXUS_STEAM_WEB_API_KEY='0123456789abcdef'*2

'y' | powershell -NoProfile -ExecutionPolicy Bypass -File $script -Ssh "$test\ssh.exe"
Check 'the result of the server is passed on' ($LASTEXITCODE -eq 7)
$sent=Get-Content "$test\0.args"
Check 'the known server is used' ($sent[-2] -eq 'root@10.0.0.5')
Check 'the command stays one argument' ($sent[-1] -match '^rm -rf .* && tar -xf - -C /tmp/nexus-server-update$')
New-Item -ItemType Directory "$test\unpacked" | Out-Null
& "$env:SystemRoot\System32\tar.exe" -xf "$test\0.input" -C "$test\unpacked"
Check 'every file arrives' ((Get-ChildItem "$test\unpacked" -Force).Count -eq 8)
Check 'Unix line endings' (![IO.File]::ReadAllText("$test\unpacked\update.sh").Contains("`r"))
Check 'the script has no byte order mark' ([IO.File]::ReadAllBytes("$test\unpacked\update.sh")[0] -eq 35)
Check 'the key goes in through standard input' ([IO.File]::ReadAllText("$test\1.input") -ceq "$env:NEXUS_STEAM_WEB_API_KEY`n")
Check 'the key is not in a command' (!(Select-String -Path "$test\*.args" -SimpleMatch $env:NEXUS_STEAM_WEB_API_KEY))

'n' | powershell -NoProfile -ExecutionPolicy Bypass -File $script -Ssh "$test\ssh.exe"
Check 'no key is sent after a no' ([IO.File]::ReadAllText("$test\3.input") -ceq "`n")
powershell -NoProfile -ExecutionPolicy Bypass -File $script -Undo -Ssh "$test\ssh.exe"
Check 'undo runs undo' ((Get-Content "$test\5.args")[-1] -match 'update\.sh undo;')
'PASS'
exit 0
