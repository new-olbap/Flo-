"""Simulation complète v11 : vraie page Pénélope, vrai serveur, vrai pilote Edge, faux portail MyExtrabat intercepté.
Le modèle IA est scripté : on vérifie la chaîne Pénélope -> Edge, pas le jugement de l'IA. Aucun accès réseau.
Windows : Edge. Ailleurs : Chromium (moteur d'Edge)."""
import json,os,re,tempfile,threading,functools
from unittest.mock import patch
from playwright.sync_api import sync_playwright,BrowserType,BrowserContext
import agent as a,cloud,draft_fill,edge_agent,pilot

HEAD='<meta charset=utf-8><header style="height:40px">Pénélope – Agent IA Homeco</header>'
FINDBAR=r"""<form onsubmit="return false"><input id="inputFindbar" class="search ui-autocomplete-input" placeholder="Moteur de recherche"><div style="display:inline" id="optionselected">Client / Tel...</div><span id="myselectArrow">▼</span>
<div id="optionlist" hidden><div>Client / Tel...</div><div>Adresse</div><div>Articles</div></div></form>
<ul class="ui-autocomplete" id="findmenu" hidden></ul>
<script>
const CLIENTS=[[42,'Luc','Martin','Amboise'],[43,'Alice','Martin','Tours']]
const ARTS=[['Ballon ECS 200 Litres','ECS','1 056,00'],['Main d’œuvre technicien qualifié','MO1','60,00'],['Radiateur acier 1000 W','RAD1000','289,00']]
const f=document.getElementById('inputFindbar'),menu=document.getElementById('findmenu'),sel=document.getElementById('optionselected'),list=document.getElementById('optionlist')
document.getElementById('myselectArrow').onclick=()=>list.hidden=!list.hidden
list.querySelectorAll('div').forEach(d=>d.onclick=()=>{sel.textContent=d.textContent;list.hidden=true})
f.onkeydown=e=>{if(e.key==='Escape')menu.hidden=true}
f.oninput=()=>{
 const v=f.value.trim().toLowerCase();let html=''
 if(!v){menu.hidden=true;return}
 if(sel.textContent==='Articles')html=ARTS.filter(x=>v.split(/\s+/).every(w=>x[0].toLowerCase().includes(w)||x[1].toLowerCase()===w)).map(x=>`<li class="ui-menu-item">${x[0]} (${x[1]}) ${x[2]} € TTC</li>`).join('')
 else html=CLIENTS.filter(c=>(c[1]+' '+c[2]).toLowerCase().includes(v)||c[2].toLowerCase().includes(v)).map(c=>`<li class="ui-menu-item"><a class="ui-corner-all"><span onclick="location.href='/clients/detail/index/${c[0]}'">${c[1]} <strong>${c[2]}</strong>  (${c[3]})</span><span class="ac_picto">(Client)</span></a></li>`).join('')+'<li class="ui-menu-item" onclick="window.bad=true"><a>Ajouter un contact</a></li>'
 menu.innerHTML=html;menu.hidden=!html
}
</script>"""
DRAFT=r"""<a id="menu_devis" class="lien_menu" href="#" onclick="event.preventDefault();openDraft()">Devis</a>
<button onclick="window.bad=true">Valider</button><button onclick="window.bad=true">Envoyer</button>
<section id="draft"></section><ul class="ui-autocomplete" id="linemenu" hidden></ul>
<script>
const OFFERS={ECS:['Ballon ECS 200 Litres',105600],MO1:['Main d’œuvre technicien qualifié',6000],RAD1000:['Radiateur acier 1000 W',28900]}
let ttc=0
function sum(){ttc=[...document.querySelectorAll('#gcn_lignes tr.ligne')].reduce((t,r)=>t+Math.round(parseFloat(r.cells[11].textContent||0)*100),0);totals()}
const money=c=>(c/100).toFixed(2)
function totals(){const ht=Math.round(ttc/1.2);for(const [id,v] of [['ht',ht],['tva',ttc-ht],['ttc',ttc]])document.getElementById(id).textContent=money(v)}
function add(){
 const r=document.querySelector('#gcn_lignes tbody').insertRow();r.className='ligne'
 for(let i=0;i<12;i++)r.insertCell()
 const f=document.createElement('input');f.className='find';r.cells[2].append(f)
 f.oninput=()=>{
  const ul=document.getElementById('linemenu');ul.replaceChildren();ul.hidden=true
  const o=OFFERS[f.value];if(!o)return
  const li=document.createElement('li');li.textContent=o[0]+' ('+f.value+') '+money(o[1])+' € TTC'
  li.onclick=()=>{r.cells[3].textContent=o[0];r.cells[5].textContent='1.00';r.cells[5].setAttribute('name','qte');r.cells[5].contentEditable='true';r.cells[5].onblur=()=>{const q=parseFloat(r.cells[5].textContent)||0;r.cells[5].textContent=q.toFixed(2);r.cells[11].textContent=money(Math.round(o[1]*q));sum()};r.cells[6].innerHTML='<select><option>Uté</option></select>';r.cells[8].textContent='0.00';r.cells[11].textContent=money(o[1]);f.hidden=true;ul.hidden=true;ttc+=o[1];totals();add()}
  ul.append(li);ul.hidden=false
 }
}
function openDraft(){document.getElementById('draft').innerHTML='<div>Devis -</div><input id=gcn_titre><table id=gcn_lignes><tbody></tbody></table><label>Total HT :</label><b id=ht>0.00</b><label>Total TVA :</label><b id=tva>0.00</b><label>Total TTC :</label><b id=ttc>0.00</b>';add()}
</script>"""
FICHES={'42':('Luc','Martin','Amboise','06 12 34 56 78','12 rue Nationale','7','02/12/2026','DE-0412'),
        '43':('Alice','Martin','Tours','02 47 00 00 00','8 rue des Tilleuls','8','15/11/2026','DE-0388')}
def portal(url):
 m=re.search(r'/clients/detail/index/(\d+)$',url)
 if m and m[1] in FICHES:
  first,last,city,tel,street,qid,date,ref=FICHES[m[1]]
  return f"""<h1>{first} {last}</h1><p>{city}</p>{FINDBAR}
<a href="#" class="actions_menu lien_menu" id="f_actions" onclick="document.getElementById('actions').hidden=false;return false">Actions</a>
<div id="actions" hidden><a href="#" id="f_actions_ajouter" onclick="this.nextElementSibling.style.display='block';return false">Ajouter une action</a>
<form id="add_action" style="display:none" action="https://www.myextrabat.com/clients/actions/ajouter/{m[1]}" onsubmit="window.bad=true;return false"><select id="type_action"><option>A faire</option></select><textarea id="f_actions_observations_textarea"></textarea><input type="submit" id="f_actions_valider" value="Valider"></form></div>
<div class="blocAccClient"><div class="coordonnees-content"><a href="tel:{tel.replace(' ','')}">{tel}</a> <a href="mailto:{first.lower()}@example.test">{first.lower()}@example.test</a></div><div class="visuClientLigneAdr"><div>{street}</div><div>{city}</div></div></div>
<h3>Devis (1)</h3><table><thead><tr><th>Date</th><th>Référence</th><th></th></tr></thead><tbody><tr><td>{date}</td><td>{ref}</td><td><a href="/clients/{m[1]}/devis/voir/{qid}">Voir</a></td></tr></tbody></table>{DRAFT}"""
 m=re.search(r'/clients/(\d+)/devis/voir/\d+$',url)
 if m:
  first,last,city,*_,date,ref=FICHES[m[1]]
  return f'<h1>Devis {ref} du {date}</h1><p>{first} {last} · {city}</p>{FINDBAR}'
 if url.endswith('/clients/ajouter'):  # mêmes identifiants que le vrai formulaire (capture du 19/12/2026)
  return """<h1>Création de fiche client</h1>"""+FINDBAR+"""<div id="add-customer-form"><form name="identite" onsubmit="window.bad=true;return false">
<button type="button" class="expand-btn expand-all" onclick="document.getElementById('more').hidden=false;this.classList.add('disabled')">Tout déplier</button>
<select id="client_civilite" style="display:none"><option data-pro="0" value="1" selected> . </option><option data-pro="0" value="2">M.</option><option data-pro="0" value="3">
 Mme </option><option data-pro="1" value="4">SARL</option></select>
<input id="f_contact_nom" placeholder="Nom de famille"><input id="f_contact_prenom" placeholder="Prénom">
<select id="f_contact_statut" style="display:none"><option value="1" selected>Prospect PART</option><option value="2">Client PART</option></select>
<div id="more" hidden style="margin-top:2500px"><input id="f_contact_email" placeholder="Email"><input placeholder="Domicile"><input placeholder="Mobile 1"><textarea id="f_contact_adresse" placeholder="Adresse"></textarea>
<input id="cp" placeholder="Code postal"><input id="f_contact_ville" placeholder="Commune"></div><button type="submit">Créer la fiche</button></form></div>"""
 return '<h1>Accueil</h1>'+FINDBAR

# Modèle scripté : pour chaque message du bureau, la suite d'appels d'outils qu'un bon modèle ferait.
def results(messages):
 out=[]
 for m in reversed(messages):
  if m['role']=='user':break
  if m['role']=='tool':out.insert(0,json.loads(m['content']))
 return out
def code(rs,word):return next(x['code'] for r in rs if isinstance(r,list) for x in r if word in x['libelle'].lower())
def number(rs,name):return next(c['numero'] for r in rs if isinstance(r,dict) for c in r.get('choix',[]) if name in c['nom'])
SCRIPT={
 'Cherche le client Inconnu':[lambda rs:('chercher_client',{'terme':'Inconnu'}),lambda rs:rs[-1]['resultat']],
 'Crée la fiche de Mme Zoé Durand, 3 rue des Lilas 37000 Tours, 06 11 22 33 44':[lambda rs:('chercher_client',{'terme':'Durand'}),
   lambda rs:('creer_client',{'civilite':'Mme','nom':'Durand','prenom':'Zoé','adresse':'3 rue des Lilas','code_postal':'37000','ville':'Tours','telephone':'0611223344'})],
 'Ouvre le dernier devis d’Alice Martin':[lambda rs:('chercher_client',{'terme':'Alice Martin'}),lambda rs:('ouvrir_client',{'numero':number(rs,'Alice')}),
   lambda rs:('dernier_devis',{}),lambda rs:rs[-1]['resultat']],
 'Note sur la fiche de Luc Martin : rappeler lundi pour le ballon':[lambda rs:('chercher_client',{'terme':'Luc Martin'}),lambda rs:('ouvrir_client',{'numero':number(rs,'Luc')}),
   lambda rs:('ajouter_note',{'texte':'Rappeler lundi pour le ballon'})],
 'Fais un devis pour Martin avec un ballon 200 litres et une heure de main d’œuvre':[lambda rs:('chercher_client',{'terme':'Martin'}),
   lambda rs:'Deux clients : '+', '.join(f"{c['numero']}. {c['nom']} ({c['ville']})" for c in rs[-1]['choix'])+'. Lequel ?'],
 'Luc, et donne-moi aussi ses coordonnées':[lambda rs:('ouvrir_client',{'numero':edge_agent_number('Luc')}),lambda rs:('coordonnees_client',{}),
   lambda rs:('chercher_article',{'terme':'ballon 200 litres'}),lambda rs:('chercher_article',{'terme':'main d’œuvre'}),
   lambda rs:('remplir_devis',{'lignes':[{'code':code(rs,'ballon'),'quantite':1},{'code':code(rs,'main'),'quantite':2}]})],
 'Ouvre son dernier devis':[lambda rs:('dernier_devis',{}),lambda rs:rs[-1].get('erreur') or rs[-1].get('resultat')],
}
names={}
def edge_agent_number(first):return next(n for n,t in edge_agent.choices.items() if names.get(t,'').startswith(first))
def converse(messages,tools):
 q=next(m['content'] for m in reversed(messages) if m['role']=='user').split('\n\n<mail_client>')[0]
 rs=results(messages)
 step=SCRIPT[q][len(rs)](rs)
 if isinstance(step,str):return {'role':'assistant','content':step}
 return {'role':'assistant','content':None,'tool_calls':[{'id':f'c{len(rs)}','type':'function','function':{'name':step[0],'arguments':json.dumps(step[1],ensure_ascii=False)}}]}

# Les jetons de choix sont cachés au modèle : on garde leur nom pour que le script choisisse « Luc ».
_outcome=edge_agent.outcome
def outcome(r):
 for c in r.get('choices') or []:names[c['token']]=c['name']
 return _outcome(r)

original_launch,original_page=BrowserType.launch,BrowserContext.new_page
def launch(self,**k):
 k['headless']=True
 if os.name!='nt':k.pop('channel',None)
 return original_launch(self,**k)
edge_pages=[]
def new_page(self):
 p=original_page(self)
 if not edge_pages:  # premier onglet = Edge de Pénélope, le reste = page de l'application
  edge_pages.append(p)
  p.route('**/*',lambda route:route.fulfill(content_type='text/html',body=HEAD+portal(route.request.url)) if route.request.url.startswith('https://www.myextrabat.com/') else route.abort())
 return p

a.init(':memory:')
cloud.key,cloud.provider='sk-simulation','deepseek'
server=a.ThreadingHTTPServer(('127.0.0.1',0),a.Handler)
a.host='127.0.0.1:'+str(server.server_port)
threading.Thread(target=server.serve_forever,daemon=True).start()
attempts=os.path.join(tempfile.mkdtemp(),'attempts.sqlite')
transcript=[]
with patch.object(cloud,'converse',converse),patch.object(edge_agent,'outcome',outcome),\
     patch.object(draft_fill,'fill',functools.partial(draft_fill.fill,dbfile=attempts)),\
     patch.object(BrowserType,'launch',launch),patch.object(BrowserContext,'new_page',new_page),sync_playwright() as pw:
 b=original_launch(pw.chromium,headless=True,**({'channel':'msedge'} if os.name=='nt' else {}))
 p=original_page(b.new_context())
 p.set_default_timeout(30000)
 try:
  p.goto('http://'+a.host);p.click('#skip')
  p.get_by_text('Extrabat · Edge · v11.5',exact=True).wait_for()
  def say(q,expect):
   n=p.locator('#turns > *').count()
   p.fill('#q',q);p.click('#go')
   p.get_by_text(expect,exact=False).last.wait_for()
   p.wait_for_timeout(300)
   text='\n'.join(l for l in p.locator('#turns').inner_text().split(q,1)[-1].split('\n') if l.strip() not in ('','Pénélope','Copier','Remplir dans Edge'))
   transcript.append(('Bureau',q));transcript.append(('Pénélope',text))
   return text
  say('Cherche le client Inconnu','Aucun client trouvé')
  edge=edge_pages[0]
  do=lambda fn:a.driver.pool.submit(fn).result()
  t=say('Crée la fiche de Mme Zoé Durand, 3 rue des Lilas 37000 Tours, 06 11 22 33 44','Remplir une fiche client dans Edge')
  assert 'Nom : Durand' in t and 'Téléphone : 06 11 22 33 44' in t
  assert not do(lambda:edge.locator('#f_contact_nom').count()), 'rien dans Edge avant le clic'
  p.get_by_role('button',name='Remplir dans Edge').click()
  p.get_by_text('La fiche est préparée dans Edge',exact=False).last.wait_for()
  transcript.append(('Bureau','[clic sur Remplir dans Edge]'));transcript.append(('Pénélope','Formulaire rempli dans Edge, à relire.'))
  form=do(lambda:edge.evaluate("[...document.querySelectorAll('#add-customer-form input,#add-customer-form textarea,#add-customer-form select')].map(e=>e.value).join('|')+'|'+!!window.bad"))
  assert form=='3|Durand|Zoé|1|||06 11 22 33 44|3 rue des Lilas|37000|Tours|false',form
  t=say('Ouvre le dernier devis d’Alice Martin','Dernier devis ouvert')
  assert 'DE-0388' in t and edge_agent.driver.picker.bound is None
  t=say('Note sur la fiche de Luc Martin : rappeler lundi pour le ballon','Écrire une note sur la fiche dans Edge')
  assert 'Note : Rappeler lundi pour le ballon' in t and 'Luc' in t
  assert not do(lambda:edge.locator('#f_actions_observations_textarea:visible').count()), 'rien dans Edge avant le clic'
  p.get_by_role('button',name='Remplir dans Edge').click()
  p.get_by_text('La note est écrite dans Edge',exact=False).last.wait_for()
  transcript.append(('Bureau','[clic sur Remplir dans Edge]'));transcript.append(('Pénélope','Note écrite dans Edge, à relire.'))
  assert do(lambda:edge.locator('#f_actions_observations_textarea').input_value())=='Rappeler lundi pour le ballon'
  assert do(lambda:edge.evaluate('!!window.bad'))==False, 'aucun clic sur Valider'
  t=say('Fais un devis pour Martin avec un ballon 200 litres et une heure de main d’œuvre','Lequel ?')
  assert 'Martin Luc' in t or 'Luc Martin' in t
  t=say('Luc, et donne-moi aussi ses coordonnées','Remplir un devis dans Edge')
  assert '1056,00 € TTC' in t and '60,00 € TTC' in t and 'Total prévu : 1176,00 € TTC' in t
  assert not do(lambda:edge.locator('#gcn_lignes').count()), 'rien dans Edge avant le clic'
  p.get_by_role('button',name='Remplir dans Edge').click()
  p.get_by_text('Rempli dans Edge ·',exact=False).wait_for()
  transcript.append(('Bureau','[clic sur Remplir dans Edge]'));transcript.append(('Pénélope',p.locator('#turns').inner_text().split('Remplissage dans Edge')[-1].split('Copier')[0].replace('Pénélope','',1).strip()))
  rows=do(lambda:edge.locator('#gcn_lignes tr.ligne').evaluate_all("rs=>rs.map(r=>[r.querySelector('input.find').value,r.cells[3].innerText,r.cells[11].innerText])"))
  assert rows[:2]==[['ECS','Ballon ECS 200 Litres','1056.00'],['MO1','Main d’œuvre technicien qualifié','120.00']]
  assert do(lambda:edge.evaluate('!!window.bad'))==False, 'aucun clic sur Valider, Envoyer ni Ajouter un contact'
  assert do(lambda:edge.locator('#ttc').inner_text())=='1176.00'
  journal=list(a.db.execute('select kind,client from actions'))
  assert sorted(journal)==[('Extrabat · ajouter_note','Luc Martin · Amboise'),('Extrabat · creer_client','Durand'),('Extrabat · remplir_devis','Luc Martin · Amboise')],journal
  t=say('Ouvre son dernier devis','pièce commerciale est ouverte')
  # Capture : la page du brouillon est copiée sans script, la fiche reste liée.
  shot=pilot.Path(a.driver.run(dict(action='capture'),None,None)['file'])
  html=shot.read_text(encoding='utf8')
  shot.unlink();shot.with_suffix('.png').unlink(missing_ok=True)
  assert 'gcn_lignes' in html and '<script' not in html.lower() and a.driver.picker.bound
  print('\n'.join(f'{who} : {text}' for who,text in transcript))
  print('\nOK simulation Edge : client introuvable, fiche client remplie sans la créer, note écrite sans la valider, homonymes, dernier devis, coordonnées, articles, devis rempli après le clic, rien validé, journal, garde du brouillon ouvert')
 finally:
  p.screenshot(path=os.path.join(tempfile.gettempdir(),'simulation-penelope.png'))
  a.driver.filling_page=None  # le pilote refuse de fermer Edge sur un brouillon ouvert : c'est voulu, on lève la garde pour finir le test
  a.driver.run(dict(action='off'),None,None)
  b.close()
server.shutdown()
