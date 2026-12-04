@echo off
setlocal EnableExtensions
title STJ-593X APEX // NASA Glenn Mach 3.0+ Supersonic Turbojet Digital Twin
cd /d "%~dp0"

echo ============================================================================
echo   NASA GLENN PROPULSION GOVERNANCE // STJ-593X "APEX" DIGITAL TWIN
echo   Zero-Bypass (BPR = 0.00) Mach 3.2 Supersonic Afterburning Turbojet
echo   Modular TypeScript + Vite + Three.js + 10D HRTF Spatial Acoustics
echo ============================================================================
echo.

REM --- Auto-add common Windows Node.js / Bun install paths if missing from PATH ---
if exist "%ProgramFiles%\nodejs\node.exe" set "PATH=%ProgramFiles%\nodejs;%PATH%"
if exist "%ProgramFiles(x86)%\nodejs\node.exe" set "PATH=%ProgramFiles(x86)%\nodejs;%PATH%"
if exist "%LOCALAPPDATA%\Programs\nodejs\node.exe" set "PATH=%LOCALAPPDATA%\Programs\nodejs;%PATH%"
if exist "%USERPROFILE%\.bun\bin\bun.exe" set "PATH=%USERPROFILE%\.bun\bin;%PATH%"
if exist "%APPDATA%\npm" set "PATH=%APPDATA%\npm;%PATH%"

set "PKG_MGR="

where bun >nul 2>&1
if not errorlevel 1 goto :USE_BUN

where node >nul 2>&1
if not errorlevel 1 goto :USE_NODE

echo [ERROR] Neither Node.js nor Bun was found on your system PATH.
echo.
echo Checked standard locations:
echo   - %ProgramFiles%\nodejs
echo   - %ProgramFiles(x86)%\nodejs
echo   - %LOCALAPPDATA%\Programs\nodejs
echo   - %USERPROFILE%\.bun\bin
echo.
echo Please install Node.js LTS from: https://nodejs.org/
echo If you just installed Node.js, restart your PC or open a new terminal and run start.bat again.
echo.
pause
exit /b 1

:USE_BUN
set "PKG_MGR=bun"
for /f "tokens=*" %%v in ('bun -v 2^>nul') do echo [OK] Detected Bun v%%v
goto :CHECK_MODULES

:USE_NODE
set "PKG_MGR=npm"
for /f "tokens=*" %%v in ('node -v 2^>nul') do echo [OK] Detected Node.js %%v
where npm >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Node.js was found, but npm is missing from PATH.
    pause
    exit /b 1
)
for /f "tokens=*" %%v in ('call npm -v 2^>nul') do echo [OK] Detected npm v%%v
goto :CHECK_MODULES

:CHECK_MODULES
if exist "node_modules\vite" (
    echo [OK] Dependencies already present in node_modules.
    goto :LAUNCH_SERVER
)

echo.
echo [SETUP] Installing project dependencies using %PKG_MGR%...
if "%PKG_MGR%"=="bun" (
    call bun install
) else (
    call npm install
)
if errorlevel 1 (
    echo.
    echo [ERROR] Dependency installation failed. Check your internet connection and try again.
    pause
    exit /b 1
)
echo [OK] Dependencies installed successfully.

:LAUNCH_SERVER
echo.
echo [LAUNCH] Starting Vite development server at http://localhost:5173
echo [INFO]   Your default browser will open automatically once ready.
echo [INFO]   Press Ctrl+C in this window to stop the simulation server.
echo.

if "%PKG_MGR%"=="bun" (
    call bun run dev -- --port 5173 --open
) else (
    call npm run dev -- --port 5173 --open
)

echo.
echo [SHUTDOWN] STJ-593X APEX server stopped.
pause
endlocal
