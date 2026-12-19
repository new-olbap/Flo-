"""Read-only navigation from the exact client previously opened by the picker."""
import re,time,secrets
from datetime import datetime
from client_picker import BASE,norm,detail

MISSING='Fiche client vérifiée. Aucune rubrique Devis ou Gestion commerciale visible pour ce compte. Je ne peux pas confirmer si un devis existe.'
UNCLEAR='Impossible de vérifier la liste complète des devis et leurs dates. Aucun devis ouvert.'
CHANGED='La fiche du client a changé ou la sélection a expiré. Rouvre le client dans Pénélope.'
def result(text):
 status={MISSING:'missingMenu',UNCLEAR:'unverifiedList',CHANGED:'changedClient'}.get(text,'unconfirmed')
 return dict(notice=text,quoteStatus=status)
def bind(page,row):
 if not (detail(page.url) or re.fullmatch(re.escape(BASE)+r'/clients/detail/index/\d+/?',page.url)):return None
 return (page,page.url,row['name'],row.get('city',''),secrets.token_urlsafe(24),time.monotonic()+1800)

def same(page,ctx,check):
 if not ctx or ctx[0] is not page or page.url!=ctx[1] or time.monotonic()>ctx[5] or not check():return False
 visible=norm(page.locator('body').inner_text(timeout=2200))
 return all(not v or ' '+norm(v)+' ' in ' '+visible+' ' for v in ctx[2:4])

def parse_date(s):
 for fmt in ('%d/%m/%Y','%d-%m-%Y','%Y-%m-%d'):
  try:return datetime.strptime(s.strip(),fmt).date()
  except ValueError:pass
 return None

def latest(rows,total):
 if not rows or len(rows)!=total:return None
 dates=[parse_date(r['date']) for r in rows]
 if None in dates:return None
 newest=max(dates)
 if dates.count(newest)>1:return 'tie'
 return rows[dates.index(newest)]

def tables(page):
 return page.evaluate(r"""()=>{
 const visible=e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden'
 const txt=e=>e.innerText.trim().replace(/\s+/g,' ')
 const all=(e,s)=>[...e.querySelectorAll(s)].filter(visible)
 if(all(document,'[aria-busy=true],a[rel=next],.pagination .next:not(.disabled)').length)return []
 return all(document,'table').map(t=>{
 const labels=[t.getAttribute('aria-label')||'',...all(t,'caption').map(txt)]
 const prev=t.previousElementSibling
 if(prev&&prev.matches('h1,h2,h3,h4')&&visible(prev))labels.push(txt(prev))
 if(!labels.some(x=>/^(?:liste des )?devis\b/i.test(x)))return null
 const total=labels.join(' ').match(/\bdevis\s*(?:\(|:)\s*(\d+)/i)
 const cols=all(t,'thead th').map(txt)
 const date=cols.findIndex(c=>/^date(?: du devis| de création| d['’]émission)?$/i.test(c))
 if(!total||date<0)return null
 const rows=all(t,'tbody tr').map(row=>{
 const cells=all(row,'td'),links=all(row,'a[href]').filter(l=>!l.download&&!l.hasAttribute('onclick')&&/^(?:voir|consulter|afficher|ouvrir)(?: le devis)?$/i.test(txt(l)||l.title))
 if(!cells[date]||links.length!==1)return null
 const num=cols.findIndex(c=>/^(?:réf\.?|référence|numéro|n°)(?: devis)?$/i.test(c))
 if(num<0||!cells[num])return null
 return {date:txt(cells[date]),ref:txt(cells[num]),url:links[0].href}
 })
 return {rows,total:Number(total[1])}
 }).filter(Boolean)
}""")

def service_error(response):
 # Keep only fixed diagnostic fields. Never expose the response body or customer URL.
 from email.utils import parsedate_to_datetime
 from datetime import timezone
 stamp=datetime.now(timezone.utc)
 try:
  sent=parsedate_to_datetime(response.headers.get('date',''))
  if sent.tzinfo:stamp=sent.astimezone(timezone.utc)
 except (TypeError,ValueError,OverflowError):pass
 banner=False
 if response.status==500 and 'text/html' in response.headers.get('content-type',''):
  try:banner=bool(re.search(r'\berreur\s+400\b',response.text(),re.I))
  except Exception:pass
 code=response.status
 msg=f'Fiche vérifiée. La liste des pièces a échoué (HTTP {code}).'
 if banner:msg+=' Le texte « Erreur 400 » vient de cette même réponse.'
 msg+=' Impossible de vérifier le dernier devis. Si le chargement reste bloqué, actualise la fiche dans Edge avant de réessayer.'
 return dict(quoteStatus='serviceError',httpCode=code,errorBanner400=banner,
             failedAt=stamp.strftime('%Y-%m-%d %H:%M:%S UTC'),notice=msg)

def client_documents(page,ctx,check,link):
 # Use only the client's own visible list. Global commercial data is not scoped.
 if not same(page,ctx,check) or not link.evaluate("e=>!e.closest('form')&&e.getAttribute('href')==='#'"):return result(CHANGED)
 if link.evaluate("e=>e.classList.contains('actif')"):
  return dict(quoteStatus='unverifiedList',notice='Liste des pièces déjà sélectionnée. Je ne peux pas confirmer les dates des devis. Aucun document ouvert.')
 errors=[]
 def observe(response):
  if response.request.resource_type in ('xhr','fetch') and response.request.method=='GET' and response.url.startswith(BASE+'/') and response.status>=400:
   errors.append(response)
 page.on('response',observe)
 try:
  link.click(timeout=3500)
  for _ in range(40):
   page.wait_for_timeout(250)
   if page.url!=ctx[1] or not check():return result(CHANGED)
   busy=page.locator('#extrabat_loader:visible').count()
   if errors and busy:return service_error(errors[0])
   if not busy and tables(page):return None
  if errors:return service_error(errors[0])
  if page.locator('#extrabat_loader:visible').count():
   return dict(quoteStatus='serviceError',notice='Module € visible. Le chargement de la liste des pièces ne se termine pas. Aucun devis ouvert.')
  return dict(quoteStatus='unverifiedList',notice='Liste des pièces sélectionnée. Les dates des devis ne sont pas vérifiables. Aucun document ouvert.')
 finally:
  page.remove_listener('response',observe)

def run(page,ctx,token,check):
 if not ctx or token!=ctx[4] or not same(page,ctx,check):return result(CHANGED)
 data=tables(page)
 if not data:
  # Only an explicitly labelled consultation tab in the current client view.
  tabs=page.locator('[role=tab]:visible').filter(has_text=re.compile(r'^\s*(?:Devis|Liste des devis)\s*$',re.I))
  if page.locator('a.lien_menu:visible').filter(has_text=re.compile(r'^\s*Liste des pièces\s*$',re.I)).count()==0 and tabs.count()==1 and tabs.get_attribute('href') in (None,'#','#devis') and tabs.evaluate("e=>!e.closest('form')"):
   tabs.click(timeout=3000)
   for _ in range(12):
    page.wait_for_timeout(200)
    if not same(page,ctx,check):return result(CHANGED)
    data=tables(page)
    if data:break
  elif page.locator('a#bulle_gest_com:visible').count()==1:
   link=page.locator('a.lien_menu:visible').filter(has_text=re.compile(r'^\s*Liste des pièces\s*$',re.I))
   if link.count()!=1:return dict(quoteStatus='unverifiedList',notice='Module € visible, mais la liste propre à ce client est introuvable. Aucun devis ouvert.')
   issue=client_documents(page,ctx,check,link)
   if issue:return issue
   if not same(page,ctx,check):return result(CHANGED)
   data=tables(page)
  else:
   labels=page.locator('a:visible,button:visible,img[title]:visible,[role=tab]:visible,h2:visible,th:visible').evaluate_all("""els=>els.map(e=>[e.innerText,e.title,e.getAttribute('aria-label'),e.getAttribute('alt')].join(' ')).join(' ')""")
   if not re.search(r'\b(devis|gestion commerciale|pieces commerciales|gestion co|chiffrage)\b',norm(labels)):return result(MISSING)
   return dict(quoteStatus='unverifiedList',notice='Accès commercial repéré. La liste des devis de ce client reste à vérifier. Aucun document ouvert.')
 if len(data)!=1:return result(UNCLEAR)
 table=data[0]
 if not table['rows'] and table['total']==0:return dict(quoteStatus='empty',notice='La liste de ce client indique zéro devis.')
 if not all(table['rows']):return result(UNCLEAR)
 row=latest(**table)
 if row=='tie':return result('Plusieurs devis portent la date la plus récente. Choisis le document dans Extrabat.')
 if not row or not re.fullmatch(r'[\w./-]{2,45}',row['ref']):return result(UNCLEAR)
 url=row['url']
 if not re.fullmatch(re.escape(BASE)+r'/(?:clients/\d+/)?devis/(?:voir|detail|consultation|afficher)/\d+/?',url):return result('Aucun lien de consultation sûr reconnu pour le dernier devis. Ouvre-le manuellement dans Extrabat.')
 if not same(page,ctx,check) or tables(page)!=data:return result(CHANGED)
 page.bring_to_front()
 page.goto(url,wait_until='domcontentloaded',timeout=12000)
 if page.url==url and check():
  body=' '+norm(page.locator('body').inner_text())+' '
  if all(' '+norm(v)+' ' in body for v in ('devis',row['ref'],row['date'],*ctx[2:4]) if v):
   return dict(quoteOpened=True,notice='Dernier devis ouvert et vérifié dans Edge · '+row['ref']+' · '+row['date'])
 return result('Ouverture non confirmée. Vérifie la référence et le client dans Edge.')
