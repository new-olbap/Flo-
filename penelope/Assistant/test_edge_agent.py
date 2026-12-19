"""Agent v11 sur un faux pilote Edge : aucun navigateur, données fictives."""
import json
from types import SimpleNamespace
from unittest.mock import patch
import api_agent,cloud,edge_agent,extrabat,pilot

class FakeBridge:
 def __init__(self):
  self.picker=SimpleNamespace(bound=None)
  self.calls=[];self.waits=2;self.login=False
 def run(self,x,email,db):
  self.calls.append(x)
  a=x['action']
  if a=='prepareLookup':
   if self.login:return {'wait':True,'notice':'Connecte-toi dans Edge. La recherche reprendra automatiquement dès que le compte sera reconnu.'}
   self.waits-=1
   return {'wait':True,'notice':'Chargement…'} if self.waits>0 else {'ready':True}
  if a=='capture':return {'file':'C:/Captures/x.html'}
  if a=='lookup':
   if x['term']=='Inconnu':return {'searched':True,'notice':'Aucun client trouvé. Vérifie le nom dicté ou utilise une référence.'}
   return {'searched':True,'choices':[{'token':'tA','name':'Martin Alice','city':'Tours'},{'token':'tB','name':'Martin Luc','city':'Amboise'}]}
  if a=='chooseClient':
   self.picker.bound=(None,'url','Martin Luc','Amboise','ctx'+x['token'],0)
   return {'opened':True,'clientLabel':'Martin Luc · Amboise','clientContext':self.picker.bound[4]}
  assert x.get('clientContext')==self.picker.bound[4]
  if a=='contactClient':return {'notice':'Martin Luc\nTéléphone · 06 00 00 00 00'}
  if a=='priceArticle':
   if x['term']=='main':return {'articles':[{'label':'Main d’œuvre technicien','ref':'MO1','cents':6000,'offerId':'o-mo'}]}
   if x['term'].startswith('ballon'):return {'articles':[{'label':'Ballon ECS 200 Litres','ref':'ECS','cents':105600,'offerId':'o-ecs'}]}
   return {'notice':'Aucun tarif TTC vérifiable dans les suggestions.'}
  if a=='fillQuote':return {'filled':True,'totals':[100000,11600,111600],'notice':'Devis rempli et relu dans Edge.'}
  raise pilot.Stop('Action inattendue '+a)

def tool(name,args,i='c1'):return {'role':'assistant','content':None,'tool_calls':[{'id':i,'type':'function','function':{'name':name,'arguments':json.dumps(args)}}]}
def model(*replies):
 it,seen=iter(replies),[]
 return seen,patch.object(cloud,'converse',side_effect=lambda m,t:(seen.append((list(m),t)),next(it))[1])

edge_agent.driver=d=FakeBridge()
with patch.object(edge_agent.time,'sleep'):
 # Recherche : Edge préparé, homonymes numérotés, jetons cachés au modèle.
 seen,p=model(tool('chercher_client',{'terme':'Martin'}),tool('ouvrir_client',{'numero':2},'c2'),{'role':'assistant','content':'Fiche de Luc Martin ouverte.'})
 with p:r=edge_agent.ask('Ouvre Luc Martin',[],None,{'account':'Pénélope – Agent IA Homeco','remember':True})
 assert r=={'text':'Fiche de Luc Martin ouverte.'}
 assert [c['action'] for c in d.calls]==['prepareLookup']*2+['lookup','chooseClient']
 assert d.calls[0]['start'] is True and d.calls[1]['start'] is False and d.calls[0]['remember'] is True
 choix=seen[1][0][-1]['content']
 assert 'Martin Luc' in choix and 'tA' not in choix and 'tB' not in choix
 assert [t['function']['name'] for t in seen[0][1]]==[t['function']['name'] for t in edge_agent.TOOLS]
 assert 'chooseClient' in json.dumps(d.calls[-1]) and d.calls[-1]['token']=='tB'

 # Lecture de la fiche ouverte.
 assert '06 00' in edge_agent.READS['coordonnees_client']({})['resultat']

 # Article : « main d’œuvre » ne trouve rien, « main » trouve. Prix TTC à la française.
 d.calls.clear()
 assert edge_agent.chercher_article({'terme':'main d’œuvre'})==[{'code':'MO1','libelle':'Main d’œuvre technicien','prix_ttc':'60,00'}]
 assert [c['term'] for c in d.calls]==['main d’œuvre','main']
 assert edge_agent.chercher_article({'terme':'ballon 200 litres'})[0]['code']=='ECS'
 assert 'N’invente' in edge_agent.chercher_article({'terme':'chaudière'})['consigne']

 # Devis : rien dans Edge avant le clic, récapitulatif TTC, quantité signalée, clic à usage unique.
 d.calls.clear()
 seen,p=model(tool('remplir_devis',{'lignes':[{'code':'ECS','quantite':1},{'code':'mo1','quantite':2}]}))
 with p:r=edge_agent.ask('Fais le devis')
 assert r['confirm'] and not d.calls
 assert 'Client : Martin Luc · Amboise' in r['text'] and '2 × MO1' in r['text'] and 'Total prévu : 1176,00 € TTC' in r['text'] and 'corrige les quantités' in r['text']
 out,done=api_agent.confirm(r['confirm'])
 assert d.calls[-1]=={'action':'fillQuote','clientContext':'ctxtB','confirmed':True,'offers':['o-ecs','o-mo']}
 assert out['text'].startswith('Rempli dans Edge · 1000,00 € HT · 116,00 € TVA · 1116,00 € TTC') and done==('remplir_devis',done[1]) and done[1]['client']=='Martin Luc · Amboise'
 assert api_agent.confirm(r['confirm'])[1] is None and len(d.calls)==1

 # Article non lu pour ce client, autre client ouvert : erreur rendue au modèle, rien à confirmer.
 edge_agent.chercher_article({'terme':'ballon'})
 d.picker.bound=(None,'url','Martin Alice','Tours','ctxtA',0)
 seen,p=model(tool('remplir_devis',{'lignes':[{'code':'ECS','quantite':1}]}),{'role':'assistant','content':'Je relis le catalogue.'})
 with p:r=edge_agent.ask('Fais le devis')
 assert 'confirm' not in r and 'non lu pour ce client' in seen[1][0][-1]['content']

 # Connexion requise : message transmis, pas de boucle.
 d.login=True;d.calls.clear()
 try:edge_agent.chercher_client({'terme':'Inconnu'});raise AssertionError
 except extrabat.Error as e:assert 'Connecte-toi' in str(e) and len(d.calls)==1
 d.login=False;d.waits=1
 assert 'N’invente' in edge_agent.chercher_client({'terme':'Inconnu'})['consigne']
assert 'C:/Captures/x.html' in edge_agent.capturer_page({})['resultat']
for q in ('Capture la page','prends une capture','fais une photo de l’écran'):assert 'C:/Captures/x.html' in edge_agent.ask(q,[['capture la page','ancien chemin']])['text']  # aucun appel à l'IA
d.waits=1;assert 'ouvert' in edge_agent.READS['ouvrir_extrabat']({})['resultat'] and d.calls[-1]['action']=='prepareLookup'
print('OK agent Edge : recherche, homonymes, articles, devis confirmé une fois, erreurs rendues au modèle')
