import cloud,json,secrets
from unittest.mock import patch
with patch('cloud.http.client.HTTPSConnection') as conn:
 r=conn.return_value.getresponse.return_value
 r.status=200
 r.read.return_value=json.dumps({'choices':[{'message':{'content':json.dumps({'intent':'relance_sav'})}}]})
 key='sk-'+secrets.token_hex(24)
 assert cloud.configure(key,'deepseek')['provider']=='deepseek'
 assert conn.call_args.args[0]=='api.deepseek.com'
 args=conn.return_value.request.call_args.args
 assert args[1]=='/chat/completions' and json.loads(args[2])['model']=='deepseek-flash'
 assert key not in args[2] and key not in str(cloud.state())
 assert cloud.matches({'remote':True,'provider':'deepseek'}) and not cloud.matches({'remote':True,'provider':'openai'})
 assert cloud.classify(key,'Qui relancer ?', ['relance_sav'])=='relance_sav'
 for status in (401,402,429):
  r.status=status
  try:cloud.configure(key,'deepseek')
  except cloud.CloudError:pass
  else:raise AssertionError()
  assert not cloud.key
 assert not cloud.configure('')['active']
 print('OK DeepSeek simulé, fournisseur, réponses, refus, déconnexion')
