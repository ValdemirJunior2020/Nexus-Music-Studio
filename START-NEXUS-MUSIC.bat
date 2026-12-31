@echo off
setlocal
title Nexus Music Studio Launcher
cd /d "%~dp0"
set "ACE_DIR=%USERPROFILE%\Downloads\ACE-Music-V1-Flash"
set "ACE_EXE=%USERPROFILE%\.local\bin\acemusic.exe"
set "ACEMUSIC_PYTHON=%ACE_DIR%\.venv\Scripts\python.exe"
set "STUDIO_DIR=%~dp0"
echo Starting Nexus Music Studio...
if not exist "%ACE_EXE%" goto missing
if not exist "%ACEMUSIC_PYTHON%" goto missing
if not exist "%STUDIO_DIR%studio.mjs" goto missing
where node >nul 2>&1
if errorlevel 1 goto missing
powershell -NoProfile -Command "try { $r=Invoke-RestMethod 'http://127.0.0.1:11434/api/tags' -TimeoutSec 3; exit 0 } catch { exit 1 }"
if errorlevel 1 (
  where ollama >nul 2>&1
  if errorlevel 1 (
    echo Ollama not found. Manual lyrics can still be used.
  ) else (
    start "Nexus Ollama" cmd /k ollama serve
  )
)
powershell -NoProfile -Command "try { $r=Invoke-RestMethod 'http://127.0.0.1:23765/api/identity' -TimeoutSec 3; if ($r.service -eq 'acemusic') { exit 0 }; exit 2 } catch { exit 1 }"
if errorlevel 2 goto conflict
if errorlevel 1 start "ACE Music Engine" /D "%ACE_DIR%" "%ACE_EXE%" serve
powershell -NoProfile -Command "try { $r=Invoke-RestMethod 'http://127.0.0.1:8787/health' -TimeoutSec 8; if ($r.library) { exit 0 }; exit 2 } catch { exit 1 }"
if errorlevel 2 goto conflict
if errorlevel 1 (
  if exist "%STUDIO_DIR%.env" (
    start "Nexus Music Studio" /D "%STUDIO_DIR%." cmd /k node --env-file=.env studio.mjs
  ) else (
    start "Nexus Music Studio" /D "%STUDIO_DIR%." cmd /k node studio.mjs
  )
)
echo Checking studio connection...
powershell -NoProfile -Command "$deadline=(Get-Date).AddSeconds(60); do { try { $r=Invoke-RestMethod 'http://127.0.0.1:8787/health' -TimeoutSec 8; if ($r.library) { exit 0 } } catch {}; Start-Sleep -Seconds 2 } while ((Get-Date) -lt $deadline); exit 1"
if errorlevel 1 (
  echo Studio did not respond. Check the server window for errors.
  pause
  exit /b 1
)
start "" "http://127.0.0.1:8787"
echo Studio opened. Leave engine and studio windows running.
echo Music models may still be warming up.
exit /b 0
:missing
echo Missing ACE executable, Python environment, Node.js or studio.mjs.
echo Check the installation and run this file from the Nexus Music Studio folder.
pause
exit /b 1
:conflict
echo A different service may be using a required port. Check ports 23765 and 8787.
pause
exit /b 1
