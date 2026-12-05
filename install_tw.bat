@echo off
setlocal EnableExtensions
cd /d "%~dp0"

echo ==================================================
echo   Antigravity Traditional Chinese (zh-TW) Installer
echo ==================================================
echo.

call :resolve_node
if errorlevel 1 (
  set "NODE_REASON=missing"
  goto :offer_winget
)

call :check_node_ver
if errorlevel 1 (
  set "NODE_REASON=outdated"
  goto :offer_winget
)

goto :run_install

:offer_winget
echo.
if /i "%NODE_REASON%"=="missing" (
  echo [WARN] Node.js was not found in PATH.
) else (
  echo [WARN] Your Node.js version is older than v22.13.0.
)
echo This installer requires Node.js v22.13.0 or newer ^(LTS recommended^).
echo.

where winget >nul 2>&1
if errorlevel 1 goto :manual_node

echo Windows winget is available.
choice /c YN /m "Auto-install/upgrade Node.js LTS via winget now"
if errorlevel 2 goto :manual_node

echo.
echo [INFO] Installing Node.js LTS via winget...
echo [INFO] If Windows UAC prompts for permission, please click Yes.
echo.
winget install --id OpenJS.NodeJS.LTS -e --accept-package-agreements --accept-source-agreements
if errorlevel 1 (
  echo.
  echo [WARN] winget install did not complete cleanly.
  echo Trying to detect Node.js anyway...
)

call :refresh_node_path
call :resolve_node
if errorlevel 1 (
  echo.
  echo [NOTICE] Node.js installation finished, but this window has not refreshed PATH yet.
  echo Please close this window and double-click install_tw.bat again.
  pause
  exit /b 1
)

call :check_node_ver
if errorlevel 1 (
  echo.
  echo [NOTICE] Detected an older Node.js in current PATH.
  echo Please close this window and double-click install_tw.bat again.
  echo If the issue persists, uninstall older Node.js versions first.
  pause
  exit /b 1
)

echo [OK] Node.js is ready!
echo.
goto :run_install

:manual_node
echo.
echo Please download and install Node.js LTS ^(v22.13.0 or newer^) from:
echo   https://nodejs.org/
echo Keep "Add to PATH" checked, close this window, and run install_tw.bat again.
echo.
pause
exit /b 1

:run_install
for /f "delims=" %%v in ('node -v') do set "NODE_VER=%%v"
echo [OK] Using Node.js %NODE_VER%
echo.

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

:refresh_node_path
if exist "%ProgramFiles%\nodejs\node.exe" (
  set "PATH=%ProgramFiles%\nodejs;%PATH%"
)
if exist "%LocalAppData%\Programs\nodejs\node.exe" (
  set "PATH=%LocalAppData%\Programs\nodejs;%PATH%"
)
exit /b 0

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

:check_node_ver
node -e "const p=process.versions.node.split('.').map(Number); if(p[0]>22||(p[0]===22&&p[1]>=13)) process.exit(0); console.error('[ERROR] Node.js '+process.version+' is too old. Need >= v22.13.0.'); process.exit(1);"
exit /b %errorlevel%
