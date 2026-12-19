import agent as a,threading,os
from playwright.sync_api import sync_playwright,BrowserType,BrowserContext
from unittest.mock import patch
a.init(':memory:')
server=a.ThreadingHTTPServer(('127.0.0.1',0),a.Handler)
a.host='127.0.0.1:'+str(server.server_port)
threading.Thread(target=server.serve_forever,daemon=True).start()
original=BrowserType.launch
new=BrowserContext.new_page
payload=dict(action='start',url='https://www.myextrabat.com/',account='Pénélope – Agent IA Homeco',approved=False)
def headless(self,**kwargs):
 kwargs['headless']=True
 return original(self,**kwargs)
def local(self):
 p=new(self)
 def respond(route):
  url=route.request.url
  head='<meta charset=utf-8><header>Pénélope - Agent IA Homeco</header>'
  if '/client/' in url:
   name={'1':'Jean Dupont','2':'Luc Martin','3':'Lucie Martin'}[url.split('/')[-1]]
   html=f'<h1>Fiche client {name}</h1>'
  else:
   html="""<form action="/recherche"><input name="nom" placeholder="Moteur de recherche"><select><option>Client / Tel...</option></select></form>"""
   if '?' in url:
    term=url.split('=')[-1]
    matches={'Dupont':[(1,'Jean Dupont','Tours')],'Martin':[(2,'Luc Martin','Lyon'),(3,'Lucie Martin','Paris')],'Approx':[(1,'Jean Dupont','Tours')],'Incomplet':[(1,'Jean Dupont','Tours')],'Doute':[(1,'Jean Doute','Tours')]}.get(term,[])
    n=2 if term=='Incomplet' else len(matches)
    html+=f'<h2>{n} clients</h2><table><thead><tr><th>Client</th><th>Ville</th></tr></thead><tbody>'
    for ref,nom,ville in matches:
     html+=f'<tr><td><a href="/client/{ref}">{nom}</a></td><td class="ville">{ville}</td></tr>'
    html+='</tbody></table>'
  route.fulfill(content_type='text/html',body=head+html)
 p.route('**/*',respond)
 return p
with sync_playwright() as pw:
 b=pw.chromium.launch(channel='msedge',headless=True)
 p=b.new_page()
 p.set_default_timeout(9000)
 with patch.object(BrowserType,'launch',headless),patch.object(BrowserContext,'new_page',local):
  try:
   assert not a.driver.browser
   p.goto('http://'+a.host)
   p.click('#skip')
   p.set_default_timeout(10000)
   p.get_by_text('Modèle local sans clé.',exact=True).wait_for(state='attached')
   def do(fn):return a.driver.pool.submit(fn).result()
   def search(name):
    p.fill('#q','Pénélope, retrouve la fiche de Monsieur '+name+'.')
    p.click('#go')
   def close():p.click('#lookup [data-close]')
   first="Pénélope, tu peux me retrouver la fiche de M. Du Pond"
   again="Oui, non mais ce que je te demande, c'est de me montrer la fiche, me la donner sur Extrabat."
   def say(s):
    p.fill('#q',s)
    p.click('#go')
   requests=[]
   p.on('request',lambda r:requests.append(r.url))
   say(first)
   assert p.input_value('#lookupTerm')=='Du Pond'
   assert p.locator('#clientChoices button').count()==2
   close()
   say(again)
   assert p.input_value('#lookupTerm')=='Du Pond'
   assert not any(url.endswith('/ask') for url in requests)
   assert not p.evaluate("JSON.stringify(localStorage).includes('Du Pond')")
   p.get_by_text('Rechercher « Dupont »',exact=True).click()
   p.get_by_text('Fiche ouverte et vérifiée',exact=False).wait_for()
   edge=a.driver.page
   assert do(lambda:edge.url).endswith('/client/1')
   close()
   do(lambda:edge.goto(payload['url']))
   other=do(lambda:a.driver.context.new_page())
   do(lambda:other.goto(payload['url']))
   search('Martin')
   p.get_by_text('Plusieurs onglets MyExtrabat',exact=False).wait_for()
   assert p.input_value('#lookupTerm')=='Martin'
   do(lambda:other.goto('https://auth.extrabat.com/login'))
   do(edge.close)
   p.click('#lookupGo')
   p.get_by_text('Connecte-toi dans Edge.',exact=False).wait_for()
   assert p.input_value('#lookupTerm')=='Martin'
   edge=other
   do(lambda:edge.goto(payload['url']))
   extra=do(lambda:a.driver.context.new_page())
   p.get_by_text('J’ai trouvé 2 fiches',exact=False).wait_for()
   assert p.locator('#clientChoices button').count()==2
   assert not p.evaluate("JSON.stringify(localStorage).includes('Martin')")
   p.get_by_text('Lucie Martin · Paris',exact=False).click()
   p.get_by_text('Fiche ouverte et vérifiée',exact=False).wait_for()
   assert do(lambda:edge.url).endswith('/client/3')
   close()
   do(lambda:edge.goto(payload['url']))
   search('Approx')
   p.locator('#clientChoices button').wait_for()
   do(lambda:edge.locator('td a').evaluate("a=>a.href='/client/2'"))
   p.locator('#clientChoices button').click()
   p.get_by_text('Résultats ou compte modifiés',exact=False).wait_for()
   close()
   search('Incomplet')
   p.get_by_text('Liste complète non vérifiée',exact=False).wait_for()
   assert p.input_value('#lookupTerm')=='Incomplet'
   close()
   search('Introuvable')
   p.get_by_text('Aucun client trouvé',exact=False).wait_for()
   close()
   search('Doute')
   p.get_by_text('Ouverture non confirmée',exact=False).wait_for()
   close()
   p.click('#new')
   say(again)
   assert p.input_value('#lookupTerm')==''
   close()
   assert not any(url.endswith('/ask') for url in requests)
   print('OK phrases dictées, correction, reprise, effacement, unique, homonymes, liste modifiée, incomplète, vide, vérification après ouverture')
  finally:
   print(p.inner_text('#lookupNote'))
   a.driver.run(dict(action='off'),None,None)
   b.close()
server.shutdown()
