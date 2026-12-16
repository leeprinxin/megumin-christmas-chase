@echo off
chcp 65001 >nul
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo 找不到 Node.js，請先安裝：https://nodejs.org/
  pause
  exit /b 1
)

netstat -ano | findstr /r /c:":5173 .*LISTENING" >nul
if not errorlevel 1 (
  echo 遊戲伺服器已經在執行，直接開啟瀏覽器。
  start "" http://localhost:5173
  timeout /t 3 >nul
  exit /b 0
)

echo 遊戲網址：http://localhost:5173
echo 關閉這個視窗即可停止伺服器。
start "" http://localhost:5173
node server.mjs
pause
