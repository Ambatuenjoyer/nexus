$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
New-Item -ItemType Directory -Force obj,bin | Out-Null

if (!(Test-Path obj/websdk/lib/net462/Microsoft.Web.WebView2.WinForms.dll)) {
    Invoke-WebRequest https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.4402.50/microsoft.web.webview2.1.0.4402.50.nupkg -OutFile obj/websdk.zip
    Expand-Archive obj/websdk.zip obj/websdk -Force
}
foreach ($lib in "obj/websdk/lib/net462/Microsoft.Web.WebView2.Core.dll", "obj/websdk/lib/net462/Microsoft.Web.WebView2.WinForms.dll", "obj/websdk/build/native/x64/WebView2Loader.dll") {
    $target = Join-Path bin (Split-Path $lib -Leaf)
    if (!(Test-Path $target) -or (Get-FileHash $target).Hash -ne (Get-FileHash $lib).Hash) { Copy-Item $lib $target }
}
# Measures FPS while recording. MIT licence, by Intel.
$monitor='bin/PresentMon.exe';$monitorHash='809C339627136CB618B1C702A330045614D90BED42A9A4C74F0D817D8142845A'
if (!(Test-Path $monitor)) {
    Invoke-WebRequest https://github.com/GameTechDev/PresentMon/releases/download/v2.6.1/PresentMon-2.6.1-x64.exe -OutFile obj/PresentMon.exe
    if ((Get-FileHash obj/PresentMon.exe).Hash -ne $monitorHash) {throw 'PresentMon does not match its checksum'}
    Copy-Item obj/PresentMon.exe $monitor
}
# GitHub sets the build number. 0 marks a copy that was built by hand and never updates itself.
$build=[int]$env:NEXUS_BUILD
$name='[assembly: System.Reflection.AssemblyTitle("Nexus")][assembly: System.Reflection.AssemblyProduct("Nexus")]'
Set-Content obj\Version.cs "$name[assembly: System.Reflection.AssemblyVersion(`"1.0.$build.0`")]"
$csc="$env:WINDIR/Microsoft.NET/Framework64/v4.0.30319/csc.exe"
& $csc /nologo /target:winexe /platform:x64 /win32icon:ui/orbit.ico /out:"bin/Nexus Updater.exe" src\Updater.cs obj\Version.cs
if ($LASTEXITCODE) {throw 'Compile failed'}
& $csc /nologo /target:winexe /platform:x64 /win32icon:ui/orbit.ico /out:"bin/Nexus Launcher.exe" /r:System.Security.dll /r:System.Web.Extensions.dll /r:bin/Microsoft.Web.WebView2.Core.dll /r:bin/Microsoft.Web.WebView2.WinForms.dll /r:System.Net.Http.dll /r:System.Web.dll src\BrowserHost.cs src\Launcher.cs src\Accounts.cs src\StoreAccounts.cs src\PlatformClients.cs src\Desktop.cs src\SaveFolders.cs src\ActivePlay.cs src\StoreCatalog.cs src\SteamKey.cs src\SteamPages.cs src\LumaPipe.cs src\Updates.cs obj\Version.cs
if ($LASTEXITCODE) {throw 'Compile failed'}
