# Starts the FastAPI backend and the Next.js frontend on Windows.
$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$RunDir = Join-Path $Root ".run"
$BackendDir = Join-Path $Root "backend"
$FrontendDir = Join-Path $Root "frontend"
$VenvDir = Join-Path $BackendDir ".venv"
$VenvPython = Join-Path $VenvDir "Scripts\python.exe"
$EnvFile = Join-Path $Root ".env"

function Info($msg) { Write-Host "==> $msg" -ForegroundColor Cyan }
function Success($msg) { Write-Host $msg -ForegroundColor Green }
function Fail($msg) { Write-Host "ERROR: $msg" -ForegroundColor Red; exit 1 }

New-Item -ItemType Directory -Force -Path $RunDir | Out-Null

# 1. Configuration checks
Info "Checking configuration"
foreach ($cmd in @("python", "node", "npm.cmd")) {
    if (-not (Get-Command $cmd -ErrorAction SilentlyContinue)) {
        Fail "'$cmd' is not installed or not on PATH."
    }
}

python -c "import sys; sys.exit(0 if sys.version_info >= (3, 10) else 1)"
if ($LASTEXITCODE -ne 0) { Fail "Python 3.10+ is required." }

node -e "process.exit(parseInt(process.versions.node) >= 18 ? 0 : 1)"
if ($LASTEXITCODE -ne 0) { Fail "Node.js 18+ is required." }

if (-not (Test-Path $EnvFile)) {
    Fail ".env not found. Copy .env.example to .env and configure SECRET_KEY."
}

Get-Content $EnvFile | ForEach-Object {
    $line = $_.Trim()
    if ($line -and -not $line.StartsWith("#") -and $line.Contains("=")) {
        $idx = $line.IndexOf("=")
        $name = $line.Substring(0, $idx).Trim()
        $val = $line.Substring($idx + 1).Trim().Trim('"').Trim("'")
        [Environment]::SetEnvironmentVariable($name, $val, "Process")
    }
}

$BackendPort = if ($env:BACKEND_PORT) { [int]$env:BACKEND_PORT } else { 8000 }
$FrontendPort = if ($env:FRONTEND_PORT) { [int]$env:FRONTEND_PORT } else { 3000 }
$FrontendMode = if ($env:FRONTEND_MODE) { $env:FRONTEND_MODE } else { "dev" }
if (-not $env:NEXT_PUBLIC_API_URL) {
    $env:NEXT_PUBLIC_API_URL = "http://localhost:$BackendPort"
}

if (-not $env:DATABASE_URL) { Fail "DATABASE_URL is not set in .env." }
if (-not $env:SECRET_KEY -or $env:SECRET_KEY -eq "change-me" -or $env:SECRET_KEY.Length -lt 32) {
    Fail "SECRET_KEY is missing, 'change-me', or shorter than 32 characters."
}

function Test-PidRunning($pidFile) {
    if (Test-Path $pidFile) {
        $procId = (Get-Content $pidFile -ErrorAction SilentlyContinue | Select-Object -First 1)
        if ($procId -and (Get-Process -Id $procId -ErrorAction SilentlyContinue)) {
            return $true
        }
    }
    return $false
}

$BackendPidFile = Join-Path $RunDir "backend.pid"
$FrontendPidFile = Join-Path $RunDir "frontend.pid"
if ((Test-PidRunning $BackendPidFile) -or (Test-PidRunning $FrontendPidFile)) {
    Fail "Services already appear to be running. Run .\stop.ps1 first."
}
Remove-Item -Force -ErrorAction SilentlyContinue $BackendPidFile, $FrontendPidFile

function Test-PortInUse($port) {
    $client = New-Object System.Net.Sockets.TcpClient
    try {
        $client.Connect("127.0.0.1", $port)
        return $true
    } catch {
        return $false
    } finally {
        $client.Dispose()
    }
}

if (Test-PortInUse $BackendPort) { Fail "Port $BackendPort is already in use. Change BACKEND_PORT in .env." }
if (Test-PortInUse $FrontendPort) { Fail "Port $FrontendPort is already in use. Change FRONTEND_PORT in .env." }

# 2. Backend dependencies
if (-not (Test-Path $VenvPython)) {
    Info "Creating Python virtual environment"
    python -m venv $VenvDir
    if ($LASTEXITCODE -ne 0) { Fail "Failed to create Python virtual environment." }
}

$ReqFile = Join-Path $BackendDir "requirements.txt"
$ReqStamp = Join-Path $VenvDir ".requirements.sha"
$ReqHash = (Get-FileHash $ReqFile -Algorithm SHA256).Hash
if (-not (Test-Path $ReqStamp) -or ((Get-Content $ReqStamp -Raw).Trim() -ne $ReqHash)) {
    Info "Installing backend packages"
    & $VenvPython -m pip install --quiet --upgrade pip
    & $VenvPython -m pip install --quiet -r $ReqFile
    if ($LASTEXITCODE -ne 0) { Fail "Failed to install backend requirements." }
    Set-Content -Path $ReqStamp -Value $ReqHash
}

# 3. Database connectivity check
Info "Checking database connectivity"
Push-Location $BackendDir
try {
    & $VenvPython -m app.check_db
    if ($LASTEXITCODE -ne 0) {
        Fail "Cannot connect to the database from DATABASE_URL. Check PostgreSQL or use SQLite in .env."
    }
} finally {
    Pop-Location
}

# 4. Frontend dependencies
$LockFile = Join-Path $FrontendDir "package-lock.json"
$NodeModules = Join-Path $FrontendDir "node_modules"
$LockStamp = Join-Path $NodeModules ".lock.sha"
$LockHash = (Get-FileHash $LockFile -Algorithm SHA256).Hash
if (-not (Test-Path $NodeModules) -or -not (Test-Path $LockStamp) -or ((Get-Content $LockStamp -Raw).Trim() -ne $LockHash)) {
    Info "Installing frontend packages (npm ci)"
    Push-Location $FrontendDir
    try {
        & npm.cmd ci --no-audit --no-fund --loglevel=error
        if ($LASTEXITCODE -ne 0) { Fail "npm ci failed." }
    } finally {
        Pop-Location
    }
    Set-Content -Path $LockStamp -Value $LockHash
}

# 5. Launch services
Info "Starting backend on port $BackendPort"
$BackendLog = Join-Path $RunDir "backend.log"
$BackendErrLog = Join-Path $RunDir "backend.err.log"
$BackendProc = Start-Process -FilePath $VenvPython `
    -ArgumentList @("-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "$BackendPort") `
    -WorkingDirectory $BackendDir `
    -RedirectStandardOutput $BackendLog `
    -RedirectStandardError $BackendErrLog `
    -WindowStyle Hidden `
    -PassThru
Set-Content -Path $BackendPidFile -Value $BackendProc.Id

if ($FrontendMode -eq "prod") {
    Info "Building frontend (production mode)"
    Push-Location $FrontendDir
    try {
        & npm.cmd run build
        if ($LASTEXITCODE -ne 0) { Fail "Frontend build failed." }
    } finally {
        Pop-Location
    }
    $FrontArgs = "/c npm.cmd run start -- -p $FrontendPort"
} else {
    $FrontArgs = "/c npm.cmd run dev -- -p $FrontendPort"
}

Info "Starting frontend on port $FrontendPort ($FrontendMode mode)"
$FrontendLog = Join-Path $RunDir "frontend.log"
$FrontendErrLog = Join-Path $RunDir "frontend.err.log"
$FrontendProc = Start-Process -FilePath "cmd.exe" `
    -ArgumentList $FrontArgs `
    -WorkingDirectory $FrontendDir `
    -RedirectStandardOutput $FrontendLog `
    -RedirectStandardError $FrontendErrLog `
    -WindowStyle Hidden `
    -PassThru
Set-Content -Path $FrontendPidFile -Value $FrontendProc.Id

# 6. Wait for readiness
function Wait-Service($name, $url, $proc) {
    for ($i = 0; $i -lt 90; $i++) {
        if ($proc.HasExited) {
            & (Join-Path $Root "stop.ps1") | Out-Null
            Fail "$name exited early. Check logs in .run\"
        }
        try {
            $resp = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 2
            if ($resp.StatusCode -ge 200 -and $resp.StatusCode -lt 400) {
                return
            }
        } catch {
            Start-Sleep -Seconds 1
        }
    }
    & (Join-Path $Root "stop.ps1") | Out-Null
    Fail "$name did not become ready in time. Check logs in .run\"
}

Wait-Service "Backend" "http://127.0.0.1:$BackendPort/health" $BackendProc
Wait-Service "Frontend" "http://127.0.0.1:$FrontendPort/login" $FrontendProc

Success "Crewboard is running"
Write-Host "  App:      http://localhost:$FrontendPort"
Write-Host "  API:      http://localhost:$BackendPort"
Write-Host "  Swagger:  http://localhost:$BackendPort/docs"
Write-Host "  Logs:     $RunDir\*.log      Stop with: .\stop.ps1"
