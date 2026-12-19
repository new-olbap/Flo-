"""Copie uniquement les poids et fichiers de modèle attendus, après vérification."""
from pathlib import Path
import hashlib,json,shutil,sys
root=Path(__file__).resolve().parent
if len(sys.argv)!=2:sys.exit('Indique le chemin du dossier Assistant de ton installation originale.')
source=Path(sys.argv[1]).resolve(strict=True)
dest=(root/'Assistant').resolve(strict=True)
def digest(f):
 with f.open('rb') as stream:return hashlib.file_digest(stream,'sha256').hexdigest()
for name,expected in json.loads((root/'modeles.json').read_text('utf8')).items():
 src=(source/name).resolve(strict=True)
 dst=(dest/name).resolve()
 if not src.is_relative_to(source) or not dst.is_relative_to(dest):sys.exit('Chemin inattendu')
 if dst.exists():
  if digest(dst)!=expected:sys.exit('Fichier local différent, conservé '+name)
  continue
 if digest(src)!=expected:sys.exit('Modèle différent '+name)
 dst.parent.mkdir(parents=True,exist_ok=True)
 with src.open('rb') as r,dst.open('xb') as w:shutil.copyfileobj(r,w)
 if digest(dst)!=expected:sys.exit('Copie non conforme '+name)
print('Modèles locaux vérifiés.')
