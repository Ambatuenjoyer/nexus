# Checks the connection that feeds the Games menu in Luma's top bar: Luma gets the games, starts one and sees the
# recording, and every other program is turned away. Opens the normal launcher with a small test game and creates a
# Windows account, so run it only on a throwaway PC such as GitHub's.
$ErrorActionPreference='Stop'
Set-Location (Split-Path $PSScriptRoot)
if(!$env:CI){throw 'Run this only on GitHub'}
$work="$PWD\obj\luma";New-Item -ItemType Directory -Force "$work\other","$work\game" | Out-Null
Add-Type -OutputAssembly "$work\other\luma-shell.exe" -OutputType ConsoleApplication @'
using System;
using System.Runtime.InteropServices;
using System.Text;
static class Client {
    [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)]
    static extern bool CallNamedPipe(string name,byte[] request,int size,byte[] reply,int room,out int read,uint wait);
    static int Main(string[] args) {
        var request=Encoding.UTF8.GetBytes(args[0].Replace('\'','"'));
        var reply=new byte[1<<18];
        int read;
        if(!CallNamedPipe(@"\\.\pipe\Nexus.v1",request,request.Length,reply,reply.Length,out read,2000)) {
            Console.Write("{\"windows\":"+Marshal.GetLastWin32Error()+"}");
            return 1;
        }
        var output=Console.OpenStandardOutput();
        output.Write(reply,0,read);
        return 0;
    }
}
'@
Add-Type -OutputAssembly "$work\game\TestGame.exe" -OutputType WindowsApplication -ReferencedAssemblies System.Windows.Forms @'
static class Game { static void Main() { System.Windows.Forms.Application.Run(new System.Windows.Forms.Form { Text="Test game" }); } }
'@
Add-Type 'using System;using System.Runtime.InteropServices;public static class Window { [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr hwnd,uint message,IntPtr w,IntPtr l); }'
$places="$env:LOCALAPPDATA\Programs\Luma\shell","$env:ProgramFiles\Luma\shell"
foreach($place in $places){New-Item -ItemType Directory -Force $place | Out-Null;Copy-Item "$work\other\luma-shell.exe" $place}
$luma="$($places[0])\luma-shell.exe"
function Ask($exe,$request){(& $exe $request) -join '' | ConvertFrom-Json}
function Expect($what,$ok){if(!$ok){throw "Failed: $what"};"passed: $what"}

$profiles="$env:LOCALAPPDATA\Nexus\Profiles";New-Item -ItemType Directory -Force $profiles | Out-Null
$key='manual:'+"$work\game\TestGame.exe".ToLowerInvariant()
Set-Content "$profiles\manual-games.txt" "$work\game\TestGame.exe"
$nexus=Start-Process 'bin/Nexus Launcher.exe' -PassThru
try{
    for($i=0;$i -lt 30;$i++){Start-Sleep 1;$list=Ask $luma "{'op':'list'}";if($list.total){break}}
    $game=$list.games | Where-Object key -eq $key
    Expect 'Luma gets the games with a picture' ($game.name -eq 'TestGame' -and $game.icon.Length -gt 300 -and !$list.playing)
    Expect 'also from Program Files' ((Ask "$($places[1])\luma-shell.exe" "{'op':'list'}").total -eq $list.total)
    Expect 'Luma can find Nexus while it is closed' ((Get-ItemProperty HKCU:\Software\Nexus).Path -eq (Resolve-Path 'bin/Nexus Launcher.exe').Path)

    $start="{'op':'launch','key':'$($key.Replace('\','\\'))'}"
    foreach($request in "{'op':'list'}","{'op':'now'}","{'op':'open'}",$start){
        $reply=Ask "$work\other\luma-shell.exe" $request
        Expect "another program is refused: $request" ($reply.error -and @($reply.PSObject.Properties).Count -eq 1)
    }
    # A second person on this PC, with the genuine program.
    $password='Aa1!'+[Guid]::NewGuid().ToString('N')
    $who=New-Object Management.Automation.PSCredential 'nexusguest',(ConvertTo-SecureString $password -AsPlainText -Force)
    New-LocalUser nexusguest -Password $who.Password | Out-Null
    $out="$env:PUBLIC\nexus-guest.txt"
    $guest=Start-Process "$($places[1])\luma-shell.exe" "{'op':'list'}" -Credential $who -WorkingDirectory $env:PUBLIC -RedirectStandardOutput $out -PassThru -Wait
    $reply=Get-Content $out -Raw
    Expect "another account is refused by Windows: $reply" ($reply -eq '{"windows":5}')

    foreach($bad in 'steam:1','C:\\Windows\\System32\\notepad.exe','manual:c:\\windows\\system32\\notepad.exe',''){
        Expect "unknown game is not started: $bad" ([bool](Ask $luma "{'op':'launch','key':'$bad'}").error)
    }
    foreach($bad in 'nothing',"{'op':'quit'}","{'op':['list']}",('x'*5000)){Expect 'a wrong request gets an error' ([bool](Ask $luma $bad).error)}
    Start-Sleep 1
    Expect 'nothing was started so far' (!(Get-Process TestGame,notepad -ErrorAction SilentlyContinue))

    Expect 'Luma starts the game' (Ask $luma $start).ok
    for($i=0;$i -lt 40;$i++){Start-Sleep 1;$now=(Ask $luma "{'op':'now'}").playing;if($now){break}}
    Expect 'Luma sees the game being recorded' ($now.name -eq 'TestGame' -and $now.recording)
    Start-Sleep 3
    $list=Ask $luma "{'op':'list'}"
    Expect 'with its cover and time' ($list.playing.cover.Length -gt 300 -and $list.playing.seconds -ge 3)
    Expect 'and the game counts as just played' ([Math]::Abs([DateTimeOffset]::UtcNow.ToUnixTimeSeconds()-$list.games[0].last) -lt 90)
    Get-Process TestGame | Stop-Process
    for($i=0;$i -lt 12;$i++){Start-Sleep 1;$now=(Ask $luma "{'op':'now'}").playing;if(!$now){break}}
    Expect 'and that it ended' (!$now)

    # Closed as with Alt+F4. A bare WM_CLOSE, as from Task Manager, really ends Nexus.
    $nexus.Refresh();[void][Window]::PostMessage($nexus.MainWindowHandle,0x112,[IntPtr]0xF060,[IntPtr]::Zero);Start-Sleep 2
    $nexus.Refresh();Expect 'Nexus is in the tray' (!$nexus.HasExited -and $nexus.MainWindowHandle -eq 0)
    $hidden=Ask $luma "{'op':'list'}"
    Expect "the list still works from the tray: $($hidden.error)$($hidden.windows)$($hidden.total)" ($hidden.total -eq $list.total)
    Expect 'Nexus opens' (Ask $luma "{'op':'open'}").ok
    Start-Sleep 1;$nexus.Refresh()
    Expect 'and shows its window' ($nexus.MainWindowHandle -ne 0)
    'Luma connection passed'
}finally{
    Get-Process TestGame -ErrorAction SilentlyContinue | Stop-Process
    if(!$nexus.HasExited){Stop-Process -Id $nexus.Id}
    Remove-Item "$profiles\manual-games.txt"
    if(Get-LocalUser nexusguest -ErrorAction SilentlyContinue){Remove-LocalUser nexusguest}
    if(Test-Path "$env:LOCALAPPDATA\Nexus\error.log"){Get-Content "$env:LOCALAPPDATA\Nexus\error.log"}
}
