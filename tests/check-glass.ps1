# Checks in a real window that the gaps between the panels show what is behind Nexus. Opens windows and takes focus.
# Writes bin/glass-*.png. Needs a build and a desktop where Windows transparency effects are on.
$ErrorActionPreference='Stop'
Set-Location (Split-Path $PSScriptRoot)
Add-Type -AssemblyName System.Windows.Forms,System.Drawing
Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class Native {
    public struct Rect { public int Left,Top,Right,Bottom; }
    [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr hwnd,out Rect rect);
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hwnd,out Rect rect);
    [DllImport("user32.dll")] public static extern int MapWindowPoints(IntPtr from,IntPtr to,ref Rect rect,int count);
    [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr hwnd,IntPtr after,int x,int y,int w,int h,uint flags);
}
'@
[void][Native]::SetProcessDPIAware()
$screen=[Windows.Forms.Screen]::PrimaryScreen.WorkingArea
$back=New-Object Windows.Forms.Form -Property @{FormBorderStyle='None';StartPosition='Manual';Bounds=$screen;ShowInTaskbar=$false}
$back.Show()
$nexus=Start-Process 'bin/Nexus Launcher.exe' -PassThru
function Wait($seconds){
    $end=(Get-Date).AddSeconds($seconds)
    while((Get-Date) -lt $end){[Windows.Forms.Application]::DoEvents();Start-Sleep -Milliseconds 50}
}
function Capture($name){
    $r=New-Object Native+Rect
    [void][Native]::GetClientRect($nexus.MainWindowHandle,[ref]$r)
    [void][Native]::MapWindowPoints($nexus.MainWindowHandle,[IntPtr]::Zero,[ref]$r,2)
    $frame=New-Object Native+Rect
    [void][Native]::GetWindowRect($nexus.MainWindowHandle,[ref]$frame)
    if($frame.Top -ne $r.Top){throw "A native bar covers the top $($r.Top-$frame.Top) pixels"}
    $image=New-Object Drawing.Bitmap ($r.Right-$r.Left),($r.Bottom-$r.Top)
    $g=[Drawing.Graphics]::FromImage($image)
    $g.CopyFromScreen($r.Left,$r.Top,0,0,$image.Size)
    $g.Dispose()
    $image.Save("$PWD/bin/glass-$name.png")
    $image
}
try{
    Wait 12
    $nexus.Refresh()
    if($nexus.HasExited -or !$nexus.MainWindowHandle){throw 'Nexus did not open a window'}
    [void][Native]::SetWindowPos($nexus.MainWindowHandle,[IntPtr](-1),$screen.X+20,$screen.Y+20,$screen.Width-40,$screen.Height-40,0x10)
    $back.BackColor='Red';Wait 3;$red=Capture 'red'
    $back.BackColor='Blue';Wait 3;$blue=Capture 'blue'
    $stripes=New-Object Drawing.Bitmap $screen.Width,$screen.Height
    $g=[Drawing.Graphics]::FromImage($stripes)
    $colors='OrangeRed','Gold','LimeGreen','DeepSkyBlue','MediumOrchid'
    for($i=0;$i*160 -lt $screen.Width;$i++){$g.FillRectangle([Drawing.Brushes]::($colors[$i%5]),$i*160,0,160,$screen.Height)}
    $g.Dispose()
    $back.BackgroundImage=$stripes;Wait 3;[void](Capture 'stripes')
    # The pictures hold only the page. A gap runs along its bottom edge, and the panels start 8 CSS pixels in.
    $gap=0;$panel=0;$total=0;$top=0
    for($x=60;$x -lt $red.Width-60;$x+=5){
        $a=$red.GetPixel($x,$red.Height-4);$b=$blue.GetPixel($x,$blue.Height-4)
        if($a.R -gt $b.R+60 -and $b.B -gt $a.B+60){$gap++}
        $a=$red.GetPixel($x,3);$b=$blue.GetPixel($x,3)
        if($a.R -gt $b.R+60 -and $b.B -gt $a.B+60){$top++}
        $c=$red.GetPixel($x,$red.Height-24)
        if($c.R -lt 60){$panel++}
        $total++
    }
    "Of $total places along the bottom edge, $gap show the color behind the window and $panel have a dark panel above"
    "Along the top edge, $top show the color behind the window"
    if($top -lt $total*.9){throw 'The top edge is not see-through'}
    if($gap -lt $total*.9){throw 'The window background is not see-through'}
    if($panel -lt $total*.8){throw 'The panels are missing or too see-through'}
    'Glass passed'
}finally{
    if(!$nexus.HasExited){Stop-Process -Id $nexus.Id}
    $back.Close()
}
