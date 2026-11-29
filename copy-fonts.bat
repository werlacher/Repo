@echo off
rem Double-click to copy fonts installed on this PC into the fonts folder, so Esquisso can use them.
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "scripts\copy-fonts.ps1"
pause
