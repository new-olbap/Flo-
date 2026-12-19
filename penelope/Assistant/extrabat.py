"""Client de l'API officielle Extrabat (accès partenaire, User API Key). Les secrets restent dans le coffre Windows.
Installation : python -X utf8 Assistant\\extrabat.py --enregistrer"""
import hashlib,http.client,json,sys
from urllib.parse import urlencode
import deepseek_vault as vault
HOST='api.extrabat.com'
TARGET='HomecoChauffage/Penelope/Extrabat/v1'
class Error(Exception):pass
creds=None
DEMO=False

def headers(user_key,client_secret):
 # Doc Extrabat : X-EXTRABAT-SECURITY = sha256(User API Key + client_secret)
 return {'X-EXTRABAT-API-KEY':user_key,'X-EXTRABAT-SECURITY':hashlib.sha256((user_key+client_secret).encode()).hexdigest(),
  'Accept':'application/json','Content-Type':'application/json'}

def restore():
 global creds
 creds=None
 try:
  raw=vault.read(TARGET)
  if raw:creds=tuple(json.loads(raw))
 except (OSError,ValueError):pass

def call(method,path,query=None,body=None):
 if not creds:raise Error('API Extrabat non configurée sur ce poste.')
 connection=http.client.HTTPSConnection(HOST,timeout=30)
 try:
  connection.request(method,path+('?'+urlencode(query) if query else ''),json.dumps(body) if body is not None else None,headers(*creds))
  res=connection.getresponse()
  data=res.read()
  if res.status>=300:raise Error({400:'Requête refusée par Extrabat, données à vérifier.',401:'Clé Extrabat refusée.',403:'Droits insuffisants pour l’utilisateur Extrabat de Pénélope.',404:'Élément introuvable dans Extrabat.',429:'Trop de requêtes Extrabat, réessayez dans une minute.'}.get(res.status,f'Extrabat a répondu {res.status}.'))
  return json.loads(data) if data.strip() else {}
 except Error:raise
 except Exception:raise Error('Extrabat injoignable ou réponse illisible.') from None
 finally:connection.close()

if __name__=='__main__':
 if '--oublier' in sys.argv:
  vault.forget(TARGET);print('Accès Extrabat retiré de ce poste.')
 elif '--enregistrer' in sys.argv:
  from getpass import getpass
  key=getpass('User API Key (fiche de l’utilisateur Pénélope dans Extrabat) : ').strip()
  secret=getpass('client_secret (fourni par api@extrabat.com) : ').strip()
  if not key or not secret or not (key+secret).isascii() or any(c.isspace() for c in key+secret):sys.exit('Clé ou secret invalide. Rien enregistré.')
  vault.save(json.dumps([key,secret]),TARGET)
  print('Accès Extrabat enregistré dans le coffre Windows.')
 else:print(__doc__)
