"""Faux portail entièrement intercepté, test du bouton Devis et de la relecture."""
import tempfile
from pathlib import Path
import pilot, draft_fill as df, latest_quote
from playwright.sync_api import sync_playwright
from types import SimpleNamespace
account='Pénélope – Agent IA Homeco'
mock=r"""<!doctype html><meta charset=utf-8><header>Pénélope – Agent IA Homeco</header>
<h1>Martin Luc</h1><p>Tours</p>
<a id=menu_devis class=lien_menu href="#" onclick="event.preventDefault();openDraft()">Devis</a>
<button onclick="window.bad=true">Valider</button><button onclick="window.bad=true">Envoyer</button>
<section></section><ul class=ui-autocomplete></ul>
<script>
let offers={ECS:['Ballon ECS 200 Litres','1056.00'],mo1:["Main d'œuvre technicien qualifié",'144.00']}
function add(){
 const r=document.querySelector('tbody').insertRow();r.className='ligne'
 for(let i=0;i<12;i++)r.insertCell()
 const f=document.createElement('input');f.className='find';r.cells[2].append(f)
 f.oninput=()=>{
  const ul=document.querySelector('ul');ul.replaceChildren()
  if(!offers[f.value])return
  const [label,price]=offers[f.value]
  const li=document.createElement('li')
  li.textContent=label+' ('+f.value+') '+price+' € TTC'
  li.onclick=()=>{
   r.cells[3].textContent=label;r.cells[5].textContent='1.00'
   r.cells[6].innerHTML='<select><option>Uté</option></select>'
   r.cells[8].textContent='0.00';r.cells[11].textContent=price
   f.hidden=true;ul.replaceChildren();add()
  }
  if(f.value=='mo1'){
   const bad=document.createElement('li');bad.textContent='Technicien (Mo1) 0.00 € TTC'
   bad.onclick=()=>window.bad=true;ul.append(bad)
  }
  ul.append(li)
 }
}
function openDraft(){
 window.count=(window.count||0)+1
 document.querySelector('section').innerHTML='<div>Devis -</div><input id=gcn_titre><table id=gcn_lignes><tbody></tbody></table><label>Total HT :</label><b>1000.00</b><label>Total TVA :</label><b>200.00</b><label>Total TTC :</label><b>1200.00</b>'
 add()
}
</script>"""
with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
 b=pw.chromium.launch(channel='msedge',headless=True)
 p=b.new_page()
 p.route('**/*',lambda route:route.fulfill(content_type='text/html',body=mock))
 url='https://www.myextrabat.com/clients/detail/index/12'
 p.goto(url)
 ctx=latest_quote.bind(p,dict(name='Martin Luc',city='Tours'))
 driver=SimpleNamespace(picker=SimpleNamespace(bound=ctx),_portal=lambda:p)
 offers=[dict(ref='ECS',label='Ballon ECS 200 Litres',cents=105600),dict(ref='mo1',label="Main d'œuvre technicien qualifié",cents=14400)]
 df.remember(driver,ctx,offers)
 args=dict(clientContext=ctx[4],offers=[o['offerId'] for o in offers],confirmed=True)
 def run(x):return df.fill(driver,p,x,lambda:pilot.dedicated(p,account),Path(tmp)/'test.sqlite')
 def blocked(x):
  try:run(x)
  except pilot.Stop:return
  raise AssertionError('Refus attendu')
 blocked(dict(args,confirmed=False))
 blocked(dict(args,clientContext='stale'))
 blocked(dict(args,offers=[args['offers'][0]]*2))
 blocked(dict(args,offers=['forged']))
 assert p.evaluate('!window.count')
 result=run(args)
 print(result)
 assert result['filled'] and result['totals']==[100000,20000,120000]
 assert p.evaluate('window.count===1 && !window.bad')
 p.goto(url)
 df.remember(driver,ctx,[{k:v for k,v in o.items() if k!='offerId'} for o in offers])
 blocked(dict(args,offers=list(driver.quote_offers)))
 assert p.evaluate('!window.count')
 b.close()
print('OK deux références, libellé et prix exacts, totaux, refus des doublons et absence de validation')
