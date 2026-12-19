import hashlib,json
from unittest.mock import patch
import api_agent,cloud,extrabat

h=extrabat.headers('cle','secret')
assert h['X-EXTRABAT-SECURITY']==hashlib.sha256(b'clesecret').hexdigest() and h['X-EXTRABAT-API-KEY']=='cle'

def tool(name,args,i='c1'):return {'role':'assistant','content':None,'tool_calls':[{'id':i,'type':'function','function':{'name':name,'arguments':json.dumps(args)}}]}
calls=[]
def fake_extrabat(method,path,query=None,body=None):
 calls.append((method,path,query,body))
 return [{'id':'42','nom':'Martin'}]
routes={'chercher_client':('GET','/clients'),'fiche_client':('GET','/clients/{client_id}'),'creer_devis':('POST','/clients/{client_id}/devis')}

with patch.dict(api_agent.ROUTES,routes),patch.object(extrabat,'call',side_effect=fake_extrabat):
 # Lecture : l'outil est exécuté et son résultat renvoyé au modèle.
 replies=iter([tool('chercher_client',{'terme':'Martin'}),{'role':'assistant','content':'Un client : Martin (42).'}])
 seen=[]
 with patch.object(cloud,'converse',side_effect=lambda m,t:(seen.append(list(m)),next(replies))[1]):
  r=api_agent.ask('Cherche Martin',[['avant','réponse'],'pas une paire'])
 assert r=={'text':'Un client : Martin (42).'}
 assert calls==[('GET','/clients',{'terme':'Martin'},None)]
 assert seen[0][1]=={'role':'user','content':'avant'} and len(seen[0])==4
 assert seen[1][-1]['role']=='tool' and '42' in seen[1][-1]['content']

 # Écriture : rien n'est envoyé avant la confirmation, et la confirmation ne sert qu'une fois.
 calls.clear()
 args={'client_id':'42','titre':'Ballon 200 L','lignes':[{'designation':'Ballon','quantite':1}]}
 with patch.object(cloud,'converse',return_value=tool('creer_devis',args)):
  r=api_agent.ask('Fais un devis')
 assert r['confirm'] and 'Ballon 200 L' in r['text'] and calls==[]
 out,done=api_agent.confirm(r['confirm'])
 assert out['done'] and done==('creer_devis',args)
 assert calls==[('POST','/clients/42/devis',None,{'titre':'Ballon 200 L','lignes':[{'designation':'Ballon','quantite':1}]})]
 out,done=api_agent.confirm(r['confirm'])
 assert done is None and len(calls)==1
 assert api_agent.confirm(None)[1] is None

 # Identifiant piégé : encodé dans le chemin.
 calls.clear()
 api_agent.execute('fiche_client',{'client_id':'../admin'})
 assert calls[0][1]=='/clients/..%2Fadmin'

# Route non reliée ou outil inventé : erreur rendue au modèle, pas de plantage.
replies=iter([tool('creer_client_x',{}),tool('chercher_article',{'terme':'ballon'},'c2'),{'role':'assistant','content':'Catalogue indisponible.'}])
seen=[]
with patch.object(cloud,'converse',side_effect=lambda m,t:(seen.append(list(m)),next(replies))[1]):
 assert api_agent.ask('Prix du ballon ?')['text']=='Catalogue indisponible.'
assert 'pas encore reliée' in seen[1][-1]['content'] and 'pas encore reliée' in seen[2][-1]['content']
print('OK agent API : lecture, confirmation unique, chemin encodé, route manquante')
