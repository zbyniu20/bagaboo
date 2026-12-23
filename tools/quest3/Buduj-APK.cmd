@echo off
rem Dwuklik buduje podpisane APK dla Quest 3; szczegoly w build.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0build.ps1" %*
pause
