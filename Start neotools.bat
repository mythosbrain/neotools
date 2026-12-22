@echo off
cd /d "%~dp0"
where py >nul 2>nul && (py neotools.py start) || (python neotools.py start)
if errorlevel 1 pause
