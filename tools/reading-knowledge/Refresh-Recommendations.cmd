@echo off
setlocal
pushd "%~dp0"
python -c "import sys; exit(sys.version_info.major != 3)" >nul 2>nul
if errorlevel 1 (
  py -3 -X utf8 "..\..\tools\reading-knowledge\library.py" --refresh
) else (
  python -X utf8 "..\..\tools\reading-knowledge\library.py" --refresh
)
if errorlevel 1 (
  echo Update failed. Existing files were kept.
  pause
  exit /b 1
)
start "" "%~dp0Open-Reading-Library.html"
popd
