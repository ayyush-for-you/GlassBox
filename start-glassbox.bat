@echo off
setlocal
cd /d "%~dp0"

set "APP_URL=http://127.0.0.1:8000"

if not exist "backend\.venv\Scripts\python.exe" (
    echo [Glassbox] ERROR: backend\.venv\Scripts\python.exe was not found.
    pause
    exit /b 1
)

if not exist "frontend\dist\index.html" (
    echo [Glassbox] Building frontend once so it can be served at %APP_URL%...
    call npm.cmd --prefix frontend run build
    if errorlevel 1 (
        echo [Glassbox] ERROR: Frontend build failed.
        pause
        exit /b 1
    )
)

curl -sf "%APP_URL%/health" >nul 2>&1
if not errorlevel 1 (
    echo [Glassbox] Already running at %APP_URL%
    start "" "%APP_URL%"
    exit /b 0
)

echo [Glassbox] Starting server in minimized window...
start "Glassbox Server" /min "backend\.venv\Scripts\python.exe" -m uvicorn backend.main:app --host 127.0.0.1 --port 8000

for /L %%i in (1,1,20) do (
    curl -sf "%APP_URL%/health" >nul 2>&1
    if not errorlevel 1 (
        echo [Glassbox] Ready at %APP_URL%
        start "" "%APP_URL%"
        exit /b 0
    )
    timeout /t 1 /nobreak >nul
)

echo [Glassbox] Server started, but health check did not respond within 20s.
echo [Glassbox] Check the minimized "Glassbox Server" window for details.
pause
exit /b 1
