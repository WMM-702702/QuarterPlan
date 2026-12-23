@echo off
setlocal
cd /d "%~dp0"
"runtime\python.exe" -B -X utf8 launcher.py %*
if errorlevel 1 pause
