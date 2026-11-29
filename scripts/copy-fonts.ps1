# Copies fonts installed on this PC into the project's fonts\ folder so Esquisso can use them.
# Started by copy-fonts.bat. Asks for a font name (e.g. "Calibri") and copies every style of it.

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$dest = Join-Path $root 'fonts'
New-Item -ItemType Directory -Force -Path $dest | Out-Null

# Installed fonts are listed in the registry as "Name Style (TrueType)" = file
$sources = @(
  @{ Key = 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Fonts'; Dir = Join-Path $env:WINDIR 'Fonts' },
  @{ Key = 'HKCU:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Fonts'; Dir = Join-Path $env:LOCALAPPDATA 'Microsoft\Windows\Fonts' }
)
$fonts = foreach ($src in $sources) {
  if (-not (Test-Path $src.Key)) { continue }
  $props = Get-ItemProperty -Path $src.Key
  foreach ($p in $props.PSObject.Properties) {
    if ($p.Name -like 'PS*') { continue }
    $file = [string]$p.Value
    if (-not [System.IO.Path]::IsPathRooted($file)) { $file = Join-Path $src.Dir $file }
    [pscustomobject]@{ Name = ($p.Name -replace '\s*\((TrueType|OpenType)\)\s*$', ''); Path = $file }
  }
}

while ($true) {
  Write-Host ''
  $q = Read-Host 'Nome da fonte a copiar (ex.: Calibri, Segoe UI). Enter vazio para sair'
  if ([string]::IsNullOrWhiteSpace($q)) { break }
  $found = @($fonts | Where-Object { $_.Name -like "*$q*" } | Sort-Object Name)
  if (-not $found.Count) { Write-Host "Nenhuma fonte instalada tem '$q' no nome." -ForegroundColor Yellow; continue }
  $usable = @($found | Where-Object { $_.Path -match '\.(ttf|otf)$' -and (Test-Path $_.Path) })
  $skipped = @($found | Where-Object { $_ -notin $usable })
  Write-Host ''
  $usable | ForEach-Object { Write-Host "  $($_.Name)" }
  if ($skipped.Count) { Write-Host "  ($($skipped.Count) ignorada(s): ficheiros .ttc ou .fon nao funcionam no browser)" -ForegroundColor DarkGray }
  if (-not $usable.Count) { continue }
  $ok = Read-Host "Copiar estas $($usable.Count) fonte(s) para a pasta fonts? (S/n)"
  if ($ok -match '^[nN]') { continue }
  foreach ($f in $usable) { Copy-Item -LiteralPath $f.Path -Destination $dest -Force }
  Write-Host "Copiado. As fontes aparecem na lista 'Font' do Esquisso (recarregue a pagina se ja estiver aberta)." -ForegroundColor Green
}
