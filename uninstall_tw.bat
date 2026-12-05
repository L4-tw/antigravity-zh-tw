@echo off
setlocal EnableExtensions
cd /d "%~dp0"

echo ==================================================
echo   Antigravity Traditional Chinese (zh-TW) Uninstaller
echo ==================================================
echo.

call :resolve_node
if errorlevel 1 (
  echo [ERROR] Node.js was not found in PATH.
  echo If Node.js was never installed, this localization pack is not installed either.
  echo Otherwise, please install Node.js v22.13.0+ from https://nodejs.org/ and retry.
  echo.
  pause
  exit /b 1
)

echo [##########----------] 50%% Running node install.mjs uninstall...
node --disable-warning=ExperimentalWarning install.mjs uninstall
if errorlevel 1 goto :fail
echo [OK] Uninstall command completed.
echo.

echo [####################] 100%% Verifying cleanup state...
node --disable-warning=ExperimentalWarning install.mjs doctor
echo.

echo ==================================================
echo   [100%% COMPLETE] Uninstalled.
echo   Restart Antigravity if UI has not reverted.
echo ==================================================
pause
exit /b 0

:fail
echo.
echo ==================================================
echo   [ERROR] Uninstall stopped with exit code %errorlevel%.
echo   Check the message above for details.
echo ==================================================
pause
exit /b 1

:resolve_node
where node >nul 2>&1
if not errorlevel 1 exit /b 0
if exist "%ProgramFiles%\nodejs\node.exe" (
  set "PATH=%ProgramFiles%\nodejs;%PATH%"
)
if exist "%LocalAppData%\Programs\nodejs\node.exe" (
  set "PATH=%LocalAppData%\Programs\nodejs;%PATH%"
)
where node >nul 2>&1
exit /b %errorlevel%
