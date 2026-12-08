@echo off
cd /d "%~dp0"
py -3 tests\run_tests.py
pause
