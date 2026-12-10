@echo off
setlocal
cd /d "%~dp0"
where py >nul 2>nul
if errorlevel 1 (set "PYTHON_CMD=python") else (set "PYTHON_CMD=py -3")
%PYTHON_CMD% -c "import http.server,webbrowser,threading; s=http.server.ThreadingHTTPServer(('127.0.0.1',0),http.server.SimpleHTTPRequestHandler); url='http://127.0.0.1:'+str(s.server_port)+'/'; print(url,flush=True); threading.Timer(.35,webbrowser.open,args=(url,)).start(); s.serve_forever()"
if errorlevel 1 pause
