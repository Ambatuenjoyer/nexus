# Ends the page's browser process and checks that Nexus shows its page again with the glass, and on a solid
# background once it has ended three times.
# Opens the normal launcher, so do not run it where Nexus is in use. Writes bin/recovery.png.
$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
Add-Type -AssemblyName System.Drawing
Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class Native {
    public struct Rect { public int Left,Top,Right,Bottom; }
    [DllImport("kernel32.dll",SetLastError=true)] public static extern bool GetProcessMitigationPolicy(IntPtr process,int policy,out uint flags,IntPtr size);
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hwnd,out Rect rect);
    [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr hwnd,IntPtr after,int x,int y,int w,int h,uint flags);
    [DllImport("user32.dll")] public static extern bool SetCursorPos(int x,int y);
    [DllImport("user32.dll")] public static extern void mouse_event(uint flags,int x,int y,uint data,UIntPtr extra);
}
'@
$log="$env:LOCALAPPDATA\Nexus\error.log"
if(Test-Path $log){Remove-Item $log}
Add-Type -AssemblyName System.Windows.Forms
$back=New-Object Windows.Forms.Form -Property @{FormBorderStyle='None';WindowState='Maximized';BackColor='Red';ShowInTaskbar=$false}
$back.Show();[Windows.Forms.Application]::DoEvents()
$nexus=Start-Process 'bin/Nexus Launcher.exe' -PassThru
function Browser{Get-CimInstance Win32_Process -Filter "Name='msedgewebview2.exe' and ParentProcessId=$($nexus.Id)"}
# Counts light pixels, which only the page's text and icons have.
function Page($name){
    $nexus.Refresh()
    if($nexus.HasExited -or !$nexus.MainWindowHandle){throw "Nexus has no window ($name)"}
    [void][Native]::SetWindowPos($nexus.MainWindowHandle,[IntPtr](-1),20,20,960,700,0x10)
    Start-Sleep 1
    $r=New-Object Native+Rect
    [void][Native]::GetWindowRect($nexus.MainWindowHandle,[ref]$r)
    $image=New-Object Drawing.Bitmap ($r.Right-$r.Left),($r.Bottom-$r.Top)
    $g=[Drawing.Graphics]::FromImage($image)
    $g.CopyFromScreen($r.Left,$r.Top,0,0,$image.Size)
    $g.Dispose()
    $image.Save("$PSScriptRoot/bin/$name.png")
    $light=0
    for($x=20;$x -lt $image.Width-20;$x+=2){for($y=20;$y -lt $image.Height-20;$y+=2){if($image.GetPixel($x,$y).GetBrightness() -gt .6){$light++}}}
    "$name has $light light pixels"
    # A red window behind Nexus shows through the gap along the bottom edge.
    $script:glass=0
    for($x=60;$x -lt $image.Width-60;$x+=5){$c=$image.GetPixel($x,$image.Height-12);if($c.R -gt $c.B+40){$script:glass++}}
    "$name shows the color behind the window in $glass places"
    if($light -lt 200){throw "The page is blank ($name)"}
}
function Difference($a,$b){
    $one=[Drawing.Bitmap]::FromFile("$PSScriptRoot/bin/$a.png");$two=[Drawing.Bitmap]::FromFile("$PSScriptRoot/bin/$b.png")
    $count=0
    for($x=300;$x -lt $one.Width-30;$x+=6){for($y=140;$y -lt $one.Height-30;$y+=6){
        if([Math]::Abs($one.GetPixel($x,$y).GetBrightness()-$two.GetPixel($x,$y).GetBrightness()) -gt .05){$count++}}}
    $one.Dispose();$two.Dispose()
    $count
}
try{
    Start-Sleep 12
    Page 'before'
    $first=Browser
    if(!$first){throw 'No browser process found'}
    # 6 is the policy that keeps the hook DLLs of overlay tools out of a process.
    $flags=[uint32]0
    [void][Native]::GetProcessMitigationPolicy((Get-Process -Id $first.ProcessId).Handle,6,[ref]$flags,[IntPtr]4)
    if($flags -ne 1){throw 'Overlay tools can hook the page process'}
    Stop-Process -Id $first.ProcessId -Force
    Start-Sleep 12
    $second=Browser
    if(!$second -or $second.ProcessId -eq $first.ProcessId){throw 'Nexus did not start its page again'}
    Page 'recovery'
    if($glass -lt 100){throw "The glass did not come back ($glass)"}
    foreach($again in 1,2){
        Stop-Process -Id (Browser).ProcessId -Force
        Start-Sleep 8
    }
    Page 'solid'
    if($glass -gt 5){throw "The glass is still on ($glass)"}
    # Page data is sent every 30 seconds, so this also shows that sending works again.
    Start-Sleep 32
    if($nexus.HasExited){throw 'Nexus closed'}
    Get-Content $log
    if(@(Get-Content $log).Count -ne 3){throw 'The log should hold only the three ended processes'}
    # With Steam's page open, the launcher page must come back on top of it.
    [void][Native]::SetCursorPos(116,99) # Store, in the sidebar at this window size
    [Native]::mouse_event(2,0,0,0,[UIntPtr]::Zero);[Native]::mouse_event(4,0,0,0,[UIntPtr]::Zero)
    Start-Sleep 12
    Page 'recovery-store'
    $main=Browser | Where-Object {$_.CommandLine -match 'Profiles\\Library'}
    $steam=Browser | Where-Object {$_.CommandLine -match 'Profiles\\Steam'}
    if(!$main -or !$steam){throw 'The Store tab did not open'}
    Stop-Process -Id $main.ProcessId -Force
    Start-Sleep 12
    Page 'recovery-library'
    $store=Difference 'recovery' 'recovery-store'
    $library=Difference 'recovery' 'recovery-library'
    "Compared with the library, $store places differ in the store and $library after the restart"
    if($library*2 -gt $store){throw 'The Steam page still covers the library'}
    'Recovery passed'
}finally{
    $back.Close()
    if(!$nexus.HasExited){Stop-Process -Id $nexus.Id}
}
