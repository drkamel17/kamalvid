@echo off
setlocal EnableExtensions
title OpenVid - Demarrage
cd /d "%~dp0"

echo ==========================================
echo   OpenVid - Lancement de l'application
echo ==========================================
echo.

rem --- Verification de Node.js ---
where node >nul 2>nul
if errorlevel 1 (
  echo [ERREUR] Node.js est introuvable dans le PATH.
  echo Installez Node.js ^(https://nodejs.org^) puis relancez ce fichier.
  echo.
  pause
  exit /b 1
)

rem --- Detection du gestionnaire de paquets (pnpm en priorite) ---
set "PM="
where pnpm >nul 2>nul && set "PM=pnpm"
if not defined PM (
  where corepack >nul 2>nul && set "PM=corepack pnpm"
)
if not defined PM (
  where npm >nul 2>nul && set "PM=npm"
)
if not defined PM (
  echo [ERREUR] Aucun gestionnaire de paquets trouve ^(pnpm, corepack ou npm^).
  echo.
  pause
  exit /b 1
)
echo Gestionnaire de paquets : %PM%
echo.

rem --- Installation des dependances si necessaire ---
if not exist "node_modules\next" (
  echo Installation des dependances ^(cela peut prendre un moment^)...
  call %PM% install
  if errorlevel 1 (
    echo.
    echo [ERREUR] L'installation des dependances a echoue.
    echo.
    pause
    exit /b 1
  )
  echo.
)

rem --- Fichier d'environnement ---
if not exist ".env" (
  if exist ".env.example" (
    copy /y ".env.example" ".env" >nul
    echo Fichier .env cree depuis .env.example ^(a completer si necessaire^).
    echo.
  )
)

rem --- Port (PORT=0 ferait choisir un port aleatoire a Next.js) ---
if not defined PORT set "PORT=3000"
set "URL=http://localhost:%PORT%"

echo Ouverture du navigateur sur %URL% dans quelques secondes...
echo Fermez cette fenetre pour arreter l'application.
echo.

start "" /b powershell -NoProfile -WindowStyle Hidden -Command "for ($i=0; $i -lt 60; $i++) { try { Invoke-WebRequest -UseBasicParsing '%URL%' -TimeoutSec 2 | Out-Null; break } catch { Start-Sleep -Milliseconds 1000 } }; Start-Process '%URL%'"

echo Lancement de Next.js en mode developpement...
echo.
call %PM% run dev

set "CODE=%ERRORLEVEL%"
echo.
echo Le serveur est arrete ^(code %CODE%^).
pause
endlocal & exit /b %CODE%
