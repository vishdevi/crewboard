# Stops the Crewboard backend and frontend processes started by start.ps1.
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$RunDir = Join-Path $Root ".run"

function Stop-ByPidFile($name, $pidFile) {
    if (-not (Test-Path $pidFile)) { return }
    $procId = (Get-Content $pidFile -ErrorAction SilentlyContinue | Select-Object -First 1)
    if ($procId) {
        $proc = Get-Process -Id $procId -ErrorAction SilentlyContinue
        if ($proc) {
            Write-Host "Stopping $name (pid $procId)"
            taskkill /PID $procId /T /F | Out-Null
        }
    }
    Remove-Item -Force -ErrorAction SilentlyContinue $pidFile
}

Stop-ByPidFile "backend" (Join-Path $RunDir "backend.pid")
Stop-ByPidFile "frontend" (Join-Path $RunDir "frontend.pid")
Write-Host "Crewboard stopped."
