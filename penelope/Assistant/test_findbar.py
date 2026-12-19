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
   html="""<form onsubmit="window.danger=true;return false"><input name="findbar" id="inputFindbar" class="search ui-autocomplete-input" placeholder="Moteur de recherche"><div style="display:inline" id="optionselected">Client / Tel...</div></form>
   <ul class="ui-autocomplete" hidden></ul>
   <script>
   const f=document.querySelector('input'),menu=document.querySelector('ul')
   // Like the portal's old jQuery UI: Escape always puts the remembered term back,
   // and the term only follows the field 600 ms after a key press.
   let term='Ancien' // a term left by an earlier search
   f.onkeydown=e=>{
    if(e.key==='Escape'){f.value=term;menu.hidden=true;return}
    setTimeout(()=>{
     if(term===f.value)return
     term=f.value
     if(!term){menu.hidden=true;return}
     menu.innerHTML=(term==='Martin'?'<li class="ui-menu-item"><a href="/client/2">Luc Martin</a></li><li class="ui-menu-item"><a href="/client/3">Lucie Martin</a></li>':'')+'<li class="ui-menu-item" onclick="window.danger=true"><a>Ajouter un contact</a></li>'
     menu.hidden=false
    },600)
   }
   </script>"""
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
   search('Introuvable')
   p.get_by_text('Aucun client trouvé',exact=False).wait_for()
   edge=a.driver.page
   assert not do(lambda:edge.evaluate('!!window.danger'))
   assert not p.is_visible('#lookupTerm')
   assert not p.evaluate("document.getElementById('lookup').matches(':modal')")
   close()
   search('Martin')
   p.get_by_text('J’ai trouvé 2 fiches',exact=False).wait_for()
   assert p.locator('#clientChoices button').count()==2
   p.locator('#clientChoices button').last.click()
   p.get_by_text('Fiche ouverte et vérifiée',exact=False).wait_for()
   assert do(lambda:edge.url).endswith('/client/3')
   print('OK menu, clavier, aucun ajout, homonymes, panneau intégré, fiche')
  finally:
   print(p.inner_text('#lookupNote'))
   a.driver.run(dict(action='off'),None,None)
   b.close()
server.shutdown()
