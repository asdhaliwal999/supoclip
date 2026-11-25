@echo off
title Stop SupoClip Services
echo Stopping SupoClip services...

taskkill /f /im uvicorn.exe >nul 2>&1
taskkill /f /fi "WINDOWTITLE eq SupoClip*" >nul 2>&1
taskkill /f /im redis-server.exe >nul 2>&1

echo SupoClip services stopped.
pause
