import agent as a,threading,urllib.request,json,cloud,secrets
from unittest.mock import patch,MagicMock
a.init(':memory:')
server=a.ThreadingHTTPServer(('127.0.0.1',0),a.Handler)
a.host='127.0.0.1:'+str(server.server_port)
url='http://'+a.host
threading.Thread(target=server.serve_forever,daemon=True).start()
def post(path,data):
 req=urllib.request.Request(url+'/'+path,json.dumps(data).encode(),{'Origin':url,'X-Local':'1'})
 return json.load(urllib.request.urlopen(req,timeout=100))
assert 'Connexion IA' in urllib.request.urlopen(url).read().decode()
assert 'SIMULATION' in urllib.request.urlopen(url+'/mail').read().decode()
assert not post('state',{})['active']
assert 'OpenAI' in post('config',{'key':'mauvais'})['text']
with patch('cloud.http.client.HTTPSConnection') as conn:
 r=conn.return_value.getresponse.return_value;r.status=200
 r.read.return_value=json.dumps({'output':[{'content':[{'type':'output_text','text':'{"intent":"relance_sav"}'}]}]})
 assert post('config',{'key':'sk-'+secrets.token_hex(24)})['active']
 assert 'SAV-040' in post('ask',{'q':'Quels SAV relancer ?', 'remote':True})['text']
 assert 'changé' in post('ask',{'q':'SAV'})['text']
 assert not post('config',{'key':''})['active']
assert 'SAV-040' in post('ask',{'q':'Quels SAV relancer ?'})['text']
assert post('analyse',{'content':'Ma pompe à chaleur ne chauffe plus, je suis dispo jeudi.'})['intent'] in ('disponibilite','accuse','precision')
server.shutdown()
print('OK HTTP, OpenAI simulé, modèle local et mail')
