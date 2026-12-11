@echo off
REM gimoo runner - kills stale servers, then boots backend + frontend.
REM Usage:  run.bat         (fast boot: keeps the Vite dependency cache)
REM         run.bat clean   (destroy caches + force re-optimize - use after dependency trouble)
REM         run.bat lan     (also listen on the Wi-Fi address so a phone/tablet can open the
REM                          app; the backend then accepts private-network origins: JIMOO_LAN=1)
REM         Flags combine: run.bat clean lan
REM Why fast by default: wiping node_modules\.vite + --force made EVERY launch
REM re-bundle all dependencies before the first page could load.
title gimoo runner
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo [gimoo] Node.js not found. Install it from https://nodejs.org/ first.
  pause
  exit /b 1
)

for /f "tokens=1 delims=." %%v in ('node -p "process.versions.node.split('.')[0]"') do set NODEMAJOR=%%v
if %NODEMAJOR% LSS 20 (
  echo [gimoo] Node.js 20+ required, found %NODEMAJOR%. Update from https://nodejs.org/.
  pause
  exit /b 1
)

REM ---- 1. kill stale servers holding OLD code in RAM ----
REM The backend keeps the SYSTEM prompt + Gemini context cache in memory,
REM the frontend keeps the old bundle. A reboot without killing them = old AI.
echo [gimoo] Stopping stale backend ^(8787^) + frontend ^(5173^)...
for %%P in (8787 5173) do (
  for /f "tokens=5" %%a in ('netstat -ano ^| findstr ":%%P " ^| findstr LISTENING') do (
    taskkill /F /PID %%a >nul 2>nul
  )
)
REM belt + suspenders: kill orphaned gimoo node windows by title
taskkill /FI "WINDOWTITLE eq gimoo backend*" /F >nul 2>nul
taskkill /FI "WINDOWTITLE eq gimoo frontend*" /F >nul 2>nul
timeout /t 1 /nobreak >nul

REM ---- 2. deps: install only when missing or package-lock.json changed ----
node -e "const fs=require('fs');try{const t=fs.statSync('node_modules/.package-lock.json').mtimeMs;process.exit(fs.statSync('package-lock.json').mtimeMs>t||fs.statSync('package.json').mtimeMs>t?1:0)}catch(e){process.exit(1)}"
if errorlevel 1 (
  echo [gimoo] Installing dependencies...
  call npm install
  if errorlevel 1 (
    echo [gimoo] npm install failed.
    pause
    exit /b 1
  )
) else (
  echo [gimoo] Dependencies up to date.
)

REM ---- 3. flags: clean (destroy caches), lan (phone access) ----
set DEVFLAGS=--open
set DOCLEAN=0
set JIMOO_LAN=
for %%A in (%*) do (
  if /i "%%A"=="clean" set DOCLEAN=1
  if /i "%%A"=="lan" set JIMOO_LAN=1
)
if "%DOCLEAN%"=="0" goto skipclean
set DEVFLAGS=--force --open
echo [gimoo] Destroying caches: dist + Vite optimize cache...
if exist dist rd /s /q dist
if exist node_modules\.vite rd /s /q node_modules\.vite
if exist node_modules\.cache rd /s /q node_modules\.cache
:skipclean
if "%JIMOO_LAN%"=="1" (
  set DEVFLAGS=%DEVFLAGS% --host
  echo [gimoo] LAN mode: open the "Network:" URL printed in the frontend window on your phone.
  echo [gimoo] Phone browsers treat plain http as insecure: clipboard, WebGPU and the on-device
  echo [gimoo] background remover are limited there. Use the https Vercel copy for the full set.
)

if not exist .env (
  echo [gimoo] No .env found - backend will run the offline mock brain.
  echo [gimoo] Copy .env.example to .env and set GEMINI_API_KEY for the live Gemini brain.
)

echo [gimoo] Starting backend (fresh SYSTEM prompt + thinking budgets)...
start "gimoo backend" cmd /k "npm run server"

REM start the frontend right away (it does not need the backend to boot)
echo [gimoo] Starting frontend...
start "gimoo frontend" cmd /k "npm run dev -- %DEVFLAGS%"

REM poll backend health instead of a fixed wait (usually ready in ~1s)
set /a TRIES=0
:health
curl -s -m 2 http://127.0.0.1:8787/api/health >nul 2>nul
if not errorlevel 1 goto healthy
set /a TRIES+=1
if %TRIES% GEQ 15 goto nohealth
timeout /t 1 /nobreak >nul
goto health
:healthy
echo [gimoo] Backend is up.
goto done
:nohealth
echo [gimoo] Backend not answering yet - check the "gimoo backend" window, then open http://127.0.0.1:8787/api/health
:done

echo.
echo [gimoo] Done. Old servers killed. Use "run.bat clean" if the browser shows stale code.
echo [gimoo] Confirm new AI: http://127.0.0.1:8787/api/health - look at model + fix block.
timeout /t 3 >nul
