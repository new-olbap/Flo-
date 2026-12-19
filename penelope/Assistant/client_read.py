"""Consultation locale de la fiche sélectionnée et de la liste SAV visible."""
import re
from datetime import date
from client_picker import BASE,norm
from latest_quote import same,parse_date,CHANGED

def contact(p):
 root=p.locator('.blocAccClient:visible')
 if root.count()!=1:return {}
 return root.evaluate(r"""root=>{
 const texts=s=>[...new Set([...root.querySelectorAll(s)].filter(e=>e.getClientRects().length&&getComputedStyle(e).visibility==='visible').map(e=>e.innerText.trim().replace(/\s+/g,' ')).filter(v=>v&&v.length<=220))]
 return {phone:texts('.coordonnees-content a[href^="tel:"]'),mail:texts('.coordonnees-content a[href^="mailto:"]'),street:texts('.visuClientLigneAdr > div:first-of-type')}
 }""")

def digits(text):
 s=re.sub(r'\D','',text)
 return '0'+s[-9:] if len(s)==11 and s.startswith('33') else s

def matches(p,mode,query):
 data=contact(p)
 if mode=='phone':return any(digits(v)==digits(query) for v in data.get('phone',[]))
 if mode=='address':return any(' '+norm(query)+' ' in ' '+norm(v)+' ' for v in data.get('street',[]))
 return True

def read_rows(p):
 return p.evaluate(r"""()=>{
 const visible=e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden'
 const txt=e=>e.innerText.trim()
 const tables=[...document.querySelectorAll('table')].filter(visible).filter(t=>t.rows[0]&&/^date d['’]appel$/i.test(txt(t.rows[0].cells[0]))&&/^date inter 1$/i.test(txt(t.rows[0].cells[1]))&&/^client \(adresse du chantier\)/i.test(txt(t.rows[0].cells[2])))
 if(tables.length!==1)return null
 const t=tables[0],cols=[...t.rows[0].cells].map(txt)
 const state=cols.findIndex(c=>/^(état|etat|statut)$/i.test(c)),due=cols.findIndex(c=>/^date de relance$/i.test(c))
 return [...t.rows].slice(1).filter(visible).map(r=>{
  if(r.cells.length!==cols.length)return null
  const cells=[...r.cells].map(txt)
  return [cells[0],cells[1],cells[2],cells[state]||'',cells[due]||'']
 })
}""")

def report(rows,ctx,addresses,follow,today):
 items=[]
 if not rows:return 'Aucune ligne SAV vérifiable dans la vue actuelle. Vérifie les filtres dans Extrabat.'
 for row in rows:
  if not row:continue
  call,first,client,state,due=row
  parts=client.splitlines()
  if not parts or not parse_date(call):continue
  label=parts[0].strip()[:75]
  if not follow:
   name=re.sub(r'^(?:m et mme|m|mr|madame|monsieur|mme|mlle) ','',norm(label))
   site=norm(' '.join(parts[1:]))
   if name!=norm(ctx[2]) or not site or not any(norm(a)==site for a in addresses):continue
  seen=parse_date(first.split()[0]) if first else None
  if first and not seen and first not in ('-','—'):continue
  status=norm(state)
  if follow:
   if parse_date(call)>today:continue
   if re.search(r'\b(archivee?|annulee?|terminee?|cloturee?|facture[er]?|resolue?|planifiee?)\b',status):continue
   if due and (not parse_date(due) or parse_date(due)>today):continue
   if due or status in ('a relancer','relance a faire'):reason='Relance indiquée'+(' le '+due if due else '')
   elif not seen and (today-parse_date(call)).days>=7:reason='À vérifier · appel depuis au moins 7 jours sans date de première intervention visible'
   else:continue
   items.append((parse_date(call),f'{label} · appel du {call} · {reason}'))
  else:
   items.append((seen or parse_date(call),f'Appel du {call} · '+('Intervention 1 le '+first if seen else 'Date d’intervention non renseignée')+(' · '+state[:60] if state else '')))
 if not items:return ('Aucune relance repérée sur cette page.' if follow else 'Aucune correspondance certaine par nom et adresse sur cette page.')+' Les autres pages et filtres restent à vérifier.'
 items.sort(key=lambda i:i[0],reverse=not follow)
 return ('Relances et dossiers à vérifier · aucun message envoyé' if follow else 'SAV par date · une date ne confirme pas une intervention réalisée')+f'\nPage visible uniquement · {min(10,len(items))} sur {len(items)} résultats\n'+'\n'.join(v for _,v in items[:10])

def run(p,ctx,token,check,action,account):
 from pilot import dedicated
 follow=action=='followSAV'
 def ok():return check() if follow else ctx and token==ctx[4] and same(p,ctx,check)
 if not ok():return dict(notice=CHANGED,expired=True)
 if action=='showClient':
  p.bring_to_front()
  return dict(notice='Fiche vérifiée et affichée dans Edge.')
 data={} if follow else contact(p)
 if action=='contactClient':
  lines=[label+' · '+v for key,label in [('phone','Téléphone'),('mail','Courriel'),('street','Adresse')] for v in data.get(key,[])]
  if not ok():return dict(notice=CHANGED,expired=True)
  return dict(notice=ctx[2]+'\n'+('\n'.join(lines) or 'Coordonnées non reconnues sur la fiche.'))
 if not follow and not data.get('street'):return dict(notice='Adresse non vérifiée. Consulte les SAV dans Edge.')
 link=p.locator('a[title="SAV" i]:visible')
 if link.count()!=1:return dict(notice='Menu SAV non disponible. Vérifie le droit de consultation.')
 url=link.evaluate('a=>a.href')
 if url not in (BASE+'/sav',BASE+'/sav/') or not ok():return dict(notice='Lien de consultation SAV non reconnu.')
 # A temporary tab preserves the original client and any unsaved inputs.
 tab=p.context.new_page()
 try:
  r=tab.goto(url,wait_until='domcontentloaded',timeout=15000)
  if not r or not r.ok or tab.url!=url:return dict(notice='Liste SAV inaccessible. Vérifie la session et les droits de lecture.')
  tab.wait_for_timeout(900)
  if not dedicated(tab,account):return dict(notice='Compte SAV non vérifié.')
  rows=read_rows(tab)
  tab.wait_for_timeout(350)
  if tab.url!=url or not dedicated(tab,account) or rows!=read_rows(tab):return dict(notice='La liste SAV a changé. Réessaie.')
 finally:
  tab.close()
 if not ok():return dict(notice=CHANGED,expired=True)
 return dict(notice=report(rows,ctx,data.get('street',[]),follow,date.today()))


def article_prices(lines,term):
 found=[]
 for line in lines:
  m=re.fullmatch(r'(.{2,210}?)\s+\(([^()\n]{1,70})\)\s+([\d \u00a0\u202f]+[.,]\d\d)\s*€\s*TTC',line.strip(),re.I)
  if not m or not set(norm(term).split()).issubset(set(norm(m[1]+' '+m[2]).split())):continue
  cents=int(re.sub(r'\D','',m[3]))
  if not 0<cents<100000000:continue
  found.append(dict(label=m[1].strip(),ref=m[2].strip(),cents=cents))
 return found

def price_article(p,ctx,token,check,term):
 # Visible article suggestions only. Never select the result or submit the search.
 def ok():return ctx and token==ctx[4] and same(p,ctx,check)
 if not ok():return dict(notice=CHANGED)
 if not isinstance(term,str) or not re.fullmatch(r"[\wÀ-ÿ ’'-]{3,55}",term) or not norm(term):return dict(notice='Précise le nom de l’article.')
 field=p.locator('#inputFindbar.ui-autocomplete-input:visible')
 selected=p.locator('#optionselected:visible')
 if field.count()!=1 or selected.count()!=1 or field.input_value() not in ('','Moteur de recherche'):return dict(notice='Libère la barre de recherche Extrabat puis réessaie.')
 initial=selected.inner_text().strip()
 if not re.match(r'^Client\s*/\s*Tel',initial,re.I):return dict(notice='Remets le filtre Client / Tel dans Edge.')
 def choose(label):
  p.locator('#myselectArrow:visible').click(timeout=2500)
  option=p.locator('#optionlist > div:visible').filter(has_text=label)
  if option.count()!=1 or not ok():raise ValueError()
  option.click(timeout=2500)
 try:
  choose(re.compile(r'^Articles$'))
  if selected.inner_text().strip()!='Articles' or not ok():return dict(notice=CHANGED)
  field.fill('')
  field.press_sequentially(term.lower(),delay=40)
  items=p.locator('ul.ui-autocomplete:visible li.ui-menu-item:visible')
  prev=None
  for _ in range(22):
   p.wait_for_timeout(300)
   if field.input_value()!=term.lower() or selected.inner_text().strip()!='Articles':return dict(notice=CHANGED)
   lines=items.all_inner_texts()
   prices=article_prices(lines,term)
   if prices and lines==prev and ok():return dict(articles=prices)
   prev=lines
  return dict(notice='Aucun tarif TTC vérifiable dans les suggestions.')
 finally:
  if ok() and selected.inner_text().strip()=='Articles' and field.input_value() in ('',term.lower()):
   field.press('Escape')
   field.fill('')
   choose(re.compile(r'^Client\s*/\s*Tel',re.I))
