# Sends the Nexus server update to your home server with the SSH key Nexus already uses, then installs it there.
param([switch]$Undo,[string]$Ssh=(Join-Path $env:SystemRoot 'System32\OpenSSH\ssh.exe'))
$ErrorActionPreference='Stop'
$identity=Join-Path $env:USERPROFILE '.ssh\nexus-unraid'
$profileFolder=Join-Path $env:LOCALAPPDATA 'Nexus\Profiles'

function Stop-Update($text){Write-Host $text -ForegroundColor Yellow;exit 1}
if(!(Test-Path $ssh)){Stop-Update 'Windows has no SSH client. Add "OpenSSH Client" under Settings > System > Optional features.'}
if(!(Test-Path $identity)){Stop-Update "The Nexus SSH key was not found at $identity. Run this on the PC that connects to your server."}

# The address is saved on this PC only.
$server=''
$saved=Get-ChildItem $profileFolder -Recurse -Depth 2 -Filter home-server.txt -ErrorAction SilentlyContinue | Select-Object -First 1
if($saved){$server=(Get-Content $saved.FullName -Raw).Trim()}
if(!$server){
    $known=Join-Path $env:USERPROFILE '.ssh\known_hosts'
    if(Test-Path $known){
        $homes=@(Get-Content $known | ForEach-Object {$_.Split(' ')[0].Split(',')} |
            Where-Object {$_ -match '^(192\.168|10\.\d+|172\.(1[6-9]|2\d|3[01]))\.\d+\.\d+$'} | Select-Object -Unique)
        if($homes.Count -eq 1){$server=$homes[0]}
    }
}
if(!$server){$server=(Read-Host 'Address of your Unraid server, such as its IP address').Trim()}
if($server -notmatch '^([A-Za-z_][A-Za-z0-9_-]*@)?[A-Za-z0-9][A-Za-z0-9.-]*$'){Stop-Update 'That is not a server address.'}
if($server -notmatch '@'){$server="root@$server"}

$options=@('-o','BatchMode=yes','-o','StrictHostKeyChecking=yes','-o','IdentitiesOnly=yes','-o','ConnectTimeout=10','-i',$identity,$server)
$folder='/tmp/nexus-server-update'

# Bytes go through .NET, because Windows PowerShell changes text that is piped to a program.
function Send-ToServer([string]$command,[byte[]]$bytes){
    $start=New-Object Diagnostics.ProcessStartInfo $ssh,((($options+$command) | ForEach-Object {'"'+$_+'"'}) -join ' ')
    $start.UseShellExecute=$false
    $start.RedirectStandardInput=$true
    # With a UTF-8 console, .NET would put a byte order mark in front of the bytes.
    $encoding=[Console]::InputEncoding
    [Console]::InputEncoding=New-Object Text.UTF8Encoding $false
    try{
        $process=[Diagnostics.Process]::Start($start)
        $stream=$process.StandardInput.BaseStream
    }finally{[Console]::InputEncoding=$encoding}
    $stream.Write($bytes,0,$bytes.Length)
    $stream.Close()
    $process.WaitForExit()
    return $process.ExitCode
}

# One archive, so a dropped connection never leaves half an update. Shell scripts need Unix line endings.
$staging=Join-Path ([IO.Path]::GetTempPath()) ('nexus-update-'+[Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory $staging | Out-Null
try{
    $names=@('update.sh','server.py','server_status.py','home_assistant.py','gaming_profile.py','steam_tracker.py','Dockerfile','.dockerignore')
    foreach($name in $names){
        $source=Join-Path $PSScriptRoot $name
        if(!(Test-Path $source)){$source=Join-Path $PSScriptRoot "..\unraid\$name"}
        if(!(Test-Path $source)){Stop-Update "The update is incomplete: $name is missing."}
        [IO.File]::WriteAllText((Join-Path $staging $name),[IO.File]::ReadAllText($source).Replace("`r`n","`n"))
    }
    $archive=Join-Path $staging 'update.tar'
    & (Join-Path $env:SystemRoot 'System32\tar.exe') -cf $archive -C $staging @names
    if($LASTEXITCODE){Stop-Update 'Windows could not pack the update.'}
    Write-Host "Connecting to $server..."
    if(Send-ToServer "rm -rf $folder && mkdir -m 700 $folder && tar -xf - -C $folder" ([IO.File]::ReadAllBytes($archive))){
        Stop-Update 'Could not reach the server. Check that it is on, then try again. Nothing was changed.'
    }
}finally{Remove-Item $staging -Recurse -Force -ErrorAction SilentlyContinue}

if($Undo){exit (Send-ToServer "bash $folder/update.sh undo; result=`$?; rm -rf $folder; exit `$result" @())}

# Steam tracking needs a Web API key on the server. Nexus may already have one on this PC.
$key=''
$stored=Get-ChildItem $profileFolder -Recurse -Depth 2 -Filter steam-key.dat -ErrorAction SilentlyContinue | Select-Object -First 1
if($stored){
    Add-Type -AssemblyName System.Security
    try{$key=[Text.Encoding]::ASCII.GetString([Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($stored.FullName),$null,'CurrentUser'))}catch{}
}
if(!$key){$key="$env:NEXUS_STEAM_WEB_API_KEY"}
if($key -match '^[0-9a-fA-F]{32}$'){
    if((Read-Host 'Copy the Steam Web API key Nexus uses on this PC to your server? It is needed to track Steam while this PC is off. (Y/n)') -match '^\s*n'){$key=''}
}else{
    Write-Host 'Your server needs a Steam Web API key to track Steam. Get one at https://steamcommunity.com/dev/apikey'
    $secret=Read-Host 'Paste the key here, or press Enter to skip' -AsSecureString
    $key=(New-Object Net.NetworkCredential '',$secret).Password.Trim()
}
if($key -and $key -notmatch '^[0-9a-fA-F]{32}$'){Write-Host 'That is not a Steam Web API key, so it was left out. Run this again to add it.' -ForegroundColor Yellow;$key=''}
exit (Send-ToServer "bash $folder/update.sh with-key; result=`$?; rm -rf $folder; exit `$result" ([Text.Encoding]::ASCII.GetBytes("$key`n")))
