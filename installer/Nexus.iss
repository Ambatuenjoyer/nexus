; Built by Build-Installer.ps1, which passes Build.
; /UNPACK=1 /DIR=<folder> only writes the program files there. Nexus updates itself that way.
#ifndef Package
  #define Package "..\obj\package"
#endif
[Setup]
AppId=NexusLauncher
AppName=Nexus
AppVersion=1.0.{#Build}
AppPublisher=Nexus
VersionInfoVersion=1.0.{#Build}.0
; For the signed-in user only, so updates never need administrator rights.
PrivilegesRequired=lowest
DefaultDirName={localappdata}\Programs\Nexus
DisableDirPage=yes
DisableProgramGroupPage=yes
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
AppMutex={code:RunningNexus}
Uninstallable=not Unpacking
CreateUninstallRegKey=not Unpacking
OutputDir=..\obj\release
OutputBaseFilename=Nexus-Setup
SetupIconFile=..\ui\orbit.ico
UninstallDisplayIcon={app}\bin\Nexus Launcher.exe
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
[Messages]
SetupAppRunningError=Nexus is still running. Right-click its icon next to the clock, choose Quit Nexus, then select OK.
[Tasks]
Name: desktopicon; Description: "Create a desktop shortcut"
[InstallDelete]
Type: filesandordirs; Name: "{app}\bin"
Type: filesandordirs; Name: "{app}\ui"
Type: filesandordirs; Name: "{app}\next"
Type: filesandordirs; Name: "{app}\previous"
[Files]
Source: "{#Package}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
[Icons]
Name: "{userprograms}\Nexus"; Filename: "{app}\bin\Nexus Launcher.exe"; Check: not Unpacking
Name: "{userdesktop}\Nexus"; Filename: "{app}\bin\Nexus Launcher.exe"; Tasks: desktopicon; Check: not Unpacking
; Nexus tells Luma here where it is.
[Registry]
Root: HKCU; Subkey: "Software\Nexus"; ValueType: string; ValueName: "Path"; ValueData: "{app}\bin\Nexus Launcher.exe"; Flags: uninsdeletevalue uninsdeletekeyifempty; Check: not Unpacking
[Run]
Filename: "{app}\bin\Nexus Launcher.exe"; Description: "Open Nexus"; Flags: nowait postinstall skipifsilent
; Library, sign-ins and recordings in %LOCALAPPDATA%\Nexus\Profiles stay when Nexus is removed.
[UninstallDelete]
Type: filesandordirs; Name: "{app}\bin"
Type: filesandordirs; Name: "{app}\ui"
Type: filesandordirs; Name: "{app}\next"
Type: filesandordirs; Name: "{app}\next.new"
Type: filesandordirs; Name: "{app}\previous"
Type: filesandordirs; Name: "{app}\discarded"
Type: filesandordirs; Name: "{localappdata}\Nexus\Update"
[Code]
function Unpacking: Boolean;
begin
  Result := ExpandConstant('{param:UNPACK|0}') = '1';
end;
function RunningNexus(Param: String): String;
begin
  if Unpacking then Result := '' else Result := 'Local\NexusLauncher,Local\NexusUpdater';
end;
