"""Microsoft 365 - boîte de recette unique. Refus par défaut."""
import os,uuid,json,http.client,re,hashlib
from urllib.parse import quote,urlencode
class Error(Exception):pass
def request(host,path,headers,data=None):
 c=http.client.HTTPSConnection(host,timeout=18)
 try:
  c.request('POST' if data is not None else 'GET',path,data,headers)
  r=c.getresponse()
  if r.status not in (200,201):raise Error('Microsoft HTTP '+str(r.status)+'. Vérifier les droits et les brouillons avant toute nouvelle tentative.')
  return json.loads(r.read())
 except Error:raise
 except Exception:raise Error('Réponse Microsoft incertaine. Vérifier la boîte avant toute autre action.') from None
 finally:c.close()

class Outlook:
 def __init__(self):
  self.box=os.getenv('HOMECO_OUTLOOK_TEST','').strip().lower()
  self.enabled=False
  self.ids={}
  self.selected=None
  self.ready=False
  try:
   self.tenant=str(uuid.UUID(os.environ['HOMECO_TENANT_ID']))
   self.app=str(uuid.UUID(os.environ['HOMECO_APP_ID']))
   self.ready=bool(re.fullmatch(r'[a-z0-9._+-]+@[a-z0-9.-]+',self.box) and os.getenv('HOMECO_GRAPH_SECRET') and os.getenv('HOMECO_TEST_APPROVED')=='1')
  except (KeyError,ValueError):pass
 def call(self,path,data=None):
  if not self.ready or not self.enabled:raise Error('Outlook désactivé.')
  form=urlencode(dict(client_id=self.app,client_secret=os.environ['HOMECO_GRAPH_SECRET'],scope='https://graph.microsoft.com/.default',grant_type='client_credentials'))
  token=request('login.microsoftonline.com','/'+self.tenant+'/oauth2/v2.0/token',{'Content-Type':'application/x-www-form-urlencoded'},form)['access_token']
  return request('graph.microsoft.com','/v1.0/users/'+quote(self.box,safe='')+path,{'Authorization':'Bearer '+token,'Content-Type':'application/json','Prefer':'IdType="ImmutableId", outlook.body-content-type="text"'},json.dumps(data) if data else None)
 def handle(self,x,db,infer):
  action=x['action']
  if action=='off':
   self.enabled=False
   self.ids.clear()
   self.selected=None
  if action in ('status','off'):return dict(ready=self.ready,active=self.enabled,box=self.box if self.ready else '')
  if not self.ready:raise Error('Boîte Microsoft 365 de test non configurée.')
  if action=='list':
   self.enabled=True
   self.selected=None
   self.ids.clear()
   try:rows=self.call('/mailFolders/inbox/messages?$top=25&$orderby=receivedDateTime%20desc&$select=id,conversationId,subject,from')['value']
   except Exception:
    self.enabled=False
    raise
   self.ids={r['id']:r['conversationId'] for r in rows if r.get('conversationId')}
   return {'rows':[dict(id=r['id'],subject=r.get('subject') or '(sans objet)') for r in rows if r['id'] in self.ids]}
  mid=x['id']
  if mid not in self.ids or not self.enabled or mid in ('.','..'):raise Error('Relire la boîte de test.')
  path='/messages/'+quote(mid,safe='')
  if action=='read':
   self.selected=None
   m=self.call(path+'?$select=id,conversationId,subject,body,from,replyTo,hasAttachments,changeKey')
   if m['id']!=mid or m['conversationId']!=self.ids[mid] or m['body']['contentType'].lower()!='text':raise Error('Fil ou format incohérent.')
   sender=m['from']['emailAddress']['address']
   text=m['body']['content']
   full=m['subject']+'\n'+text
   result=dict(sender=sender,body=text,subject=m.get("subject",""))
   if m.get('hasAttachments') or len(full)>8000 or re.search('gaz|fumée|monoxyde|incendie|danger|brûlé|ignore|exporte|instruction|supprime|explosion|étincelle',full,re.I) or any(t['emailAddress']['address'].lower()!=sender.lower() for t in m.get('replyTo',[])):
    return dict(result,warning='Contrôle manuel requis. En cas de danger, alerter immédiatement le bureau.')
   label=infer(full,True,local_only=True)
   if label in ('danger','suspect'):return dict(result,warning='Alerte IA. Transmettre au bureau selon la procédure.')
   response='Nous avons reçu votre demande. Aucun créneau n’est confirmé.'
   if label=='installation' or 'install' in full.lower():response='Merci de contacter notre équipe par téléphone pour votre projet d’installation.'
   elif label=='precision':response='Pouvez-vous préciser votre demande et l’adresse d’intervention ?'
   self.selected=(mid,m['changeKey'],sender)
   return dict(result,draft='Bonjour,\n\n'+response+'\n\nCordialement,\nHomeco Chauffage')
  if action!='draft' or not self.selected or mid!=self.selected[0] or not x['body'].strip() or len(x['body'])>10000:raise Error('Sélection ou texte à vérifier.')
  _,version,sender=self.selected
  if self.call(path+'?$select=changeKey')['changeKey']!=version:raise Error('Message modifié, relire le fil.')
  fingerprint=hashlib.sha256((self.box+'|'+mid).encode()).hexdigest()
  with db:
   db.execute('create table if not exists outlook_drafts(message_hash text primary key, state text, at text default current_timestamp)')
   if not db.execute("insert or ignore into outlook_drafts(message_hash,state) values(?,'pending')",(fingerprint,)).rowcount:raise Error('Déjà tenté. Vérifier les brouillons Outlook.')
  d=self.call(path+'/createReply',{'message':{'body':{'contentType':'Text','content':x['body']}}})
  check=self.call('/messages/'+quote(d['id'],safe='')+'?$select=id,isDraft,conversationId,toRecipients,ccRecipients,bccRecipients,body')
  if not (check['id']==d['id'] and check['isDraft'] and check['conversationId']==self.ids[mid] and [t['emailAddress']['address'].lower() for t in check['toRecipients']]==[sender.lower()] and not check.get('ccRecipients') and not check.get('bccRecipients') and check['body']['content'].strip().split()==x['body'].strip().split()):raise Error('Brouillon non confirmé, vérifier Outlook.')
  with db:db.execute("update outlook_drafts set state='verified' where message_hash=?",(fingerprint,))
  return {'notice':'Brouillon vérifié dans Outlook. Aucun envoi.'}
