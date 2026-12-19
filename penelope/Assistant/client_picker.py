"""Read-only selection from an explicitly counted client result list."""
import re,secrets,time,unicodedata
from urllib.parse import urlsplit

BASE='https://www.myextrabat.com'
def norm(s):
 return ' '.join(re.findall(r'[a-z0-9]+',unicodedata.normalize('NFKD',s.casefold()).encode('ascii','ignore').decode()))

def detail(url):
 if not url.startswith(BASE+'/') or '#' in url:return False
 u=urlsplit(url)
 if u.query:
  return bool(re.fullmatch(r'/(?:fiche[_-]?client|client|clients|client/fiche)(?:\.php)?/?',u.path,re.I) and re.fullmatch(r'(?:id|idclient|id_client|client_id)=\d{1,15}',u.query,re.I))
 return bool(re.fullmatch(r'/(?:clients?|fiche[-_]?client)/(?:fiche/|voir/|show/|detail/)?\d{1,15}(?:/(?:fiche|show|voir|detail))?/?',u.path,re.I))

SCAN=r"""()=>{
 const visible=e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden'
 const txt=e=>e.innerText.trim().replace(/\s+/g,' ')
 const all=(e,s)=>[...e.querySelectorAll(s)].filter(visible)
 if(all(document,'[aria-busy=true],.loading,.pagination [rel=next],a[rel=next]').length)return null
 const roots=all(document,'[data-client-results],#resultats-clients,.resultats-clients,table,[role=listbox]').filter(e=>{
  if(e.matches('table,[role=listbox]')&&e.closest('[data-client-results],#resultats-clients,.resultats-clients'))return false
  return e.matches('[data-client-results],#resultats-clients,.resultats-clients')||/client|raison sociale|nom\b/i.test((e.getAttribute('aria-label')||'')+' '+all(e,'th,caption').map(txt).join(' '))
 })
 if(roots.length!==1)return null
 const root=roots[0]
 const labels=[root.getAttribute('aria-label')||'',...all(document,'h1,h2,h3,caption,[role=status],.dataTables_info,.result-count').map(txt)]
 const totals=labels.flatMap(t=>{
  const m=t.match(/(?:^|\s)(\d+)\s+(?:clients?|résultats?)\b/i)||t.match(/(?:clients?|résultats?)\s*[:(]\s*(\d+)/i)||t.match(/\bsur\s+(\d+)\s+(?:entrées|éléments)/i)
  return m?[+m[1]]:[]
 })
 if(root.hasAttribute('data-total')&&/^\d+$/.test(root.dataset.total))totals.push(+root.dataset.total)
 if(!totals.length||!totals.every(t=>t===totals[0])||totals[0]>25)return null
 const rows=all(root,'tbody tr,[role=option],.client-result,li').filter(r=>!r.querySelector('th'))
 if(rows.length!==totals[0])return null
 const items=rows.map(r=>{
  const links=all(r,'a[href]').filter(a=>txt(a)&&!a.hasAttribute('download')&&a.href.startsWith(location.origin+'/'))
  if(links.length!==1)return null
  const city=all(r,'[data-city],.ville,.city,[data-label="Ville" i]')[0]
  return {url:links[0].href,name:txt(links[0]),city:city?txt(city):''}
 })
 if(items.some(x=>!x))return null
 return {items}
}"""

def widget_rows(page,menu):
 # The live keyboard menu uses a highlighted name and a separate category icon.
 items=menu.evaluate(r"""m=>Array.from(m.querySelectorAll('li.ui-menu-item')).map((e,index)=>{
  if(!e.getClientRects().length)return null
  const label=e.querySelector('span:not(.ac_picto):not(.center)')
  return {index,text:e.innerText.trim(),title:label?.innerText.trim()||'',
   category:e.querySelector('span.ac_picto')?.innerText.trim()||'',
   marked:!!label?.querySelector('strong'),link:!!e.querySelector('a[href],button,input')}
 }).filter(Boolean)""")
 if not any(item['category'] and item['title'] for item in items):return None
 query=page.locator('#inputFindbar').input_value().strip()
 mode=getattr(page,'_penelope_mode','name')
 if mode in ('address','phone'):
  selected=page.locator('#optionselected:visible')
  if selected.count()!=1 or (norm(selected.inner_text())=='adresse')!=(mode=='address'):return None
 needle=norm(query)
 rows=[]
 if not needle or len(items)>50:return None
 for item in items:
  if norm(item['text'])=='ajouter un contact':continue
  if (mode=='name' and not item['marked']) or not item['category'] or item['link']:continue
  # Vrai site : la ville peut manquer (« Test Franck () », « test ») et le nom peut contenir des parenthèses.
  match=re.fullmatch(r'([^\n]{2,100}?)(?:\s*\(([^()\n]{0,70})\))?',item['title'])
  if not match or re.search(r'\b(ajouter|creer|modifier|supprimer|exporter|envoyer|afficher|nouveau)\b',norm(item['title'])):continue
  name,city=[(s or '').strip() for s in match.groups()]
  if mode=='name' and not all(word in norm(name).split() for word in needle.split()):continue
  rows.append(dict(name=name,city=city,widget=True,mode=mode,index=item['index'],label=item['title'],category=item['category'],query=query))
 if not rows:return None
 return page.url,rows

def open_widget(page,current,row,check):
 # Re-read the visible list after focus changes. No supplied selector or URL is used.
 page.bring_to_front()
 if not check() or snapshot(page)!=current:return False
 options=page.locator('ul.ui-autocomplete:visible li.ui-menu-item')
 li=options.nth(row['index'])
 # Extrabat inserts two spaces before the city when the first name is empty.
 # Match the same visible label, tolerating only whitespace differences.
 exact=re.compile(r'^\s*'+r'\s+'.join(map(re.escape,row['label'].split()))+r'\s*$')
 title=li.locator('span:not(.ac_picto):not(.center)').filter(has_text=exact)
 if title.count()!=1 or not title.is_visible() or li.locator('a[href],button,input').count():return False
 if li.locator('span.ac_picto').inner_text().strip()!=row['category']:return False
 if not check() or snapshot(page)!=current:return False
 previous_document=page.evaluate('performance.timeOrigin')
 title.click(timeout=3500)
 deadline=time.monotonic()+7
 while time.monotonic()<deadline:
  page.wait_for_timeout(225)
  try:
   if not page.url.startswith(BASE+'/') or (page.url==current[0] and page.evaluate('performance.timeOrigin')==previous_document) or not check():continue
   text=norm(page.locator('body').inner_text(timeout=1200))
   name=norm(row['name'])
   if (' '+name+' ') in (' '+text+' ') and (not row['city'] or (' '+norm(row['city'])+' ') in (' '+text+' ')) and not page.locator('ul.ui-autocomplete:visible').count():
    if row.get('mode') in ('phone','address'):
     from client_read import matches
     return matches(page,row['mode'],row['query'])
    return True
  except Exception:continue
 return False

def suggestions(page):
 # MyExtrabat's findbar has an action at the bottom, even for zero matches.
 menus=page.locator('ul.ui-autocomplete:visible')
 if menus.count()!=1:return None
 native=widget_rows(page,menus)
 if native is not None:return native
 raw=menus.evaluate("""m=>Array.from(m.querySelectorAll('li.ui-menu-item')).filter(e=>e.getClientRects().length).map(e=>{
 const links=[...e.querySelectorAll('a[href]')].filter(a=>!a.download&&a.href.startsWith(location.origin+'/'))
 return {text:e.innerText.trim(),links:links.map(a=>a.href),city:e.querySelector('[data-city],.ville,.city')?.innerText.trim()||''}
 })""")
 if not raw:return None
 rows=[]
 footer=False
 for item in raw:
  label=norm(item['text'])
  if label=='ajouter un contact':
   footer=True
   continue
  if len(item['links'])!=1 or not detail(item['links'][0]) or not label or re.search(r'\b(ajouter|creer|modifier|supprimer|plus|tous|suivant|voir tout|afficher|nouveau)\b',label):return None
  name=item['text'].splitlines()[0].strip()
  if not 2<=len(name)<=100 or len(item['city'])>65:return None
  rows.append(dict(name=name,url=item['links'][0],city=item['city']))
 if not footer or len(rows)>20 or len({r['url'] for r in rows})!=len(rows):return None
 return page.url,rows

def snapshot(page):
 if not page.url.startswith(BASE+'/'):return None
 if page.locator('#inputFindbar.ui-autocomplete-input:visible').count():return suggestions(page)
 data=page.evaluate(SCAN)
 if data is None:return None
 rows=data['items']
 if len(set(r['url'] for r in rows))!=len(rows):return None
 if any(not detail(r['url']) or not 1<len(r['name'])<=100 or not norm(r['name']) or len(r['city'])>65 for r in rows):return None
 return page.url,rows

def verified(page,row,check):
 if page.url!=row['url'] or not check():return False
 headings=page.locator('h1:visible,h2:visible,[data-client-name]:visible,.nom-client:visible').all_inner_texts()
 return any(norm(h) in (norm(row['name']),'fiche client '+norm(row['name'])) for h in headings)

class Picker:
 def __init__(self):
  self.clear()
  self.bound=None
 def opened(self,page,row):
  import latest_quote
  self.bound=latest_quote.bind(page,row)
  return dict(searched=True,opened=True,clientLabel=' · '.join(v for v in (row['name'],row.get('city')) if v),clientContext=self.bound[4] if self.bound else None,notice='Fiche ouverte et vérifiée dans Edge. Vérifie le site d’intervention.')
 def clear(self):self.pending=None
 def after(self,page,previous,term,check,menu=False):
  self.bound=None
  self.clear()
  fallback={'searched':True,'notice':'Recherche lancée dans Edge. Liste complète non vérifiée. Choisis la fiche directement dans Extrabat.'}
  if menu:
   fallback=dict(searched=True,notice='Vérifie les suggestions dans Edge. Pénélope ne peut pas confirmer les fiches proposées.')
  deadline=time.monotonic()+(5 if menu else 3.5)
  last=None
  while time.monotonic()<deadline:
   page.wait_for_timeout(175)
   if not page.url.startswith(BASE+'/'):return fallback
   try:current=snapshot(page)
   except Exception:continue
   if menu and page.locator('#inputFindbar').input_value()!=term:return fallback
   if current is not None and current!=previous and current==last:break
   last=current
  else:
   if menu:page.bring_to_front()
   return fallback
  if not check():return fallback
  rows=current[1]
  if not rows:return dict(searched=True,notice='Aucun client trouvé. Vérifie le nom dicté ou utilise une référence.')
  query=norm(term)
  if len(rows)==1 and not rows[0].get('widget') and (not menu or page.locator('ul.ui-autocomplete:visible[data-total="1"]').count()==1) and query and (' '+query+' ') in (' '+norm(rows[0]['name'])+' '):
   return self.open(page,current,rows[0],check)
  tokens={secrets.token_urlsafe(20):r for r in rows}
  self.pending=(page,current,tokens,time.monotonic()+300)
  choices=[dict(token=t,name=r['name'],city=r['city'],ref=None if r.get('widget') else re.findall(r'\d+',r['url'])[-1]) for t,r in tokens.items()]
  return dict(searched=True,choices=choices,notice='Quel client veux-tu ouvrir ?' if len(rows)>1 else 'Une fiche est proposée. Est-ce la bonne personne ?')
 def choose(self,page,token,check):
  pending=self.pending
  self.clear()
  if not pending or page is not pending[0] or time.monotonic()>pending[3] or not isinstance(token,str) or token not in pending[2]:
   return dict(notice='Choix expiré. Relance la recherche.')
  return self.open(page,pending[1],pending[2][token],check)
 def open(self,page,current,row,check):
  if not check() or snapshot(page)!=current:return dict(notice='Résultats ou compte modifiés. Relance la recherche.')
  try:
   if row.get('widget'):
    if open_widget(page,current,row,check):return self.opened(page,row)
    return dict(searched=True,notice='Ouverture non confirmée. Vérifie la fiche dans Edge.')
   page.bring_to_front()
   page.goto(row['url'],wait_until='domcontentloaded',timeout=8000)
   if verified(page,row,check):return self.opened(page,row)
  except Exception:pass
  return dict(searched=True,notice='Ouverture non confirmée. Vérifie la fiche dans Edge.')
