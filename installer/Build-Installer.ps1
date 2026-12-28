# Turns a finished build into obj/release/Nexus-Setup.exe.
$ErrorActionPreference='Stop'
Set-Location (Split-Path $PSScriptRoot)
$build=[int]$env:NEXUS_BUILD
if(!$build){throw 'Set NEXUS_BUILD to the build number, then run build.ps1 and this script'}
foreach($folder in 'obj/package','obj/release'){if(Test-Path $folder){Remove-Item $folder -Recurse}}
New-Item -ItemType Directory obj/package/bin,obj/release | Out-Null
foreach($file in 'Nexus Launcher.exe','Nexus Updater.exe','PresentMon.exe','Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll','WebView2Loader.dll'){
    Copy-Item "bin/$file" obj/package/bin
}
Copy-Item installer/licenses/PresentMon-LICENSE.txt,installer/licenses/Lucide-LICENSE.txt obj/package/bin
Copy-Item ui obj/package/ui -Recurse
$compiler="${env:ProgramFiles(x86)}/Inno Setup 6/ISCC.exe","$env:ProgramFiles/Inno Setup 6/ISCC.exe","$env:LOCALAPPDATA/Programs/Inno Setup 6/ISCC.exe" | Where-Object {Test-Path $_} | Select-Object -First 1
if(!$compiler){throw 'Install Inno Setup 6 first: winget install JRSoftware.InnoSetup'}
& $compiler /Qp "/DBuild=$build" installer/Nexus.iss
if($LASTEXITCODE){throw 'The installer could not be built'}
