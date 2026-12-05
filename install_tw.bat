@echo off
setlocal
cd /d "%~dp0"

echo ==================================================
echo   Antigravity Traditional Chinese (zh-TW) Installer
echo ==================================================
echo.

where node >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Node.js was not found in PATH.
  echo Please install Node.js v22.13.0 or newer from https://nodejs.org/
  echo Then reopen this script.
  pause
  exit /b 1
)

node -e "const p=process.versions.node.split('.').map(Number); if(p[0]>22||(p[0]===22&&p[1]>=13)) process.exit(0); console.error('[ERROR] Node.js '+process.version+' is too old. Need >= v22.13.0.'); process.exit(1);"
if errorlevel 1 (
  echo Please upgrade Node.js to v22.13.0 or newer from https://nodejs.org/
  pause
  exit /b 1
)

echo [#####---------------] 25%% (1/4) Building manifest...
node install.mjs build-manifest
if errorlevel 1 goto :fail
echo [OK] Manifest built.
echo.

echo [##########----------] 50%% (2/4) Installing zh-TW pack and starting daemon...
node install.mjs install
if errorlevel 1 goto :fail
echo [OK] Installed and daemon started.
echo.

echo [###############-----] 75%% (3/4) Running doctor health check...
node --disable-warning=ExperimentalWarning install.mjs doctor
if errorlevel 1 goto :fail
echo [OK] Doctor check passed.
echo.

echo [####################] 100%% (4/4) Verifying live Antigravity window...
node --disable-warning=ExperimentalWarning install.mjs verify
if errorlevel 1 goto :warn_verify
echo [OK] Live window verified.
echo.

echo ==================================================
echo   [100%% COMPLETE] All steps succeeded.
echo   Restart Antigravity if UI has not refreshed.
echo ==================================================
pause
exit /b 0

:warn_verify
echo.
echo ==================================================
echo   [NOTICE] Install and doctor succeeded!
echo   Antigravity needs to be restarted once so the
echo   patched shortcut enables local CDP debugging.
echo   Please close and reopen Antigravity now.
echo ==================================================
pause
exit /b 0

:fail
echo.
echo ==================================================
echo   [ERROR] Setup stopped with exit code %errorlevel%.
echo   Check the log above for details.
echo ==================================================
pause
exit /b 1
