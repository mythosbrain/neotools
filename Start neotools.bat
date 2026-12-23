@echo off
cd /d "%~dp0"
where py >nul 2>nul
if errorlevel 1 (python neotools.py start) else (py neotools.py start)
if errorlevel 1 pause
