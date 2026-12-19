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
 p.route('**/*',lambda route:route.fulfill(content_type='text/html',body="""<meta charset=utf-8><header>Pénélope - Agent IA<br>Homeco<br>HOMECO CHAUFFAGE</header>
 <form onsubmit="event.preventDefault();document.querySelector('output').textContent='Deux résultats';"><input placeholder="Moteur de recherche"><select><option>Client / Tel...</option><option>Articles</option></select></form><output></output>"""))
 return p
with sync_playwright() as pw:
 b=pw.chromium.launch(channel='msedge',headless=True)
 p=b.new_page()
 p.set_default_timeout(9000)
 with patch.object(BrowserType,'launch',headless),patch.object(BrowserContext,'new_page',local):
  try:
   a.driver.run(payload,None,None)
   p.goto('http://'+a.host)
   p.click('#skip')
   for command,term in [('Pénélope, retrouve la fiche de Monsieur Dupont.','Dupont'),('Cherche le client Martin dans Extrabat','Martin'),('Ouvre la fiche client Durand','Durand'),('Affiche le dossier de Mme Bernard','Bernard')]:
    p.fill('#q',command)
    p.evaluate("canPick=false")
    p.click('#go')
    assert p.input_value('#lookupTerm')==term,p.input_value('#lookupTerm')
    if term!='Bernard':p.click('#lookup [data-close]')
   p.click('#changeQuery')
   p.fill('#lookupTerm','Dupont')
   p.click('#lookupGo')
   p.get_by_text("Recherche lancée dans Edge",exact=False).wait_for()
   def browser(fn):return a.driver.pool.submit(fn).result()
   page=a.driver.page
   assert browser(lambda:page.locator('output').inner_text())=='Deux résultats'
   assert not p.evaluate("JSON.stringify(localStorage).includes('Dupont')")
   def refuse():
    try:a.driver.run(dict(action='lookup',term='Dupont',confirmed=True),None,None)
    except a.pilot.Stop:return
    raise AssertionError('Refus attendu')
   browser(lambda:page.select_option('select',index=1))
   refuse()
   browser(lambda:page.select_option('select',index=0))
   browser(lambda:page.locator('header').evaluate("e=>e.innerText='Autre utilisateur'"))
   refuse()
   print('OK recherche, homonymes laissés au bureau, filtre, identité, historique')
  finally:
   print(p.inner_text('#lookupNote'))
   a.driver.run(dict(action='off'),None,None)
   b.close()
server.shutdown()
