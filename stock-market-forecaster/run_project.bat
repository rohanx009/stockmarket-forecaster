@echo off
setlocal
set "ROOT=%~dp0"
set "BACKEND=%ROOT%backend"
set "FRONTEND=%ROOT%frontend"
set "VENV_PY=%BACKEND%\.venv\Scripts\python.exe"

where py >nul 2>nul
if errorlevel 1 (
  echo Python launcher "py" was not found. Install Python 3.12 and try again.
  pause
  exit /b 1
)

if not exist "%VENV_PY%" (
  echo Creating backend virtual environment...
  py -3.12 -m venv "%BACKEND%\.venv"
  if errorlevel 1 goto setup_failed
)

echo Installing backend requirements...
"%VENV_PY%" -m pip install --upgrade pip
if errorlevel 1 goto setup_failed
"%VENV_PY%" -m pip install -r "%BACKEND%\requirements.txt"
if errorlevel 1 goto setup_failed

where npm >nul 2>nul
if errorlevel 1 (
  echo npm was not found. Install Node.js 18 or newer and try again.
  pause
  exit /b 1
)

echo Installing frontend requirements...
pushd "%FRONTEND%"
call npm install
if errorlevel 1 (
  popd
  goto setup_failed
)
popd

echo Starting FastAPI and Vite...
start "Stock Forecaster API" /D "%BACKEND%" cmd /k ""%VENV_PY%" -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000"
timeout /t 2 /nobreak >nul
start "Stock Forecaster Frontend" /D "%FRONTEND%" cmd /k "npm run dev"
echo.
echo Frontend: http://localhost:5173
echo API docs: http://localhost:8000/docs
echo Leave both server windows open while using the application.
exit /b 0

:setup_failed
echo.
echo Setup failed. Review the error above, check the README troubleshooting section, then run this script again.
pause
exit /b 1
