# Registers the joera: link type for the current Windows user so JoEra can open videos in the default player.
$script = Join-Path $PSScriptRoot 'open.ps1'
$cmd = "conhost.exe --headless powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$script`" `"%1`""
$key = 'HKCU:\Software\Classes\joera'
New-Item -Force $key | Out-Null
Set-ItemProperty $key '(default)' 'URL:JoEra Opener'
Set-ItemProperty $key 'URL Protocol' ''
New-Item -Force "$key\shell\open\command" | Out-Null
Set-ItemProperty "$key\shell\open\command" '(default)' $cmd
"JoEra opener registered: $cmd"
