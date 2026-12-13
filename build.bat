@echo off
chcp 65001 >nul
title Aurelune - budowanie
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Nie znaleziono Node.js. Zainstaluj wersje LTS z https://nodejs.org i uruchom ten plik ponownie.
  pause & exit /b 1
)

echo [1/2] Instalowanie zaleznosci (pierwszy raz trwa kilka minut)...
call npm install
if errorlevel 1 ( echo Blad podczas npm install. & pause & exit /b 1 )

echo [2/2] Budowanie plikow .exe...
call npm run dist
if errorlevel 1 ( echo Blad podczas budowania. & pause & exit /b 1 )

echo.
echo Gotowe! Pliki znajdziesz w folderze "dist":
echo   Aurelune-2.0.0-setup.exe      - instalator
echo   Aurelune-2.0.0-portable.exe  - wersja przenosna (bez instalacji)
start "" "%~dp0dist"
pause
