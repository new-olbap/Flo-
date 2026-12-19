import os,subprocess,webbrowser
from pathlib import Path
def launch(url):
 for folder in ('ProgramFiles(x86)','ProgramFiles','LOCALAPPDATA'):
  exe=Path(os.environ.get(folder,'C:/'))/'Microsoft/Edge/Application/msedge.exe'
  if exe.is_file():
   try:
    subprocess.Popen([str(exe),'--app='+url])
    return
   except OSError:pass
 webbrowser.open(url)
if __name__=='__main__':
 import urllib.request
 url='http://127.0.0.1:18766/'
 with urllib.request.urlopen(url,timeout=2) as r:
  if 'Pénélope · Homeco Chauffage' not in r.read().decode():raise SystemExit(1)
 launch(url)
