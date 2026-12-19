import cloud,json,secrets
from unittest.mock import patch
with patch('cloud.http.client.HTTPSConnection') as conn:
 r=conn.return_value.getresponse.return_value
 r.status=200
 r.read.return_value=json.dumps({'choices':[{'message':{'content':json.dumps({'intent':'relance_sav'})}}]})
 key='AQ.'+secrets.token_hex(24)
 assert cloud.configure(key,'gemini')['provider']=='gemini'
 assert conn.call_args.args[0]=='generativelanguage.googleapis.com'
 args=conn.return_value.request.call_args.args
 assert args[1]=='/v1beta/openai/chat/completions' and json.loads(args[2])['model']=='gemini-3.1-flash-lite'
 assert key not in args[2] and key not in str(cloud.state())
 assert cloud.matches({'remote':True,'provider':'gemini'}) and not cloud.matches({'remote':True,'provider':'openai'})
 assert cloud.classify(key,'Qui relancer ?', ['relance_sav'])=='relance_sav'
 assert 'thinking' not in json.loads(args[2])
 r.read.return_value=json.dumps({'choices':[{'message':{'content':'{"intent":"send"}'}}]})
 try:cloud.classify(key,'relancer',['relance_sav'])
 except cloud.CloudError:pass
 else:raise AssertionError()
 for status in (400,401,403,429):
  r.status=status
  try:cloud.configure(key,'gemini')
  except cloud.CloudError:pass
  else:raise AssertionError()
  assert not cloud.key
 assert not cloud.configure('')['active']
 print('OK Gemini simulé, fournisseur, réponses, refus, déconnexion')
