@echo off
setlocal enabledelayedexpansion
title SupoClip - One-Time Setup & Installation
echo ===================================================
echo        SupoClip Windows Automated Installer
echo ===================================================
echo.

cd /d "%~dp0"

:: 1. Check Node.js
echo [1/8] Checking Node.js installation...
where node >nul 2>&1
if %errorlevel% neq 0 (
    echo Node.js not detected. Attempting to install Node.js LTS via winget...
    winget install OpenJS.NodeJS.LTS --accept-package-agreements --accept-source-agreements
    if %errorlevel% neq 0 (
        echo [!] Please install Node.js (LTS version) manually from https://nodejs.org/ and re-run this script.
        pause
        exit /b 1
    )
    echo Refreshing PATH...
    call refreshenv >nul 2>&1
) else (
    for /f "tokens=*" %%v in ('node -v') do echo Found Node.js: %%v
)

:: 2. Check pnpm
echo.
echo [2/8] Checking pnpm package manager...
where pnpm >nul 2>&1
if %errorlevel% neq 0 (
    echo Installing pnpm globally...
    npm install -g pnpm
    if %errorlevel% neq 0 (
        echo [!] Failed to install pnpm globally. Please run 'npm install -g pnpm' manually.
        pause
        exit /b 1
    )
) else (
    for /f "tokens=*" %%v in ('pnpm -v') do echo Found pnpm: %%v
)

:: 3. Check Python
echo.
echo [3/8] Checking Python installation...
where python >nul 2>&1
if %errorlevel% neq 0 (
    echo Python not detected. Attempting to install Python 3.11 via winget...
    winget install Python.Python.3.11 --accept-package-agreements --accept-source-agreements
    if %errorlevel% neq 0 (
        echo [!] Please install Python 3.11 or higher manually from https://python.org/ and re-run this script.
        pause
        exit /b 1
    )
    call refreshenv >nul 2>&1
) else (
    for /f "tokens=*" %%v in ('python --version') do echo Found Python: %%v
)

:: 4. Check FFmpeg
echo.
echo [4/8] Checking FFmpeg installation...
where ffmpeg >nul 2>&1
if %errorlevel% neq 0 (
    echo FFmpeg not detected. Installing Gyan FFmpeg via winget...
    winget install Gyan.FFmpeg --accept-package-agreements --accept-source-agreements
    if %errorlevel% neq 0 (
        echo [!] Note: FFmpeg was not automatically installed.
        echo Please install FFmpeg (e.g. winget install Gyan.FFmpeg) and ensure ffmpeg is in your PATH.
    )
) else (
    echo Found FFmpeg in PATH.
)

:: 5. Check Redis Server
echo.
echo [5/8] Checking Redis...
tasklist /fi "imagename eq redis-server.exe" | findstr /i "redis-server.exe" >nul
if %errorlevel% neq 0 (
    where redis-server >nul 2>&1
    if %errorlevel% neq 0 (
        echo Installing Redis for Windows via winget...
        winget install taizod1024.redis-windows-fork --accept-package-agreements --accept-source-agreements >nul 2>&1
    )
)
echo Redis check completed.

:: 6. Setup Configuration Files (.env)
echo.
echo [6/8] Configuring environment files...
if not exist ".env" (
    if exist ".env.example" (
        copy /y ".env.example" ".env" >nul
        echo Created root .env from .env.example
    )
)
if not exist "backend\.env" (
    if exist "backend\.env.example" (
        copy /y "backend\.env.example" "backend\.env" >nul
        echo Created backend\.env from template
    ) else if exist ".env" (
        copy /y ".env" "backend\.env" >nul
        echo Copied root .env to backend\.env
    )
)
if not exist "frontend\.env.local" (
    (
        echo NEXT_PUBLIC_APP_URL=http://localhost:3107
        echo DATABASE_URL=postgresql://postgres:postgres@localhost:5432/supoclip
        echo NEXTAUTH_SECRET=supoclip_local_secret_key_change_in_production_12345
        echo NEXTAUTH_URL=http://localhost:3107
        echo FASTAPI_URL=http://127.0.0.1:8000
    ) > "frontend\.env.local"
    echo Created frontend\.env.local with local default settings
)

:: 7. Setup Backend (Virtualenv & Dependencies via uv)
echo.
echo [7/8] Setting up Backend Python environment...
if not exist "backend\.venv" (
    echo Creating Python virtual environment in backend\.venv...
    python -m venv backend\.venv
)

echo Installing Python package tools and backend dependencies...
backend\.venv\Scripts\python.exe -m pip install --upgrade pip uv >nul 2>&1

cd backend
..\backend\.venv\Scripts\uv.exe sync
if %errorlevel% neq 0 (
    echo [!] 'uv sync' failed, falling back to pip install...
    ..\backend\.venv\Scripts\python.exe -m pip install -r requirements.txt 2>nul || ..\backend\.venv\Scripts\python.exe -m pip install -e .
)
cd ..
echo Backend setup complete.

:: 8. Setup Frontend (pnpm install & Prisma generate)
echo.
echo [8/8] Installing Frontend dependencies and setting up Prisma...
cd frontend
call pnpm install
if %errorlevel% neq 0 (
    echo [!] Warning: pnpm install encountered an issue. Retrying with --no-frozen-lockfile...
    call pnpm install --no-frozen-lockfile
)

echo Generating Prisma client...
call pnpm exec prisma generate

echo Attempting database schema push (requires PostgreSQL running)...
call pnpm exec prisma db push >nul 2>&1
cd ..

echo.
echo ===================================================
echo        SupoClip Installation Complete!
echo ===================================================
echo.
echo Next steps:
echo  1. Make sure PostgreSQL is running on port 5432.
echo  2. (Optional) Run Ollama if using local LLM: 'ollama serve'
echo  3. Launch SupoClip anytime with:
echo     start-supoclip.bat
echo.
pause
