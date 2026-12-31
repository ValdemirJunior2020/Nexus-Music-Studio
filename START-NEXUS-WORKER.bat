@echo off
setlocal
cd /d "%~dp0"
title Nexus Online Worker
if not exist ".env.worker" (
  echo Missing .env.worker. Follow docs\FASE-10-WORKER.md first.
  pause
  exit /b 1
)
node --env-file=.env.worker online-worker.mjs
pause
