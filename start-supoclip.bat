@echo off
title SupoClip Launcher
echo ===================================================
echo             Starting SupoClip Services
echo ===================================================

:: 1. Ensure PostgreSQL is started
net start postgresql-x64-17 >nul 2>&1

:: 2. Ensure Ollama is running
tasklist /fi "imagename eq ollama.exe" | findstr /i "ollama.exe" >nul
if %errorlevel% neq 0 (
    echo Starting Ollama...
    start "Ollama" /min "%LOCALAPPDATA%\Programs\Ollama\ollama.exe" serve
)

:: 3. Ensure Redis is running
tasklist /fi "imagename eq redis-server.exe" | findstr /i "redis-server.exe" >nul
if %errorlevel% neq 0 (
    echo Starting Redis Server...
    start "Redis Server" /min "%LOCALAPPDATA%\Microsoft\WinGet\Packages\taizod1024.redis-windows-fork_Microsoft.Winget.Source_8wekyb3d8bbwe\redis-server.exe"
)

:: 4. Start SupoClip Backend
echo Starting SupoClip Backend API (Port 8000)...
start "SupoClip Backend" cmd /k "cd /d %~dp0backend && .venv\Scripts\activate && uvicorn src.main:app --host 0.0.0.0 --port 8000"

:: 5. Start SupoClip Video Worker
echo Starting SupoClip Video Worker...
start "SupoClip Worker" cmd /k "cd /d %~dp0backend && .venv\Scripts\activate && python -m src.workers.run_workers"

:: 6. Start SupoClip Frontend
echo Starting SupoClip Frontend UI (Port 3107)...
start "SupoClip Frontend" cmd /k "cd /d %~dp0frontend && pnpm run dev"

timeout /t 5 >nul
echo Opening SupoClip in browser...
start http://localhost:3107

echo ===================================================
echo SupoClip is running!
echo Frontend: http://localhost:3107
echo Backend:  http://localhost:8000
echo ===================================================
pause
