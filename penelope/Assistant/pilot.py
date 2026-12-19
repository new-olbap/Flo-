"""Assistant de saisie de devis. Profil Edge temporaire par défaut, profil dédié sur demande."""
import client_picker
import threading,sys,re,hashlib,json,secrets,os,time
from pathlib import Path
from urllib.parse import urlsplit
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0,str(Path(__file__).parent/'edge_lib'))
class Stop(Exception):pass
def channel():
 # Edge d'abord ; s'il n'est pas installé sur ce PC, Chrome fait le même travail.
 for k in ('LOCALAPPDATA','PROGRAMFILES','PROGRAMFILES(X86)'):
  if os.environ.get(k) and (Path(os.environ[k])/'Microsoft'/'Edge'/'Application'/'msedge.exe').is_file():return 'msedge'
 return 'chrome'

def origin(url):
 u=urlsplit(url)
 if u.scheme!='https' or not re.fullmatch(r'(?:[a-z0-9-]+\.)*(?:myextrabat|extrabat)\.com',u.netloc):raise Stop('Hôte HTTPS Extrabat non reconnu.')
 return 'https://'+u.netloc

ATELIER=Path(__file__).with_name('atelier.html').resolve().as_uri()
def verify_page(page,base,account,client,email):
 if base==ATELIER:
  if page.url!=ATELIER:raise Stop('Exercice fermé.')
  return
 if origin(page.url)!=base:raise Stop('Site différent. Action bloquée.')
 text=page.locator('body').inner_text(timeout=3000).casefold()
 for item in (account,client,email):
  if not item.strip() or not re.search(r'(?<![\w@.-])'+re.escape(item.casefold())+r'(?![\w@.-])',text):
   raise Stop('Le compte dédié, la référence client ou l’adresse du mail ne sont pas tous visibles. Vérifiez le dossier.')
 if not re.search(r'\bdevis\b',text) or not re.search(r'brouillon|nouveau devis|création de devis',text):
  raise Stop('Ouvrez un devis de test vierge et non validé.')
 if page.locator('input[type=password]:visible').count():raise Stop('Authentification requise.')

def dedicated(page,account):
 def norm(s):return re.sub(r'\s+',' ',re.sub('[–—−]','-',s)).strip().casefold()
 name=norm(account)
 if not re.search(r'\b(?:pénélope|penelope|agent ia)\b',name):return False
 # Only accept a dedicated identity in the top navigation area.
 return page.evaluate(r"""name => [...document.querySelectorAll('body *')].some(e=>{
  const r=e.getBoundingClientRect()
  if(!r.width||!r.height||r.top<0||r.top>=180||r.height>190||!e.innerText||e.innerText.length>300||getComputedStyle(e).visibility!=='visible')return false
  const label=e.innerText.replace(/[–—−]/g,'-').replace(/\s+/g,' ').toLowerCase().trim()
  return label===name||label===name+' homeco chauffage'
 })""",name)

def lookup_client(page,account,x,picker,check):
 if x.get('confirmed') is not True:raise Stop('Validez la recherche dans Pénélope.')
 term=' '.join(str(x.get('term','')).split())
 mode=x.get('mode','name')
 if mode not in ('address','name','phone'):raise Stop('Filtre client non reconnu.')
 if re.fullmatch(r'(?:\+33|0)[0-9 .-]{9,24}',term):
  from client_read import digits
  term=digits(term)
  mode='phone'
 if mode=='address':term=term.strip(' ,.')
 if mode=='phone' and not re.fullmatch(r'0\d{9}',term):raise Stop('Vérifie les dix chiffres du téléphone.')
 if not re.fullmatch(r"[\wÀ-ÿ][\wÀ-ÿ ,.’'@+\-]{1,78}[\wÀ-ÿ]",term) or not any(c.isalpha() for c in term) and len(re.sub(r'\D','',term))<6:
  raise Stop('Indiquez un nom, une référence ou un téléphone précis (3 à 80 caractères).')
 if origin(page.url)=='https://auth.extrabat.com' or page.locator('input[type=password]:visible').count():
  raise Stop('Connectez-vous dans Edge puis relancez la recherche.')
 if origin(page.url)!='https://www.myextrabat.com' or not dedicated(page,account):
  raise Stop('Compte dédié non vérifié. Affichez l’accueil et vérifiez le nom du profil dans Pilotage.')
 field=page.locator('input[placeholder*="moteur de recherche" i]:visible,input[value="Moteur de recherche" i]:visible,input[aria-label*="moteur de recherche" i]:visible,input[placeholder*="client / tel" i]:visible')
 if field.count()!=1:raise Stop('Moteur de recherche non reconnu. Revenez à l’accueil et utilisez la recherche manuelle si nécessaire.')
 # Leftover text in the portal's own search bar is only a search: it is cleared below.
 if field.get_attribute('id')!='inputFindbar' and field.input_value().strip().casefold() not in ('','moteur de recherche',term.casefold(),str(getattr(page,"_penelope_last_search","")).casefold()):
  raise Stop('Une autre recherche est présente. Videz le champ dans Edge.')
 selected=page.locator('#optionselected:visible')
 wanted=r'^Adresse$' if mode=='address' else r'^Client\s*/\s*Tel'
 if selected.count()==1:
  label=selected.inner_text().strip()
  if not re.match(wanted,label,re.I) and re.match(r'^(Adresse$|Client\s*/\s*Tel)',label,re.I):
   if not check():raise Stop('Compte non confirmé.')
   page.locator('#myselectArrow:visible').click(timeout=2400)
   option=page.locator('#optionlist > div:visible').filter(has_text=re.compile(wanted,re.I))
   if option.count()!=1 or not check():raise Stop('Filtre ambigu dans Edge.')
   option.click(timeout=2400)
 if mode=='address' and (selected.count()!=1 or selected.inner_text().strip()!='Adresse'):raise Stop('Filtre Adresse indisponible.')
 page._penelope_mode=mode
 # Require a nearby visible client filter. Never submit an unrelated form.
 safe=field.evaluate(r"""(e,mode)=>{
  const r=e.getBoundingClientRect(), f=e.form
  if(r.top<0||r.top>320||!['search','text','tel'].includes(e.type)||e.disabled||e.readOnly)return false
  if(f&&(new URL(f.action,location.href).origin!==location.origin||f.querySelector('textarea,input[type=password],input[type=file]')))return false
  if(mode==="address")return e.id==="inputFindbar"&&e.form?.querySelector("#optionselected")?.innerText.trim()==="Adresse"
  if(/client\s*\/\s*t[eé]l/i.test(e.placeholder))return true
  return [...document.querySelectorAll('select,[role=combobox],button,span,div,a,label')].some(s=>{
   const b=s.getBoundingClientRect()
   if(!b.width||!b.height||b.height>85||Math.abs(b.top-r.top)>40||Math.abs(b.left-r.right)>130||getComputedStyle(s).visibility!=='visible')return false
   const label=s.tagName==='SELECT'?s.selectedOptions[0]?.textContent:s.innerText
   return /^clients?(\s*\/\s*t[eé]l[^\n]{0,45})?$/i.test((label||'').trim())
  })
 }""",mode)
 if not safe:raise Stop('Sélectionnez « Client / Tel… » près de la loupe sur l’accueil Extrabat.')
 if field.get_attribute('id')=='inputFindbar':
  try:page.locator('#inputFindbar.ui-autocomplete-input:visible').wait_for(timeout=7500)
  except Exception:raise Stop('La recherche Extrabat est encore en cours de chargement. Clique sur Reprendre.') from None
  # The live widget listens for keyboard events. Enter can select an action.
  field.focus()
  # The portal's jQuery UI puts its remembered term back on every Escape:
  # Escape first, then empty the field, make the widget forget, and verify.
  for attempt in range(3):
   for _ in range(3):
    field.press('Escape')
    field.fill('')
    field.press('Backspace') # a real key press makes the widget forget its old term, after its own delay
    field.evaluate("e=>{const $=window.jQuery;for(const k of ['ui-autocomplete','uiAutocomplete','autocomplete']){const w=$&&$(e).data(k);if(w&&typeof w==='object')w.term=''}}")
    page.wait_for_timeout(1100)
    if field.input_value()=='':break
   else:raise Stop('Le champ de recherche ne se vide pas dans Edge. Recharge la page Extrabat (F5) puis reprends.')
   if not check():raise Stop('Compte ou onglet modifié. Recherche annulée.')
   field.press_sequentially(term,delay=24,timeout=5000)
   if field.input_value()==term:break
  else:raise Stop('Le texte tapé ne correspond pas dans Edge. Recharge la page Extrabat (F5) puis reprends.')
  if not check():raise Stop('Compte modifié. Recherche interrompue.')
  page._penelope_last_search=term
  page.wait_for_timeout(480)
  return picker.after(page,None,term,check,menu=True)
 previous=client_picker.snapshot(page)
 field.fill(term,timeout=2000)
 if field.input_value()!=term or origin(page.url)!='https://www.myextrabat.com':raise Stop('Saisie non confirmée. Vérifiez le champ dans Edge.')
 page._penelope_last_search=term
 field.press('Enter',timeout=4500)
 return picker.after(page,previous,term,check)


def article(page):
 return page.get_by_role('combobox',name=re.compile(r'article|référence|désignation',re.I)).or_(page.get_by_role('textbox',name=re.compile('rechercher un article|référence article',re.I)))
def unique(locator):
 if locator.count()!=1 or not locator.is_visible():raise Stop('Champ absent ou ambigu. Arrêt sans nouvelle tentative.')
 return locator
def line_button(p):
 return p.get_by_role('button',name=re.compile(r'^\+?\s*Ajouter (?:une ligne|un article)$',re.I))
def find(page,q):
 if article(page).count()==0:unique(line_button(page)).click(timeout=3000)
 field=unique(article(page))
 if field.input_value():raise Stop('Champ de recherche déjà rempli. Vérifiez le devis.')
 field.fill(q)
 page.get_by_role('option').first.wait_for(state='visible',timeout=4500)
 field.press('End')
 page.wait_for_timeout(350)
 return [x.strip() for x in page.get_by_role('option').all_inner_texts() if x.strip()][:12]
def choose(page,option,qty,unit,check):
 check()
 opt=unique(page.get_by_role('option',name=option,exact=True))
 if not re.fullmatch(r'[0-9]+(?:[.,][0-9]{1,2})?',qty) or not 0<float(qty.replace(',','.'))<=999:raise Stop('Quantité invalide.')
 if unit not in ['pièce','h','m','L','lot','forfait'] or (unit=='pièce' and not qty.isdigit()):raise Stop('Unité ou quantité à confirmer.')
 if not re.search(r'(?<!\w)'+re.escape(unit)+r's?(?!\w)',option,re.I):raise Stop('Unité absente ou différente sur le résultat du catalogue.')
 code=option.split()[0].strip('[]')
 if not re.fullmatch(r'[a-zA-Z0-9][a-zA-Z0-9._/-]{1,60}',code):raise Stop('Référence exacte non reconnue.')
 def rows():return page.get_by_role('row').filter(has=page.get_by_text(code,exact=True))
 if rows().count():raise Stop('Référence déjà présente. Vérifiez les doublons.')
 opt.click(timeout=3000)
 rows().first.wait_for(state='visible',timeout=3500)
 check()
 row=unique(rows())
 field=unique(row.locator('input').and_(page.get_by_label(re.compile('quantité|qté',re.I))))
 if field.input_value() not in ('','0','1','1.00','1,00'):raise Stop('Quantité préexistante. Vérifiez la ligne.')
 field.fill(qty.replace(',','.'))
 field.blur()
 page.wait_for_timeout(400)
 check()
 if rows().count()!=1 or float(field.input_value().replace(',','.'))!=float(qty.replace(',','.')):raise Stop('Quantité non confirmée.')
 return code

def dedicated_profile():
 # This PC can keep a previously verified observation profile across label changes.
 base=Path(os.environ.get('LOCALAPPDATA',''))
 if not base.is_absolute():return None
 folder=base/'Homeco-Penelope'/'Edge'/'observation'
 try:key=(folder/'penelope-profile.txt').read_text('ascii').strip()
 except (OSError,ValueError):return None
 if not re.fullmatch('[a-f0-9]{24}',key):return None
 profile=folder/key
 if profile.is_dir() and profile.resolve().parent==folder.resolve():return profile
 return None

def profile_dir(account,readonly):
 root=os.getenv('LOCALAPPDATA')
 if not root or not Path(root).is_absolute():raise Stop('Profil Windows indisponible.')
 if readonly and account.strip()=='Pénélope – Agent IA Homeco':
  pinned=dedicated_profile()
  if pinned:return pinned
 name=hashlib.sha256(account.strip().casefold().encode()).hexdigest()[:24]
 return Path(root)/'Homeco-Penelope'/'Edge'/('observation' if readonly else 'recette')/name

class Bridge:
 def __init__(self):
  self.picker=client_picker.Picker()
  self.lock=threading.Lock()
  self.keep=False
  self.pool=ThreadPoolExecutor(max_workers=1)
  self.browser=None
  self.pending=None
  self.play=None
  self.readonly=True
 def warmup(self):
  # Playwright must stay on the same thread. No browser or network here.
  return self.pool.submit(self._ready)
 def _ready(self):
  if not self.play:
   from playwright.sync_api import sync_playwright
   self.play=sync_playwright().start()
 def run(self,x,email,db):
  with self.lock:return self._submit(x,email,db)
 def _submit(self,x,email,db):
  action=x['action']
  if action=='select':
   if not self.pending or self.pending['token']!=x.get('token'):raise Stop('Recherche expirée.')
   key=self.pending['key']
   with db:
    db.execute('create table if not exists pilot_log(id text primary key, at text default current_timestamp, state text)')
    if not db.execute("insert or ignore into pilot_log(id,state) values(?,'à contrôler')",(key,)).rowcount:raise Stop('Tentative déjà enregistrée. Vérifiez le devis.')
  try:r=self.pool.submit(self._run,x,email).result()
  except Stop:raise
  except Exception:
   # Trace de l'écran qui a mis Pénélope en échec, pour la réparer.
   try:self.pool.submit(self._capture).result()
   except Exception:pass
   if action in ('prepareLookup','lookup','chooseClient','lastQuote','contactClient','showClient','clientSAV','followSAV','priceArticle','fillQuote','fillClient','fillNote'):raise Stop('Page Extrabat en cours de changement ou inaccessible. Vérifie Edge puis clique sur Reprendre.') from None
   raise Stop('Interface non reconnue ou délai dépassé. Vérifiez les lignes dans Edge. Aucune répétition automatique.') from None
  if action=='select':
   with db:db.execute("update pilot_log set state='ligne relue' where id=?",(key,))
  return r
 def _capture(self):
  # Copie locale de la page Edge, sans scripts, pour adapter Pénélope aux vrais écrans. Jamais envoyée.
  p=self._portal()
  if not p or p.url=='about:blank':raise Stop('Aucune page Extrabat ouverte dans Edge.')
  folder=Path(__file__).resolve().parent/'Captures'
  folder.mkdir(exist_ok=True)
  for old in sorted(folder.glob('*.html'))[:-19]:
   old.unlink();old.with_suffix('.png').unlink(missing_ok=True)
  path=folder/(time.strftime('%Y%m%d-%H%M%S')+'.html')
  parts=[f'<!-- {f.url} -->\n'+re.sub(r'(?is)<script\b.*?</script>','',f.content()) for f in p.frames if not f.is_detached()]
  path.write_text('\n'.join(parts),encoding='utf8')
  try:p.screenshot(path=str(path.with_suffix('.png')),full_page=True)
  except Exception:pass
  return {'notice':'Page enregistrée','file':str(path)}
 def _close_edge(self):
  if self.browser and self.browser.is_connected():
   if self.keep:self.context.close()
   else:self.browser.close()
  self.browser=None
  self.pending=None
  self.keep=False
 def _portal(self):
  if not self.browser or not self.browser.is_connected():return None
  try:self.context.pages[0].wait_for_timeout(5)
  except Exception:pass
  if not self.browser.is_connected():return None
  protected=getattr(self,'review_tab',None)
  pages=[p for p in self.context.pages if not p.is_closed() and p is not protected]
  if protected and not protected.is_closed() and not pages:raise Stop('Le devis reste ouvert pour relecture. Ouvre l’accueil Extrabat dans un autre onglet dédié.')
  if not pages:return None
  sites=[p for p in pages if p.url.startswith('https://www.myextrabat.com/')]
  auth=[p for p in pages if p.url.startswith('https://auth.extrabat.com/')]
  if len(sites)>1:raise Stop('Plusieurs onglets MyExtrabat sont ouverts. Garde celui du compte Pénélope et ferme les autres onglets MyExtrabat, puis clique sur Reprendre.')
  if len(auth)>1 and not sites:raise Stop('Plusieurs pages de connexion Extrabat sont ouvertes. Garde une seule page de connexion puis reprends la recherche.')
  if not sites and not auth:
   if len(pages)==1 and pages[0].url=='about:blank':return pages[0]
   raise Stop('Aucun onglet Extrabat reconnu dans Edge dédié. Reviens à l’accueil MyExtrabat, puis clique sur Reprendre.')
  return (sites or auth)[0]
 def _prepare_lookup(self,x):
  tab=self._portal()
  if tab is None:
   if x.get('start') is not True:return dict(notice='Edge a été fermé. Clique sur Reprendre pour le rouvrir.')
   self._run(dict(action='start',url='https://www.myextrabat.com',account=x.get('account',''),remember=x.get('remember') is True,approved=False),None)
   tab=self._portal()
  if not tab:return dict(wait=True,notice='Ouverture du portail Extrabat…')
  if tab.url.startswith('https://auth.extrabat.com/') or tab.locator('input[type=password]:visible').count():
   if x.get('start') is True:tab.bring_to_front()
   return dict(wait=True,notice='Connecte-toi dans Edge. La recherche reprendra automatiquement dès que le compte sera reconnu.')
  if tab.url=='about:blank':return dict(wait=True,notice='Chargement du portail…')
  try:
   if dedicated(tab,'Pénélope – Agent IA Homeco') and not dedicated(tab,self.account) and self.readonly:
    self.lookupIdentity='Pénélope – Agent IA Homeco'
   else:self.lookupIdentity=self.account
   if dedicated(tab,self.lookupIdentity) and tab.locator('input[placeholder*="moteur de recherche" i]:visible,#inputFindbar:visible,input[aria-label*="moteur de recherche" i]:visible,input[placeholder*="client / tel" i]:visible,input[value="Moteur de recherche" i]:visible').count()==1:return dict(ready=True)
  except Exception:return dict(wait=True,notice='Chargement de la page Extrabat…')
  return dict(wait=True,unverified=True,notice='Vérification du compte dédié. Affiche l’accueil de Pénélope dans Edge.')
 def _run(self,x,email):
  action=x['action']
  if action=='capture':return self._capture()
  filling=getattr(self,'filling_page',None)
  if filling and not filling.is_closed() and action in ('off','forget','start') and filling.locator('#gcn_lignes:visible').count():raise Stop('Termine la relecture du devis dans Edge avant de fermer la session.')
  protected=getattr(self,'review_tab',None)
  if protected and not protected.is_closed() and action not in ('inspect','prepareLookup','lookup','chooseClient','contactClient','showClient','clientSAV','followSAV','priceArticle','lastQuote'):
   raise Stop('Le devis est ouvert pour relecture. La session dédiée est protégée.')
  if action in ('lookup','prepareLookup','chooseClient','lastQuote','priceArticle','clientSAV','followSAV','fillClient'):
   current=self._portal()
   if current and current.locator('#gcn_lignes:visible').count():raise Stop('Une pièce commerciale est ouverte. Termine sa relecture avant de changer de fiche.')
  if action not in ('chooseClient','inspect'):self.picker.clear()
  if action in ('start','off','forget','lookup','prepareLookup','chooseClient','fillClient'):self.picker.bound=None
  if action=='prepareLookup':return self._prepare_lookup(x)
  if action=='forget':
   if not (self.keep and self.browser and self.browser.is_connected()) or x.get('confirmed') is not True:
    raise Stop('Ouvrez le profil dédié à déconnecter et confirmez.')
   # Clear only the active dedicated profile, without reading any credentials.
   try:
    blank=self.context.new_page()
    for tab in self.context.pages:
     if tab!=blank:tab.close()
    session=self.context.new_cdp_session(blank)
    for site in [self.base,'https://auth.extrabat.com']:
     session.send('Storage.clearDataForOrigin',dict(origin=site,storageTypes='all'))
    self.context.clear_cookies()
    self._close_edge()
   except Exception:raise Stop('Effacement incomplet. Déconnectez-vous dans Extrabat et vérifiez les données du profil Edge.') from None
   return {'notice':'Cookies du profil dédié et données des deux sites effacés. Les mots de passe du gestionnaire Edge restent séparés.','forgotten':True}
  if action=='off':
   kept=self.keep
   self.pending=None
   if getattr(self,'demo',None):self.demo.close();self.demo=None
   self._close_edge()
   if self.play:self.play.stop()
   self.browser=self.play=None
   return {'notice':'Edge fermé. Profil conservé sur ce PC.' if kept else 'Session temporaire fermée.'}
  if action=='demo':
   self._ready()
   if getattr(self,'demo',None) and self.demo.is_connected():self.demo.close()
   self.demo=self.play.chromium.launch(channel=channel(),headless=False,slow_mo=220)
   page=self.demo.new_page()
   page.route('https://**/*',lambda route:route.abort())
   page.route('http://**/*',lambda route:route.abort())
   page.goto(ATELIER)
   check=lambda:verify_page(page,ATELIER,None,None,None)
   for label,qty in [('Robinet thermostatique','2'),('Thermostat d’ambiance','1')]:
    check()
    results=find(page,label)
    if len(results)!=1:raise Stop('Exercice interrompu.')
    choose(page,results[0],qty,'pièce',check)
   return {'notice':'Exercice local terminé. Deux lignes relues dans Edge. Aucun accès à Extrabat.'}
  if action=='start':
   readonly=not (x.get('approved') is True and os.getenv('HOMECO_EXTRABAT_TEST_CLIENT','').strip())
   base=origin(x['url'].strip())
   if base!='https://www.myextrabat.com':raise Stop('Seul le portail MyExtrabat désigné est autorisé.')
   account=x['account'].strip()
   keep=x.get('remember') is True
   if not re.fullmatch(r'[\w .@–—-]{5,90}',account) or 'agent' not in account.lower() and 'pénélope' not in account.lower():raise Stop('Indiquez le nom visible du compte dédié.')
   self._ready()
   if self.browser and self.browser.is_connected():
    # Pump browser events before checking a window the user may have closed.
    try:self.page.wait_for_timeout(1)
    except Exception:pass
    if self.browser.is_connected() and self.context.pages:
     if (self.account,self.base,self.readonly,self.keep)!=(account,base,readonly,keep):raise Stop('Fermez la session dédiée avant de changer de compte ou de mode.')
     if self.readonly:self.page=self._portal() or self.page
     elif self.context.pages!=[self.page]:raise Stop('Gardez uniquement l’onglet Extrabat d’origine.')
     if origin(self.page.url) not in (base,'https://auth.extrabat.com'):raise Stop('Page hors du portail attendu. Fermez la session dédiée.')
     self.page.bring_to_front()
     return {'notice':'Fenêtre existante réaffichée. Utilisez Vérifier la page pour contrôler la connexion.'}
    if self.browser.is_connected():self._close_edge()
   self.lookupIdentity=account
   self.account,self.base,self.readonly=account,base,readonly
   self.pending=None
   self.keep=keep
   self.browser=self.context=None
   try:
    if keep:
     self.context=self.play.chromium.launch_persistent_context(str(profile_dir(account,readonly)),channel=channel(),headless=False,accept_downloads=False)
     self.browser=self.context.browser
     self.page=self.context.pages[0] if self.context.pages else self.context.new_page()
     if len(self.context.pages)!=1:
      if not readonly:raise Stop('Plusieurs onglets de profil.')
      existing=self._portal()
      if existing and existing.url!='about:blank':
       self.page=existing
       existing.bring_to_front()
       return dict(notice='Profil dédié retrouvé.')
    else:
     self.browser=self.play.chromium.launch(channel=channel(),headless=False)
     self.context=self.browser.new_context(accept_downloads=False)
     self.page=self.context.new_page()
    self.page.set_default_timeout(4000)
    self.page.goto(base,wait_until='commit',timeout=20000)
   except Exception as e:
    # La cause technique est gardée : sans elle, une panne d'Edge ressemble à une panne de réseau.
    cause=' Détail technique : '+type(e).__name__+' · '+(str(e).strip().splitlines() or [''])[0][:160]
    launched=self.context is not None
    self._close_edge()
    if not launched:raise Stop('Ni Edge ni Chrome n’a pu s’ouvrir sur ce PC. Installe Microsoft Edge puis relance Pénélope.'+cause)
    if keep:raise Stop("Impossible d’ouvrir le profil dédié ou le portail. Vérifiez que le profil n’est pas déjà ouvert."+cause)
    raise Stop('Le portail Extrabat ne répond pas. Vérifiez le réseau puis réessayez.'+cause)
   if keep:return {'notice':('Observation uniquement. ' if readonly else 'Recette. ')+'Profil dédié ouvert. Si Extrabat le demande, connectez-vous dans Edge, puis cliquez sur Vérifier la page.'}
   if self.readonly:return {'notice':'Observation uniquement. Connectez-vous dans Edge puis utilisez Vérifier la page. Aucune saisie automatisée.'}
   return {'notice':'Connectez-vous directement dans Edge avec le compte dédié puis ouvrez le devis de test.'}
  if action in ('lookup','chooseClient','inspect','lastQuote','contactClient','showClient','clientSAV','followSAV','priceArticle','fillQuote','fillClient','fillNote'):
   p=self._portal()
   if not p:raise Stop('Edge dédié est fermé. Ouvre-le dans Pilotage puis reprends la recherche.')
  else:
   if not self.browser or not self.browser.is_connected() or self.context.pages!=[self.page]:raise Stop('Garde une seule fenêtre de test dédiée.')
   p=self.page
  if action in ('lookup','chooseClient','lastQuote','contactClient','showClient','clientSAV','followSAV','priceArticle','fillQuote','fillClient','fillNote'):
   self.pending=None
   lookup_account=getattr(self,'lookupIdentity',self.account) if self.readonly else self.account
   def check():
    return self._portal() is p and origin(p.url)==self.base and not p.locator('input[type=password]:visible').count() and dedicated(p,lookup_account)
   if action=='fillClient':
    import client_new
    if lookup_account!='Pénélope – Agent IA Homeco' or self.base!=client_picker.BASE or x.get('confirmed') is not True:raise Stop('Compte dédié Pénélope et confirmation obligatoires.')
    return client_new.fill(p,x.get('client'),check)
   if action=='fillNote':
    import client_note
    if lookup_account!='Pénélope – Agent IA Homeco' or self.base!=client_picker.BASE:raise Stop('Compte dédié Pénélope obligatoire.')
    if p.locator('#gcn_lignes:visible').count():raise Stop('Une pièce commerciale est ouverte. Termine sa relecture avant d’écrire une note.')
    return client_note.fill(self,p,x,check)
   if action=='fillQuote':
    from draft_fill import fill
    if lookup_account!='Pénélope – Agent IA Homeco' or self.base!=client_picker.BASE:raise Stop('Compte dédié Pénélope obligatoire.')
    return fill(self,p,x,check)
   if action=='priceArticle':
    import client_read,draft_fill
    result=client_read.price_article(p,self.picker.bound,x.get('clientContext'),check,x.get('term',''))
    draft_fill.remember(self,self.picker.bound,result.get('articles',[]))
    return result
   if action in ('contactClient','showClient','clientSAV','followSAV'):
    import client_read
    return client_read.run(p,self.picker.bound,x.get('clientContext'),check,action,lookup_account)
   if action=='lastQuote':
    import latest_quote
    return latest_quote.run(p,self.picker.bound,x.get('clientContext'),check)
   if action=='chooseClient':return self.picker.choose(p,x.get('token'),check)
   return lookup_client(p,lookup_account,x,self.picker,check)
  if action=='inspect':
   if origin(p.url)=='https://auth.extrabat.com':return {'notice':'Connexion Extrabat requise dans Edge.'}
   if origin(p.url)!=self.base:raise Stop('Page hors du portail attendu. Aucun contrôle.')
   if p.locator('input[type=password]:visible').count():raise Stop('Authentification requise.')
   account=dedicated(p,self.account)
   return {'notice':('Observation. ' if self.readonly else 'Session de test. ')+('Compte dédié visible. ' if account else 'Compte dédié non vérifié. ')+str(line_button(p).count())+' commande(s) d’ajout de ligne et '+str(article(p).count())+' champ(s) article reconnus. Aucune modification.'}
  if self.readonly:raise Stop('Observation uniquement. Aucun dossier de test configuré.')
  if not email:raise Stop('Sélectionnez un mail Outlook autorisé et analysé.')
  client=x['client'].strip()
  if not re.fullmatch('[A-Za-z0-9_-]{3,48}',client):raise Stop('Référence client nécessaire.')
  if client!=os.getenv('HOMECO_EXTRABAT_TEST_CLIENT','').strip():raise Stop('Ce dossier n’est pas celui autorisé pour les essais.')
  check=lambda:verify_page(p,self.base,self.account,client,email)
  check()
  if action=='search':
   self.pending=None
   term=x['term'].strip()
   if not re.fullmatch(r"[\w ’'./-]{2,70}",term):raise Stop('Saisir une désignation courte ou une référence.')
   options=find(p,term)
   check()
   if not options:raise Stop('Aucun article lisible.')
   key=hashlib.sha256(json.dumps([p.url,client,email,term,x['unit'],x['qty']],ensure_ascii=False).encode()).hexdigest()
   self.pending=dict(url=p.url,client=client,email=email,qty=x['qty'],unit=x['unit'],options=options,key=key,token=secrets.token_urlsafe(),expires=time.monotonic()+180)
   return {'options':options,'token':self.pending['token']}
  if action=='select':
   v=self.pending;self.pending=None
   if not v or v['expires']<time.monotonic() or (p.url,client,email)!=(v['url'],v['client'],v['email']) or x['option'] not in v['options']:raise Stop('Sélection obsolète.')
   code=choose(p,x['option'],v['qty'],v['unit'],check)
   return {'notice':'Ligne relue à l’écran · '+code+' · '+v['qty']+' '+v['unit']+'. Vérifier le brouillon. Enregistrement non confirmé.'}
  raise Stop('Action inconnue.')
