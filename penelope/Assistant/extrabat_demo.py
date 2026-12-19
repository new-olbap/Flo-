"""Faux Extrabat en mémoire, au format de l'API 5.0.1, pour essayer l'agent sans accès réel.
Lancement : python -X utf8 Assistant\\agent.py --demo-api. Données fictives, perdues à l'arrêt."""
import re,unicodedata
import extrabat

def norm(t):return ''.join(c for c in unicodedata.normalize('NFD',str(t or '').casefold()) if not unicodedata.combining(c))
def tva(rate):return {'id':{'20':1,'10':2,'5.5':3}[rate],'taux':rate}

PARAMS={
 'civilites':[{'id':1,'libelle':'M.'},{'id':2,'libelle':'Mme'},{'id':3,'libelle':'M. et Mme'},{'id':4,'libelle':'Société','professionnel':True}],
 'client-statuts':[{'id':1,'libelle':'Client'},{'id':2,'libelle':'Prospect','prospect':True}],
 'origines-contact':[{'id':1,'libelle':'Téléphone'},{'id':2,'libelle':'Site internet'},{'id':3,'libelle':'Bouche-à-oreille'}],
 'type-adresse':[{'id':1,'libelle':'Principale'}],
 'type-telephone':[{'id':1,'libelle':'Portable'},{'id':2,'libelle':'Fixe'}],
}
ACTION_TYPES=[{'id':1,'libelle':'Appel téléphonique'},{'id':2,'libelle':'Rappel à faire'},{'id':3,'libelle':'Mail reçu'}]
ACTIONS=[]
# Deux Vidal et deux ballons pour vérifier que Pénélope demande avant de choisir.
CLIENTS={
 101:{'id':101,'nom':'Martin','prenom':'Alice','email':'alice.martin@example.test','telephones':[{'number':'0611223344'}],'adresses':[{'description':'8 rue des Tilleuls','codePostal':'37000','ville':'Tours'}]},
 102:{'id':102,'nom':'Vidal','prenom':'Louis','email':'','telephones':[{'number':'0247000001'}],'adresses':[{'description':'6 rue du Parc','codePostal':'37000','ville':'Tours'}]},
 103:{'id':103,'nom':'Vidal','prenom':'Jeanne','email':'','telephones':[{'number':'0622334455'}],'adresses':[{'description':'4 rue des Prés','codePostal':'37100','ville':'Tours'}]},
 104:{'id':104,'nom':'Petit','prenom':'Éva','email':'eva.petit@example.test','telephones':[],'adresses':[{'description':'3 rue Haute','codePostal':'37300','ville':'Joué-lès-Tours'}]},
}
ARTICLES=[{'id':i+1,'code':c,'libelle':l,'prix':p,'tauxTva':tva(t),'tenueStock':s} for i,(c,l,p,t,s) in enumerate([
 ('BAL150','Ballon eau chaude électrique 150 L','389.00','10',True),
 ('BAL200','Ballon eau chaude électrique 200 L','459.00','10',True),
 ('RAD1000','Radiateur acier 1000 W','212.50','10',True),
 ('THERMO','Thermostat d’ambiance programmable','96.00','5.5',True),
 ('CIRC25','Circulateur chauffage 25-60','248.00','10',True),
 ('ENT-GAZ','Entretien annuel chaudière gaz','145.00','10',False),
 ('MO','Main-d’œuvre (heure)','52.00','10',False),
 ('DEPL','Déplacement','35.00','10',False),
])]
PIECES=[{'id':501,'type':1,'client':101,'code':'D-0501','date':'2026-10-14T00:00:00','titre':'Remplacement radiateur','totalHT':264.5,'totalTTC':290.95,'statutDevis':{'libelle':'Envoyé'}},
 {'id':502,'type':1,'client':102,'code':'D-0502','date':'2026-11-28T00:00:00','titre':'Entretien chaudière','totalHT':145.0,'totalTTC':159.5,'statutDevis':{'libelle':'Accepté'}}]

def call(method,path,query=None,body=None):
 query=query or {}
 if method=='GET' and path=='/v2/clients':
  words=norm(query.get('q')).split()
  def text(c):return norm(' '.join([c['nom'],c['prenom'],c['email']]+[t['number'] for t in c['telephones']]+[' '.join(a.values()) for a in c['adresses']]))
  return [c for c in CLIENTS.values() if words and all(w in text(c) for w in words)][:int(query.get('nbitem',100))]
 m=re.fullmatch(r'/v3/client/(\d+)',path)
 if method=='GET' and m:
  if int(m[1]) not in CLIENTS:raise extrabat.Error('Élément introuvable dans Extrabat.')
  return CLIENTS[int(m[1])]
 if method=='GET' and path=='/v1/pieces':
  ids={int(x) for x in str(query.get('clients','')).split(',') if x}
  return sorted([p for p in PIECES if p['client'] in ids],key=lambda p:p['date'],reverse=True)[:int(query.get('nbitem',100))]
 if method=='GET' and path=='/v1/articles':
  n,page=int(query.get('nbitem',100)),int(query.get('page',1))
  return ARTICLES[(page-1)*n:page*n]
 if method=='GET' and path=='/v2/parametres/action/types':return ACTION_TYPES
 m=re.fullmatch(r'/v1/client/(\d+)/action',path)
 if method=='POST' and m:
  if int(m[1]) not in CLIENTS or not all(x['action'] in {t['id'] for t in ACTION_TYPES} for x in body):raise extrabat.Error('Requête refusée par Extrabat, données à vérifier.')
  ACTIONS.extend(dict(x,client=int(m[1]),id=len(ACTIONS)+1) for x in body)
  return {'id':len(ACTIONS)}
 m=re.fullmatch(r'/v1/article/(\d+)',path)
 if method=='GET' and m:return [a for a in ARTICLES if a['id']==int(m[1])]
 if method=='GET' and path=='/v3/profile':return {'user':{'id':1,'name':'Pénélope (démo)','defaultShopId':1}}
 if method=='GET' and path.startswith('/v1/parametres/') and path[15:] in PARAMS:return PARAMS[path[15:]]
 if method=='POST' and path=='/v1/client':
  label={p['id']:p['libelle'] for p in PARAMS['civilites']}
  if body['civilite'] not in label:raise extrabat.Error('Requête refusée par Extrabat, données à vérifier.')
  if query.get('forbidden_duplicate')=='true' and any(norm(c['nom']+c['prenom'])==norm(body['nom']+body.get('prenom','')) for c in CLIENTS.values()):
   raise extrabat.Error('Doublon refusé par Extrabat.')
  new=max(CLIENTS)+1
  CLIENTS[new]={'id':new,'nom':body['nom'],'prenom':body.get('prenom',''),'email':body.get('email',''),'telephones':[{'number':t['number']} for t in body.get('telephones',[])],
   'adresses':[{k:a[k] for k in ('description','codePostal','ville')} for a in body['adresses']]}
  return {'id':new,'nom':body['nom']}
 m=re.fullmatch(r'/v1/client/(\d+)/devis',path)
 if method=='POST' and m:
  if int(m[1]) not in CLIENTS or body['client']!=int(m[1]):raise extrabat.Error('Élément introuvable dans Extrabat.')
  new=max(p['id'] for p in PIECES)+1
  PIECES.append({'id':new,'type':1,'client':int(m[1]),'code':f'D-{new:04d}','date':body['date']+'T00:00:00','titre':body['titre'],'totalHT':body['totalHT'],'totalTTC':body['totalTTC'],'statutDevis':{'libelle':'Brouillon'}})
  return {'id':new,'code':f'D-{new:04d}'}
 raise extrabat.Error('Fonction absente du mode démo.')

def enable():
 extrabat.call=call
 extrabat.creds=('demo','demo')
 extrabat.DEMO=True
