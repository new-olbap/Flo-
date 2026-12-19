@echo off
chcp 65001 >nul
cd /d "%~dp0"
set "Z=%TEMP%\penelope-maj"
if exist "%Z%" rmdir /s /q "%Z%"
mkdir "%Z%"
echo Telechargement de la derniere version de Penelope...
curl -L -f -s -o "%Z%\maj.zip" https://codeload.github.com/new-olbap/first_code_python/zip/refs/heads/claude/amazing-hamilton-sjyb86
if errorlevel 1 goto echec
tar -xf "%Z%\maj.zip" -C "%Z%"
if errorlevel 1 goto echec
set "SRC=%Z%\first_code_python-claude-amazing-hamilton-sjyb86\penelope\Assistant"
if not exist "%SRC%\agent.py" goto echec
rem Stop the Penelope already running, otherwise the old version keeps answering.
for /f "tokens=5" %%p in ('netstat -ano ^| findstr /r /c:":18766 .*LISTENING"') do taskkill /f /pid %%p >nul 2>&1
copy /y "%SRC%\*.py" . >nul
copy /y "%SRC%\index.html" . >nul
echo Mise a jour faite. Lancement de Penelope.
call Lancer.cmd
exit /b
:echec
echo La mise a jour n a pas pu etre telechargee. Rien n a ete change. Envoie une capture de cette fenetre a Claude.
pause
exit /b 1
