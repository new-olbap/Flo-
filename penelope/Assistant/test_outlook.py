import outlook,sqlite3,os,uuid,secrets
from unittest.mock import patch
db=sqlite3.connect(':memory:')
m={'id':'A','conversationId':'fil','subject':'Panne','from':{'emailAddress':{'address':'alice@example.test'}},'body':{'contentType':'text','content':'Panne de chauffage'},'changeKey':'v1'}
calls=[]
def fake(host,path,headers,data=None):
 if host=='login.microsoftonline.com':return {'access_token':secrets.token_hex()}
 assert host=='graph.microsoft.com' and path.startswith('/v1.0/users/bureau%40example.test/')
 calls.append((path,data))
 if 'inbox' in path:return {'value':[m]}
 if path.endswith('/createReply'):return {'id':'B'}
 if '/messages/B?' in path:return {'id':'B','conversationId':'fil','isDraft':True,'toRecipients':[m['from']],'body':{'content':'Bonjour'}}
 return m
def run(action,id='A'):
 return box.handle(dict(action=action,id=id,body='Bonjour'),db,lambda *a,**kw:'accuse')
def denied(action,id='A'):
 try:run(action,id)
 except outlook.Error:return
 raise AssertionError(action)
with patch.dict(os.environ,{},clear=True),patch('outlook.request',fake):
 box=outlook.Outlook()
 denied('list')
 os.environ.update(HOMECO_TEST_APPROVED='1',HOMECO_TENANT_ID=str(uuid.uuid4()),HOMECO_APP_ID=str(uuid.uuid4()),HOMECO_GRAPH_SECRET=secrets.token_hex(),HOMECO_OUTLOOK_TEST='bureau@example.test')
 box=outlook.Outlook()
 denied('read')
 run('list')
 denied('read','autre')
 denied('draft')
 m['hasAttachments']=True
 assert run('read')['warning']
 denied('draft')
 m['hasAttachments']=False
 assert run('read')['draft']
 assert 'vérifié' in run('draft')['notice']
 denied('draft')
 run('off')
 denied('read')
 assert len([p for p,d in calls if d])==1
print('OK Outlook simulé, périmètre, refus, pièce jointe, brouillon vérifié, doublon, coupure')
