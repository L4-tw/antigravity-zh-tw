@echo off
setlocal
cd /d "%~dp0"

echo ==================================================
echo   Antigravity Codex Theme Uninstaller
echo ==================================================
echo.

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
