import pilot,latest_quote as quotes
from playwright.sync_api import sync_playwright
base=quotes.BASE
head='<meta charset=utf-8><header>Pénélope – Agent IA Homeco</header><h1>Dupont</h1><p>Tours</p>'
client=base+'/clients/detail/index/12'
doc=base+'/devis/voir/17'
row={'name':'Dupont','city':'Tours'}
requests=[]
with sync_playwright() as pw:
 b=pw.chromium.launch(channel='msedge',headless=True)
 p=b.new_page()
 def respond(route):
  url=route.request.url
  requests.append((url,route.request.method))
  if url==base+'/example-list':
   route.fulfill(status=500,content_type='text/html',headers={'Date':'Fri, 18 Dec 2026 23:52:18 GMT'},body='<h1>ERREUR 400 - REQUÊTE INCORRECTE</h1>private-test')
   return
  assert url in (client,doc)
  route.fulfill(content_type='text/html',body=head+('<h2>Devis DV17 du 08/12/2026</h2>' if url==doc else ''))
 p.route('**/*',respond)
 p.goto(client)
 check=lambda:pilot.dedicated(p,'Pénélope – Agent IA Homeco')
 ctx=quotes.bind(p,row)
 def run():return quotes.run(p,ctx,ctx[4],check)
 assert run()['notice']==quotes.MISSING and run()['quoteStatus']=='missingMenu'
 p.set_content(head+'<a title="Gestion commerciale">€</a>')
 assert run()['quoteStatus']=='unverifiedList'
 p.set_content(head+'<table><caption>Devis (0)</caption><thead><tr><th>Date</th></tr></thead></table>')
 assert run()['quoteStatus']=='empty'
 p.set_content(head+'''<a href="/gest_com" id="bulle_gest_com" title="Gest. Com.">€</a>
 <a href="#" class="lien_menu" onclick="window.creation=true">Devis</a>
 <a href="#" class="lien_menu" onclick="event.preventDefault();document.querySelector('#extrabat_loader').hidden=false;const x=new XMLHttpRequest();x.open('GET','/example-list');x.send()">Liste des pièces</a><div hidden id="extrabat_loader">Chargement</div>''')
 err=run()
 assert not p.evaluate("!!window.creation")
 assert err['httpCode']==500 and err['errorBanner400'] and err['failedAt']=='2026-12-18 23:52:18 UTC'
 assert 'private-test' not in str(err) and 'example-list' not in str(err) and not err.get('quoteOpened')
 assert requests.pop()==(base+'/example-list','GET')
 table="""<table><caption>Devis (2)</caption><thead><tr><th>Référence</th><th>Date</th><th>Action</th></tr></thead><tbody>
 <tr><td>DV19</td><td>10/11/2026</td><td><a href="/devis/voir/19">Voir</a></td></tr>
 <tr><td>DV17</td><td>08/12/2026</td><td><a href="/devis/voir/17">Voir</a></td></tr>
 </tbody></table>"""
 for bad in [table.replace('(2)','(4)'),table.replace('10/11/2026','08/12/2026'),table.replace('10/11/2026','?'),table.replace('voir/17','modifier/17')]:
  p.set_content(head+bad)
  assert not run().get('quoteOpened')
 p.set_content(head.replace('Tours','Paris')+table)
 assert run()['notice']==quotes.CHANGED
 p.set_content(head+table)
 assert quotes.run(p,ctx,'stale',check)['notice']==quotes.CHANGED
 assert run()['quoteOpened']
 assert requests==[(client,'GET'),(doc,'GET')]
 print('OK dernier devis par date, égalité, document incomplet, lien modification, changement de client, lecture seule')
 b.close()
