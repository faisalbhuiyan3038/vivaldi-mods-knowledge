# Vivaldi Mods installer for Windows.
#
#   irm https://raw.githubusercontent.com/faisalbhuiyan3038/vivaldi-mods-knowledge/main/install.ps1 | iex
#
# What it does, and nothing more:
#   1. Downloads this project (the latest release, or main if there is none) into
#      %LOCALAPPDATA%\vivaldi-mods.
#   2. Finds Python 3.8+; if there is none, downloads the official "embeddable" Python
#      from python.org into that same folder (no installer, no admin rights, nothing
#      changed on the system).
#   3. Opens the Vivaldi Mods page in your web browser, where you pick mods.
#   4. Offers a "Vivaldi Mods" Start menu shortcut, so next time you don't need this command.
# Remove everything later by deleting that folder (and the shortcut).
#
# Optional settings (environment variables):
#   VIVALDI_MODS_REF=main         use a branch or tag instead of the latest release
#   VIVALDI_MODS_SOURCE=<path>    use a local copy of the project or a .zip of it (for testing)
#   VIVALDI_MODS_HOME=<folder>    keep everything in another folder
#   VIVALDI_MODS_NO_UI=1          set up only, don't open the page
#   VIVALDI_MODS_NO_SHORTCUT=1    don't offer a shortcut
#   VIVALDI_MODS_PRIVATE_PYTHON=1 ignore installed Python and use the private copy (for testing)

& {
    $ErrorActionPreference = 'Stop'
    $ProgressPreference = 'SilentlyContinue'   # makes downloads far faster in Windows PowerShell

    $Repo = 'faisalbhuiyan3038/vivaldi-mods-knowledge'
    $ScriptUrl = "https://raw.githubusercontent.com/$Repo/main/install.ps1"
    $PyVersion = '3.12.8'                      # python.org embeddable build, used only if Python is missing
    $PyStandalone = 'https://github.com/astral-sh/python-build-standalone/releases/download/20241016/cpython-3.12.7%2B20241016-x86_64-pc-windows-msvc-install_only.tar.gz'

    try {
        [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
    } catch { }

    function Say($text) { Write-Host $text }
    function Step($text) { Write-Host ''; Write-Host "==> $text" -ForegroundColor Cyan }
    function Fail($text) {
        Write-Host ''
        Write-Host "Sorry, that did not work: $text" -ForegroundColor Red
        throw 'VivaldiModsInstallFailed'
    }

    function Test-Interactive {
        try {
            return ($Host.Name -eq 'ConsoleHost') -and [Environment]::UserInteractive -and -not [Console]::IsInputRedirected
        } catch { return $false }
    }

    # curl.exe and tar.exe come with Windows 10 1803 and later, and are much faster than
    # Invoke-WebRequest and Expand-Archive. Older Windows uses the PowerShell ones.
    # Windows' own copies only: a GNU tar from Git would read "C:\..." as a remote host and can't unpack .zip.
    $Curl = Get-Command (Join-Path $env:SystemRoot 'System32\curl.exe') -ErrorAction SilentlyContinue
    $Tar = Get-Command (Join-Path $env:SystemRoot 'System32\tar.exe') -ErrorAction SilentlyContinue

    function Get-File($url, $dest) {
        if ($Curl) {
            & $Curl.Source -fsSL --retry 2 --connect-timeout 20 -o $dest $url
            if ($LASTEXITCODE -eq 0) { return }
            Remove-Item -LiteralPath $dest -Force -ErrorAction SilentlyContinue
        }
        Invoke-WebRequest -Uri $url -OutFile $dest -UseBasicParsing
    }

    function Expand-Zip($zip, $dest) {
        if ($Tar) {
            & $Tar.Source -xf $zip -C $dest
            if ($LASTEXITCODE -eq 0) { return }
        }
        Expand-Archive -LiteralPath $zip -DestinationPath $dest -Force
    }

    # The commit a branch or tag points at (one tiny request), or '' if GitHub can't say.
    function Get-Commit($ref) {
        try {
            $r = Invoke-WebRequest -Uri "https://api.github.com/repos/$Repo/commits/$ref" -UseBasicParsing `
                -Headers @{ Accept = 'application/vnd.github.sha' } -TimeoutSec 20
            # Windows PowerShell returns this content type as bytes.
            $body = if ($r.Content -is [byte[]]) { [Text.Encoding]::UTF8.GetString($r.Content) } else { [string]$r.Content }
            $sha = $body.Trim()
            if ($sha -match '^[0-9a-f]{40}$') { return $sha }
        } catch { }
        return ''
    }

    # ------------------------------------------------------------ the project files

    function Get-LatestRelease {
        try {
            $r = Invoke-RestMethod -Uri "https://api.github.com/repos/$Repo/releases/latest" -UseBasicParsing
            return [string]$r.tag_name
        } catch { return '' }
    }

    function Get-Project($data) {
        $tmp = Join-Path $data 'download.tmp'
        if (Test-Path $tmp) { Remove-Item $tmp -Recurse -Force }
        $x = Join-Path $tmp 'x'
        New-Item -ItemType Directory -Path $x -Force | Out-Null

        $sha = ''
        $source = $env:VIVALDI_MODS_SOURCE
        if ($source -and (Test-Path $source -PathType Container)) {
            Say "Using the local copy in $source"
            $ref = 'local'
            $dest = Join-Path $x 'src'
            New-Item -ItemType Directory -Path $dest | Out-Null
            Get-ChildItem -LiteralPath $source -Force |
                Where-Object { $_.Name -notin @('.git', 'node_modules', '__pycache__') } |
                ForEach-Object { Copy-Item -LiteralPath $_.FullName -Destination $dest -Recurse -Force }
        } else {
            if ($source) {
                $ref = 'custom'
                $url = $source
            } else {
                $ref = $env:VIVALDI_MODS_REF
                if (-not $ref) { $ref = Get-LatestRelease }
                if (-not $ref) { $ref = 'main' }
                # Nothing new since last time: keep the copy we have.
                $sha = Get-Commit $ref
                $have = Join-Path $data 'repo\.vivaldi-mods-sha'
                if ($sha -and (Test-Path $have) -and (Test-Path (Join-Path $data 'repo\tools\patcher\vivaldi_patcher.py')) -and
                        ((Get-Content -LiteralPath $have -TotalCount 1).Trim() -eq $sha)) {
                    Set-Content -LiteralPath (Join-Path $data 'repo\.vivaldi-mods-ref') -Value $ref -Encoding ASCII
                    Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue
                    Say "Vivaldi Mods is up to date ($ref)."
                    return
                }
                $url = "https://codeload.github.com/$Repo/zip/$(if ($sha) { $sha } else { $ref })"
            }
            Say "Downloading Vivaldi Mods ($ref)..."
            $zip = Join-Path $tmp 'project.zip'
            if (Test-Path $url -PathType Leaf) { Copy-Item -LiteralPath $url -Destination $zip } else { Get-File $url $zip }
            Expand-Zip $zip $x
        }

        $src = Get-ChildItem -LiteralPath $x -Directory | Select-Object -First 1
        if (-not $src -or -not (Test-Path (Join-Path $src.FullName 'tools\patcher\vivaldi_patcher.py'))) {
            throw 'The download did not contain the project.'
        }
        Set-Content -LiteralPath (Join-Path $src.FullName '.vivaldi-mods-ref') -Value $ref -Encoding ASCII
        if ($sha) { Set-Content -LiteralPath (Join-Path $src.FullName '.vivaldi-mods-sha') -Value $sha -Encoding ASCII }

        $repo = Join-Path $data 'repo'
        $old = Join-Path $data 'repo.old'
        if (Test-Path $old) { Remove-Item $old -Recurse -Force }
        if (Test-Path $repo) { Rename-Item -LiteralPath $repo -NewName 'repo.old' }
        try {
            Move-Item -LiteralPath $src.FullName -Destination $repo
        } catch {
            if (Test-Path $old) { Rename-Item -LiteralPath $old -NewName 'repo' }
            throw
        }
        if (Test-Path $old) { Remove-Item $old -Recurse -Force -ErrorAction SilentlyContinue }
        Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue
    }

    # ------------------------------------------------------------ Python

    # Each candidate is @(program, extra arguments...).
    function Test-Python($candidate) {
        $ErrorActionPreference = 'Continue'
        try {
            $exe = $candidate[0]
            $rest = @($candidate | Select-Object -Skip 1)
            & $exe @rest -c 'import sys; sys.exit(0 if sys.version_info >= (3, 8) else 1)' *> $null
            return ($LASTEXITCODE -eq 0)
        } catch { return $false }
    }

    function Find-Python($data) {
        $candidates = @()
        $private = Join-Path $data 'python\python.exe'
        if (Test-Path $private) { $candidates += , @($private) }
        if ($env:VIVALDI_MODS_PRIVATE_PYTHON) {
            if ($candidates.Count -gt 0 -and (Test-Python $candidates[0])) { return , $candidates[0] }
            return $null
        }
        if (Get-Command py -CommandType Application -ErrorAction SilentlyContinue) { $candidates += , @('py', '-3') }
        foreach ($name in 'python', 'python3') {
            foreach ($cmd in @(Get-Command $name -CommandType Application -All -ErrorAction SilentlyContinue)) {
                # Skip the Microsoft Store placeholder: it only offers to install Python.
                if ($cmd.Source -notlike '*\WindowsApps\*') { $candidates += , @($cmd.Source) }
            }
        }
        foreach ($c in $candidates) {
            if (Test-Python $c) { return , $c }
        }
        return $null
    }

    function Get-Python($data) {
        $arch = switch ($env:PROCESSOR_ARCHITECTURE) { 'ARM64' { 'arm64' } 'x86' { 'win32' } default { 'amd64' } }
        $dir = Join-Path $data 'python'
        if (Test-Path $dir) { Remove-Item $dir -Recurse -Force }
        Say "Downloading a private copy of Python from python.org (about 11 MB, kept in $dir)..."
        try {
            $zip = Join-Path $data 'python.zip'
            Get-File "https://www.python.org/ftp/python/$PyVersion/python-$PyVersion-embed-$arch.zip" $zip
            New-Item -ItemType Directory -Path $dir -Force | Out-Null
            Expand-Zip $zip $dir
            Remove-Item $zip -Force
        } catch {
            # python.org unreachable: a standalone build from GitHub instead (x64 only).
            if ($arch -ne 'amd64') { throw }
            Say 'python.org could not be reached; trying a standalone build from GitHub...'
            $tgz = Join-Path $data 'python.tar.gz'
            Get-File $PyStandalone $tgz
            tar -xzf $tgz -C $data   # unpacks to .\python
            if ($LASTEXITCODE -ne 0) { throw 'Could not unpack Python.' }
            Remove-Item $tgz -Force
        }
        $exe = Join-Path $dir 'python.exe'
        if (-not (Test-Python @($exe))) { throw 'The downloaded Python does not run.' }
        return , @($exe)
    }

    # ------------------------------------------------------------ shortcut

    function Update-Launcher($data) {
        # The script the shortcut runs: it updates, then opens the page.
        $launcher = Join-Path $data 'vivaldi-mods.ps1'
        $fromRepo = Join-Path $data 'repo\install.ps1'
        if (Test-Path $fromRepo) { Copy-Item -LiteralPath $fromRepo -Destination $launcher -Force }
        else { Get-File $ScriptUrl $launcher }
        return $launcher
    }

    function Add-Shortcut($data) {
        if ($env:VIVALDI_MODS_NO_SHORTCUT) { return }
        $asked = Join-Path $data '.shortcut-asked'
        if ((Test-Path $asked) -or -not (Test-Interactive)) { return }
        New-Item -ItemType File -Path $asked -Force | Out-Null
        $answer = Read-Host 'Add "Vivaldi Mods" to your Start menu, so next time you can open it from there? [Y/n]'
        if ($answer -match '^\s*[nN]') { return }

        $launcher = Update-Launcher $data
        $lnk = Join-Path ([Environment]::GetFolderPath('Programs')) 'Vivaldi Mods.lnk'
        $q = { param($s) "'" + ($s -replace "'", "''") + "'" }
        $command = "`$env:VIVALDI_MODS_HOME = $(& $q $data); `$env:VIVALDI_MODS_NO_SHORTCUT = '1'; & $(& $q $launcher)"
        $shell = New-Object -ComObject WScript.Shell
        $sc = $shell.CreateShortcut($lnk)
        $sc.TargetPath = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
        $sc.Arguments = "-NoProfile -ExecutionPolicy Bypass -Command `"$command`""
        $sc.WorkingDirectory = $data
        $sc.Description = 'Pick and install mods for the Vivaldi browser'
        $icon = Join-Path $env:LOCALAPPDATA 'Vivaldi\Application\vivaldi.exe'
        if (Test-Path $icon) { $sc.IconLocation = "$icon,0" }
        $sc.Save()
        Say 'Added: Vivaldi Mods, in your Start menu'
    }

    # ------------------------------------------------------------ main

    try {
        Say 'Vivaldi Mods installer'
        $data = $env:VIVALDI_MODS_HOME
        if (-not $data) { $data = Join-Path $env:LOCALAPPDATA 'vivaldi-mods' }
        New-Item -ItemType Directory -Path $data -Force | Out-Null

        Step 'Getting the mods'
        try {
            Get-Project $data
        } catch {
            if (Test-Path (Join-Path $data 'repo\tools\patcher\vivaldi_patcher.py')) {
                Say "Couldn't download the latest version ($($_.Exception.Message)). Using the copy from last time."
            } else {
                Fail "couldn't download the project ($($_.Exception.Message)). Check your internet connection and try again."
            }
        }

        Step 'Checking for Python'
        $py = Find-Python $data
        if (-not $py) {
            Say "Python 3 isn't installed."
            try { $py = Get-Python $data }
            catch { Fail "couldn't get Python ($($_.Exception.Message)). Install Python 3 from python.org and run this again." }
        }
        Say "Using $($py -join ' ')"

        # Keep the shortcut's script as new as the project.
        if (Test-Path (Join-Path $data 'vivaldi-mods.ps1')) { Update-Launcher $data | Out-Null }
        try { Add-Shortcut $data } catch { Say "(Couldn't add the shortcut: $($_.Exception.Message))" }

        $patcher = Join-Path $data 'repo\tools\patcher\vivaldi_patcher.py'
        $exe = $py[0]
        $pyArgs = @($py | Select-Object -Skip 1) + @($patcher, 'ui')
        if ($env:VIVALDI_MODS_NO_UI) {
            Step 'Ready'
            Say "Set up in $data. Open the page with:"
            $quoted = ($pyArgs | ForEach-Object { "'" + $_ + "'" }) -join ' '
            Say "  & '$exe' $quoted"
            return
        }

        Step 'Opening the Vivaldi Mods page in your browser'
        $refFile = Join-Path $data 'repo\.vivaldi-mods-ref'
        $env:VIVALDI_MODS_REF = if (Test-Path $refFile) { (Get-Content -LiteralPath $refFile -TotalCount 1).Trim() } else { 'main' }
        & $exe @pyArgs
    } catch {
        if ("$_" -ne 'VivaldiModsInstallFailed') {
            Write-Host ''
            Write-Host "Sorry, something went wrong: $_" -ForegroundColor Red
        }
    }
}
