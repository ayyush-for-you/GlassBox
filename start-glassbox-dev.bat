@echo off
setlocal
cd /d "%~dp0"

if not exist "backend\.venv\Scripts\python.exe" (
    echo [Glassbox] ERROR: backend\.venv\Scripts\python.exe was not found.
    pause
    exit /b 1
)

echo [Glassbox] Starting backend dev server (port 8000, auto-reload)...
start "Glassbox Backend (Dev)" cmd /k "backend\.venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000 --reload"

echo [Glassbox] Starting frontend Vite dev server (port 5173)...
start "Glassbox Frontend (Dev)" cmd /k "npm.cmd --prefix frontend run dev"

timeout /t 2 /nobreak >nul
start "" "http://127.0.0.1:5173"
exit /b 0
