"""Préparation de devis par les commandes visibles du compte dédié, sans validation."""
import hashlib,json,re,secrets,sqlite3,time
from decimal import Decimal
from contextlib import closing
from pathlib import Path
from client_picker import norm
from client_read import article_prices
from latest_quote import same
from pilot import Stop

def require(test,reason):
 if not test:raise Stop(reason)

def cents(s):
 value=Decimal(re.sub(r'[\s€]','',s).replace(',','.'))
 require(value.is_finite() and value==value.quantize(Decimal('.01')),'Montant non vérifiable.')
 return int(value*100)

def remember(driver,ctx,offers):
 if not ctx:return
 now=time.monotonic()
 cache={k:v for k,v in getattr(driver,'quote_offers',{}).items() if v[0]>now and v[1]==ctx[4]}
 for product in offers:
  token=secrets.token_urlsafe(24)
  cache[token]=(now+600,ctx[4],dict(product))
  product['offerId']=token
 driver.quote_offers=cache

def resolve(driver,ctx,x):
 require(ctx and ctx[4]==x.get('clientContext') and x.get('confirmed') is True,'Fiche ou demande de saisie non confirmée.')
 tokens=x.get('offers')
 require(isinstance(tokens,list) and 1<=len(tokens)<=10,'Choisis de une à dix lignes du catalogue.')
 selected=[]
 for token in tokens:
  cached=getattr(driver,'quote_offers',{}).get(token) if isinstance(token,str) else None
  require(cached and cached[0]>time.monotonic() and cached[1]==ctx[4],'Tarif expiré ou client différent. Vérifie à nouveau les articles.')
  product=cached[2]
  require(re.fullmatch(r'[\w./+-]{2,45}',product['ref']) and product['cents']>0,'Code article ou prix non vérifiable.')
  selected.append(product)
 require(len({p['ref'].casefold() for p in selected})==len(selected),'Une référence apparaît deux fois.')
 return selected

def reserve(key,dbfile):
 with closing(sqlite3.connect(dbfile,timeout=3)) as db,db:
  db.execute('create table if not exists attempts (id text primary key, at integer, status text)')
  db.execute('begin immediate')
  last=db.execute('select at,status from attempts where id=?',(key,)).fetchone()
  # Rien n'est jamais validé par Pénélope et chaque saisie exige un clic : on évite seulement le double-clic et la répétition immédiate.
  require(not last or time.time()-last[0]>600,'Ce devis vient d’être tenté il y a moins de 10 minutes. Vérifie le brouillon dans Edge, puis réessaie plus tard.')
  db.execute('insert or replace into attempts values(?,?,?)',(key,int(time.time()),'à vérifier'))

def inspect_rows(page):
 return page.locator('#gcn_lignes tr.ligne:visible').evaluate_all(r"""rows=>rows.map(r=>{
 const c=r.cells, f=r.querySelector('input.find')
 if(!f||c.length!==12)return null
 const v=i=>c[i].innerText.trim().split('\n')[0]
 return {ref:f.value.trim()||v(2),label:v(3),qty:v(5),unit:c[6].querySelector('select')?.selectedOptions[0]?.innerText.trim(),ht:v(7),discount:v(8),total:v(11)}
})""")

def slack(q):return 0 if q==100 else -(-q//100) # Extrabat arrondit sur le HT : un centime d'écart admis par unité

def verify_rows(rows,products,qtys=None):
 # qtys : quantités attendues en centièmes, 100 (une unité) par défaut.
 if len(rows) not in (len(products),len(products)+1) or not all(rows):return False
 if len(rows)>len(products) and any(rows[-1].get(k) for k in ('ref','label','qty','total')):return False
 for i,(line,product) in enumerate(zip(rows,products)):
  q=qtys[i] if qtys and i<len(qtys) else 100
  if line['ref']!=product['ref'] or norm(line['label'])!=norm(product['label']):return False
  if line.get('unit') not in ('Uté','U','Unité','Pièce') or cents(line['qty'])!=q or cents(line['discount'])!=0 or abs(cents(line['total'])-product['cents']*q//100)>slack(q):return False
 return True

def wait(page,condition,reason):
 for _ in range(32):
  page.wait_for_timeout(225)
  if condition():return
 raise Stop(reason)

def fill(driver,page,x,check,dbfile=None):
 ctx=driver.picker.bound
 products=resolve(driver,ctx,x)
 qtys=x.get('quantities') or [100]*len(products)
 require(isinstance(qtys,list) and len(qtys)==len(products) and all(type(q) is int and 1<=q<=99900 for q in qtys),'Quantités à vérifier.')
 dbfile=dbfile or Path(__file__).with_name('quote_attempts.sqlite')
 def identity():
  page.mouse.wheel(0,-8000)
  page.wait_for_timeout(350)
  require(same(page,ctx,check),'Compte ou dossier différent. Saisie interrompue.')
 def active():
  return (page.url==ctx[1] and driver._portal() is page and page.locator('#gcn_lignes:visible').count()==1
    and page.get_by_text('Devis -',exact=True).and_(page.locator(':visible')).count()==1
    and not page.locator('input[type=password]:visible').count())
 identity()
 require(not page.locator('#gcn_lignes:visible').count(),'Une pièce est déjà ouverte. Vérifie-la dans Edge.')
 link=page.locator('a#menu_devis.lien_menu:visible')
 require(link.count()==1 and link.inner_text().strip()=='Devis' and link.get_attribute('href')=='#','Bouton Devis non reconnu.')
 key=hashlib.sha256(json.dumps([ctx[1],sorted(p['ref'].casefold() for p in products)]).encode()).hexdigest()
 page.bring_to_front()
 reserve(key,dbfile)
 driver.quote_offers={}
 driver.filling_page=page
 try:
  link.click(timeout=4000)
  wait(page,active,'Formulaire non confirmé.')
  identity()
  title=page.locator('#gcn_titre:visible')
  require(title.count()==1 and not title.input_value().strip(),'Le devis porte déjà un titre.')
  for i,product in enumerate(products):
   identity()
   rows=inspect_rows(page)
   require(active() and len(rows)==i+1 and verify_rows(rows,products[:i],qtys),'Le formulaire n’est pas vierge ou les lignes ont changé.')
   field=page.locator('#gcn_lignes tr.ligne:visible input.find').nth(i)
   require(field.input_value()=='' and not page.locator('ul.ui-autocomplete:visible').count(),'Champ article occupé.')
   field.click(timeout=3000)
   field.press_sequentially(product['ref'],delay=55,timeout=4000)
   options=page.locator('ul.ui-autocomplete:visible li:visible')
   def matches():
    return [idx for idx,line in enumerate(options.all_inner_texts()) if article_prices([line],product['ref'])==[product]]
   wait(page,lambda:bool(matches()),'Aucun résultat identique en code, libellé et prix.')
   page.wait_for_timeout(400)
   indexes=matches()
   require(len(indexes)==1 and active() and check() and field.input_value()==product['ref'],'Article ambigu ou page modifiée.')
   opt=options.nth(indexes[0])
   require(article_prices([opt.inner_text()],product['ref'])==[product],'Suggestion modifiée.')
   opt.click(timeout=3000)
   one=qtys[:i]+[100]
   wait(page,lambda:active() and verify_rows(inspect_rows(page),products[:i+1],one),'Vérifie la quantité, le prix ou l’unité de la ligne.')
   if qtys[i]!=100:
    cell=page.locator('#gcn_lignes tr.ligne:visible').nth(i).locator('td[name=qte][contenteditable=true]')
    require(cell.count()==1 and check(),'Case Quantité non reconnue : la ligne est restée à 1, corrige-la dans Edge.')
    cell.click(timeout=3000)
    cell.evaluate("e=>{const r=document.createRange();r.selectNodeContents(e);const s=getSelection();s.removeAllRanges();s.addRange(r)}")
    page.keyboard.type(f'{qtys[i]/100:.2f}',delay=40)
    page.keyboard.press('Tab')
    wait(page,lambda:active() and verify_rows(inspect_rows(page),products[:i+1],qtys),'La quantité saisie ou le total de la ligne ne correspond pas. Vérifie la ligne dans Edge.')
  identity()
  require(active() and verify_rows(inspect_rows(page),products,qtys),'Les lignes ont changé.')
  totals=[]
  for keylabel in ('Total HT :','Total TVA :','Total TTC :'):
   el=page.get_by_text(keylabel,exact=True).and_(page.locator('label:visible'))
   require(el.count()==1,'Total non identifiable.')
   totals.append(cents(el.evaluate('e=>e.nextElementSibling.innerText')))
  require(sum(totals[:2])==totals[2] and abs(totals[2]-sum(p['cents']*q//100 for p,q in zip(products,qtys)))<=sum(slack(q) for q in qtys),'Totaux différents des prix proposés.')
  with closing(sqlite3.connect(dbfile)) as db,db:db.execute("update attempts set status='relu' where id=?",(key,))
  page.bring_to_front()
  return dict(filled=True,totals=totals,notice='Devis rempli et relu dans Edge. Vérifie le site, les unités et la TVA. Aucun clic sur Valider, Enregistrer ou Envoyer.')
 except Exception as exc:
  detail=str(exc) if isinstance(exc,Stop) else 'Vérification incomplète.'
  # Trace de l'écran au moment de l'échec, pour adapter Pénélope.
  try:driver._capture()
  except Exception:pass
  return dict(partial=True,notice=detail+' Contrôle le formulaire dans Edge. Ne relance pas la saisie. Extrabat peut avoir conservé un brouillon.')
