@echo off
cd /d "%~dp0"
if exist client.env (
  node --env-file=client.env play.mjs
) else (
  node play.mjs
)
pause
