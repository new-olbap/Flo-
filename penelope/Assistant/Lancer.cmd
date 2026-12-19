@echo off
cd /d "%~dp0"
if /i "%~1"=="--check" goto check
python -X utf8 window.py 2>nul
if not errorlevel 1 exit /b
python -X utf8 agent.py
if errorlevel 1 pause
exit /b
:check
python -X utf8 agent.py --check
exit /b %errorlevel%
