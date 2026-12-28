# Installs the finished setup, then updates it from a local stand-in for GitHub: a damaged download, a good build,
# a build with a blank window, a build that closes at once, and an update that has to wait for a game.
# Replaces the installed Nexus and its settings, so run it only on a test machine.
$ErrorActionPreference='Stop'
Set-Location (Split-Path $PSScriptRoot)
if(!$env:CI){throw 'This check replaces the installed Nexus. Set CI to run it anyway.'}
Add-Type 'using System;using System.Runtime.InteropServices;public static class Native{[DllImport("user32.dll")]public static extern bool PostMessage(IntPtr hwnd,int message,IntPtr w,IntPtr l);}'
$app="$env:LOCALAPPDATA\Programs\Nexus";$state="$env:LOCALAPPDATA\Nexus\Update";$data="$env:LOCALAPPDATA\Nexus\Profiles"
$csc="$env:WINDIR/Microsoft.NET/Framework64/v4.0.30319/csc.exe"
$compiler="${env:ProgramFiles(x86)}/Inno Setup 6/ISCC.exe"
$real=[int]$env:NEXUS_BUILD
$env:NEXUS_UPDATE_TEST='http://127.0.0.1:18990'
function Installed{if(Test-Path "$app\bin\Nexus Launcher.exe"){(Get-Item "$app\bin\Nexus Launcher.exe").VersionInfo.FileBuildPart}else{0}}
function Nexus{Get-Process 'Nexus Launcher' -ErrorAction SilentlyContinue | Where-Object {$_.Path -eq "$app\bin\Nexus Launcher.exe"}}
function Quit{Nexus | Stop-Process -Force;Start-Sleep 3}
function Until($what,$seconds,$test){
    for($i=0;$i -lt $seconds*2;$i++){if(& $test){"  $what";return};Start-Sleep -Milliseconds 500}
    foreach($log in "$state\log.txt","$env:LOCALAPPDATA\Nexus\error.log"){if(Test-Path $log){Get-Content $log}}
    throw "Did not happen: $what (installed build $(Installed))"
}
function Settled{!(Get-Process 'Nexus Updater' -ErrorAction SilentlyContinue)}
# Compiles a build with another number and offers it as the latest release.
function Offer($number,$change,$digest){
    $env:NEXUS_BUILD=$number
    .\build.ps1
    $package="obj/offer";if(Test-Path $package){Remove-Item $package -Recurse}
    Copy-Item obj/package $package -Recurse
    Copy-Item 'bin/Nexus Launcher.exe','bin/Nexus Updater.exe' "$package/bin"
    if($change){& $change $package}
    New-Item -ItemType Directory -Force obj/feed | Out-Null
    & $compiler /Qp "/DBuild=$number" "/DPackage=$PWD\obj\offer" "/O$PWD\obj\feed" installer/Nexus.iss
    if($LASTEXITCODE){throw 'The offered setup could not be built'}
    if(!$digest){$digest=(Get-FileHash obj/feed/Nexus-Setup.exe).Hash.ToLower()}
    $release=@{tag_name="build-$number";assets=@(@{name='Nexus-Setup.exe';digest="sha256:$digest";url="$env:NEXUS_UPDATE_TEST/repos/owner/nexus/releases/assets/1"})}
    [IO.File]::WriteAllText("$PWD/obj/feed/latest.json",($release | ConvertTo-Json -Depth 4))
}
function Open{Start-Process "$app\bin\Nexus Launcher.exe"}
$feed=Start-Process node 'installer/check-update-feed.cjs' -PassThru -WindowStyle Hidden
try{
    'Install'
    $setup=Start-Process obj/release/Nexus-Setup.exe '/VERYSILENT /SUPPRESSMSGBOXES /NORESTART' -PassThru -Wait
    if($setup.ExitCode){throw "Setup ended with $($setup.ExitCode)"}
    if((Installed) -ne $real){throw 'The wrong build was installed'}
    foreach($link in "$([Environment]::GetFolderPath('Programs'))\Nexus.lnk","$([Environment]::GetFolderPath('Desktop'))\Nexus.lnk"){if(!(Test-Path $link)){throw "$link is missing"}}
    New-Item -ItemType Directory -Force $data,obj/game | Out-Null
    'tower.test' | Set-Content "$data\home-server.txt"
    # Loses its window when hide.txt appears, like a program that goes on in the background.
    Set-Content obj/game.cs @'
using System.Windows.Forms;
class G{static void Main(){
    var form=new Form{Text="Test game"};var timer=new Timer{Interval=300};
    timer.Tick+=delegate{if(System.IO.File.Exists(System.IO.Path.Combine(Application.StartupPath,"hide.txt")))form.Hide();};
    timer.Start();Application.Run(form);
}}
'@
    & $csc /nologo /target:winexe /out:obj\game\TestGame.exe obj\game.cs
    "$PWD\obj\game\TestGame.exe" | Set-Content "$data\manual-games.txt"

    'A damaged download is refused'
    Offer ($real+1) $null ('0'*64)
    Open;Start-Sleep 25
    if(Test-Path "$app\next"){throw 'The damaged download was kept'}
    Quit

    'A good build installs at the next start'
    Offer ($real+1)
    Open;Until 'downloaded' 60 {Test-Path "$app\next\ui"}
    if((Installed) -ne $real){throw 'It was installed while Nexus was open'}
    Quit;Open
    Until 'installed' 60 {(Installed) -eq $real+1}
    Until 'reported working' 60 {(Settled) -and (Get-Content "$state\log.txt" -Tail 1) -like "*to $($real+1)"}
    if(!(Nexus)){throw 'Nexus is not running'}

    'A build with a blank window goes back'
    Quit;Offer ($real+2) {param($p) Set-Content "$p/ui/app.js" ''}
    Open;Until 'downloaded' 60 {Test-Path "$app\next\ui"}
    Quit;Open
    Until 'went back' 180 {(Settled) -and (Installed) -eq $real+1 -and (Test-Path "$state\failed.txt")}
    Until 'old build runs' 20 {Nexus}
    Start-Sleep 20
    if(Test-Path "$app\next\ui"){throw 'The failed build was downloaded again'}

    'A build that closes at once goes back'
    Quit;Offer ($real+3) {param($p) & $csc /nologo /target:winexe "/out:$p/bin/Nexus Launcher.exe" src\Updater.cs obj\Version.cs}
    Open;Until 'downloaded' 60 {Test-Path "$app\next\ui"}
    Quit;Open
    Until 'went back' 120 {(Settled) -and (Installed) -eq $real+1 -and (Get-Content "$state\failed.txt") -contains ($real+3)}
    Until 'old build runs' 20 {Nexus}

    'An update waits for a game, then installs from the tray'
    Quit;Offer ($real+4)
    $game=Start-Process obj/game/TestGame.exe -PassThru
    Open;Until 'downloaded' 60 {Test-Path "$app\next\ui"}
    # The close button's own message hides Nexus in the tray. CloseMainWindow would quit it.
    [void][Native]::PostMessage((Nexus).MainWindowHandle,0x112,[IntPtr]0xF060,[IntPtr]0)
    Until 'in the tray' 10 {(Nexus) -and (Nexus).MainWindowHandle -eq 0}
    Start-Sleep 30
    if((Installed) -ne $real+1){throw 'It was installed during the game'}
    Set-Content obj/game/hide.txt ''
    Until 'installed while the game goes on without a window' 90 {(Installed) -eq $real+4}
    if($game.HasExited){throw 'The game was closed'}
    Until 'reported working' 60 {(Settled) -and (Get-Content "$state\log.txt" -Tail 1) -like "*to $($real+4)"}
    Until 'stays in the tray' 20 {(Nexus) -and (Nexus).MainWindowHandle -eq 0}

    'Restart to update asks first when a game runs'
    Stop-Process -Id $game.Id;Remove-Item obj/game/hide.txt
    Quit;Offer ($real+5)
    $game=Start-Process obj/game/TestGame.exe -PassThru
    $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS='--remote-debugging-port=18991'
    Open;Until 'downloaded' 60 {Test-Path "$app\next\ui"}
    node --experimental-websocket installer/click-update.cjs
    if($LASTEXITCODE){throw 'The update buttons did not work'}
    Until 'installed' 60 {(Installed) -eq $real+5}
    Until 'reported working' 60 {(Settled) -and (Get-Content "$state\log.txt" -Tail 1) -like "*to $($real+5)"}
    if($game.HasExited){throw 'The game was closed'}
    Stop-Process -Id $game.Id
    Remove-Item Env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS

    if((Get-ItemProperty HKCU:\Software\Nexus).Path -ne "$app\bin\Nexus Launcher.exe"){throw 'Luma would not find the updated Nexus'}

    'Going back by hand'
    $id=(Nexus).Id;Quit
    # -Wait would also wait for the Nexus that the updater opens.
    $back=Start-Process "$state\Nexus Updater.exe" "back `"$app`" $id 0 $($real+5)" -PassThru
    if(!$back.WaitForExit(90000)){throw 'The updater did not finish'}
    if((Installed) -ne $real+4){throw 'The previous build is not back'}
    Until 'old build runs' 20 {Nexus}

    'Remove'
    if((Get-Content "$data\home-server.txt") -ne 'tower.test'){throw 'Saved settings changed'}
    Quit
    Start-Process "$app\unins000.exe" '/VERYSILENT /SUPPRESSMSGBOXES' -Wait
    Until 'program removed' 20 {!(Test-Path "$app\bin") -and !(Test-Path "$app\ui")}
    if(!(Test-Path "$data\home-server.txt")){throw 'Saved settings were removed'}
    if((Get-ItemProperty HKCU:\Software\Nexus -ErrorAction SilentlyContinue).Path){throw 'Luma would still look for Nexus'}
    'Update check passed'
}finally{
    Stop-Process -Id $feed.Id
    Quit
    $env:NEXUS_BUILD=$real
}
