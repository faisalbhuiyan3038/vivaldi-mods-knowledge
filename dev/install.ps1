# Runs the real installer on code that isn't on main yet.
#
#   .\dev\install.ps1                    this checkout, uncommitted changes included
#   .\dev\install.ps1 -Branch feat/x     a branch pushed to GitHub, with that branch's own install.ps1
#
# Keeps everything in %LOCALAPPDATA%\vivaldi-mods-dev, apart from the normal installer's folder.
# Apply on the page still changes the Vivaldi you pick there.

param([ValidateNotNullOrEmpty()][string]$Branch)

$ErrorActionPreference = 'Stop'
$slug = 'faisalbhuiyan3038/vivaldi-mods-knowledge'
$root = Split-Path $PSScriptRoot -Parent
$data = Join-Path $env:LOCALAPPDATA 'vivaldi-mods-dev'

if ($Branch) {
    $line = git ls-remote "https://github.com/$slug.git" "refs/heads/$Branch" | Select-Object -First 1
    if ($LASTEXITCODE -ne 0) { throw "Couldn't ask GitHub about branch '$Branch'." }
    if (-not $line) { throw "Branch '$Branch' isn't on GitHub. Push it, or leave out -Branch to use this checkout." }
    $source = $null
    $ref = ($line -split '\s')[0]   # the commit, so the installer script and the project always match
    Write-Host "Branch $Branch is at $ref"
    $installer = Invoke-RestMethod -Uri "https://raw.githubusercontent.com/$slug/$ref/install.ps1" -UseBasicParsing
} else {
    $source = $root
    $ref = $null
    $installer = Get-Content -LiteralPath (Join-Path $root 'install.ps1') -Raw
}

# Without an old copy the installer can't fall back to it, so a failed download is an error here.
$old = Join-Path $data 'repo'
if (Test-Path -LiteralPath $old) { Remove-Item -LiteralPath $old -Recurse -Force }

$settings = @{
    VIVALDI_MODS_SOURCE      = $source
    VIVALDI_MODS_REF         = $ref
    VIVALDI_MODS_HOME        = $data
    VIVALDI_MODS_NO_SHORTCUT = '1'
}
$before = @{}
foreach ($name in $settings.Keys) { $before[$name] = [Environment]::GetEnvironmentVariable($name) }
try {
    foreach ($name in $settings.Keys) { Set-Item -LiteralPath "Env:$name" -Value $settings[$name] }
    Invoke-Expression $installer   # the way irm | iex runs it
} finally {
    foreach ($name in $before.Keys) { Set-Item -LiteralPath "Env:$name" -Value $before[$name] }
}
