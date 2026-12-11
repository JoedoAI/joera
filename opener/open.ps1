# JoEra opener: handles joera:open?root=...&name=...&path=... links from the JoEra app
# and opens the lesson video in Windows' default media player.
# Only video files on local drives are opened; anything else is ignored.
param([string]$Link)
$ErrorActionPreference = 'Stop'
$VideoExt = '.mp4','.mkv','.webm','.mov','.avi','.m4v','.wmv','.flv','.ts','.mpg','.mpeg','.3gp'
$Cache = Join-Path $env:LOCALAPPDATA 'JoEra\roots.json'
$Log   = Join-Path $env:LOCALAPPDATA 'JoEra\opener.log'
function Write-Log($m) { try { New-Item -ItemType Directory -Force (Split-Path $Log) | Out-Null; Add-Content -Encoding utf8 $Log "$(Get-Date -f s) $m" } catch {} }

try {
  $q = ($Link -replace '^joera:(//)?open/?\??', '')
  $p = @{}
  foreach ($kv in $q -split '&') { $k, $v = $kv -split '=', 2; if ($k) { $p[$k] = [uri]::UnescapeDataString(($v -replace '\+', ' ')) } }
  $rel = ($p['path'] -replace '/', '\').TrimStart('\')
  if (-not $rel -or $rel -match '(^|\\)\.\.(\\|$)' -or $rel -match ':') { throw "bad path" }
  if ($VideoExt -notcontains [IO.Path]::GetExtension($rel).ToLower()) { throw "not a video: $rel" }

  $isLocal = { param($r) $r -and $r -match '^[A-Za-z]:\\' -and $r -notmatch '^\\\\' }
  $try = { param($r) if (& $isLocal $r) { $f = Join-Path $r $rel; if (Test-Path -LiteralPath $f -PathType Leaf) { return $f } }; return $null }

  $file = & $try $p['root']
  $name = $p['name']
  $roots = @{}
  if (Test-Path $Cache) { (Get-Content -Raw -Encoding utf8 $Cache | ConvertFrom-Json).PSObject.Properties | ForEach-Object { $roots[$_.Name] = $_.Value } }
  if (-not $file -and $name) { $file = & $try $roots[$name] }
  if (-not $file -and $name) {
    # first time for this course: look for a folder with this name on the local drives
    $skip = '\\(Windows|Program Files|Program Files \(x86\)|ProgramData|\$Recycle\.Bin|AppData|node_modules|\.git)(\\|$)'
    $bases = @(Get-PSDrive -PSProvider FileSystem | Where-Object { $_.Root -match '^[A-Za-z]:\\$' -and $_.Used -gt 0 } | ForEach-Object Root | Sort-Object { $_ -like "C:*" })
    foreach ($b in $bases) {
      $hit = Get-ChildItem -LiteralPath $b -Directory -Recurse -Depth 5 -Force -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -eq $name -and $_.FullName -notmatch $skip -and (Test-Path -LiteralPath (Join-Path $_.FullName $rel) -PathType Leaf) } |
        Select-Object -First 1
      if ($hit) { $file = Join-Path $hit.FullName $rel; $roots[$name] = $hit.FullName; break }
    }
    if ($file) { New-Item -ItemType Directory -Force (Split-Path $Cache) | Out-Null; ($roots | ConvertTo-Json) | Set-Content -Encoding utf8 $Cache }
  }
  if (-not $file) { throw "not found: $name\$rel" }
  Write-Log "open $file"
  if ($env:JOERA_DRYRUN) { "WOULD OPEN $file"; return }
  Invoke-Item -LiteralPath $file
} catch {
  Write-Log "error: $($_.Exception.Message) <- $Link"
  if ($env:JOERA_DRYRUN) { "REFUSED $($_.Exception.Message)"; return }
  Add-Type -AssemblyName PresentationFramework
  [void][System.Windows.MessageBox]::Show("JoEra couldn't open this video.`n`n$($_.Exception.Message)`n`nSet the course folder in JoEra: Edit > Folder on this PC.", 'JoEra', 'OK', 'Warning')
}
