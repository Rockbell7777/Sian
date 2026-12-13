@echo off
setlocal
pushd "%~dp0"
powershell.exe -NoProfile -NonInteractive -Command "Start-Process -FilePath (Get-Command node.exe -ErrorAction Stop).Source -ArgumentList 'review.mjs','open' -WorkingDirectory (Get-Location).Path -WindowStyle Hidden"
if errorlevel 1 pause
popd
