"""Remplit le formulaire « Création de fiche client » d'Extrabat. Ne clique jamais sur « Créer la fiche »."""
from pilot import Stop

URL='https://www.myextrabat.com/clients/ajouter'
FORM='#add-customer-form form[name=identite]'
TEXT={'nom':'#f_contact_nom','prenom':'#f_contact_prenom','email':'#f_contact_email','adresse':'#f_contact_adresse','code_postal':'#cp','ville':'#f_contact_ville'}
LISTS={'civilite':'#client_civilite','statut':'#f_contact_statut'}
# Les listes sont masquées par le composant « chosen » : on règle le <select> puis on prévient le composant.
PICK="""(s,label)=>{const n=t=>t.trim().replace(/\\s+/g,' ').toLowerCase()
 const all=[...s.options].filter(o=>o.dataset.pro!=='1'&&o.textContent.trim()),hit=all.filter(o=>n(o.textContent)===n(label))
 if(hit.length!==1)return all.map(o=>o.textContent.trim())
 s.value=hit[0].value;s.dispatchEvent(new Event('change',{bubbles:true}))
 if(window.jQuery)window.jQuery(s).trigger('chosen:updated')
 return null}"""

def require(test,reason):
 if not test:raise Stop(reason)

def fill(page,data,check):
 require(isinstance(data,dict) and data.get('nom') and check(),'Fiche ou compte non confirmé.')
 if page.locator(FORM).count()!=1:page.goto(URL,wait_until='domcontentloaded',timeout=15000)
 require(page.locator(FORM).count()==1 and page.locator(TEXT['nom']).count()==1 and check(),
  'Formulaire de création introuvable. Ouvre « Création de fiche client » dans Edge, puis refais la demande.')
 more=page.locator('button.expand-all:not(.disabled)')
 if more.count()==1:more.click(timeout=3000)
 require(not any(page.locator(TEXT[k]).input_value().strip() for k in ('nom','prenom','email','adresse')),'Le formulaire contient déjà une saisie. Vide-le ou termine-la dans Edge.')
 for key,selector in LISTS.items():
  if data.get(key):
   allowed=page.locator(selector).evaluate(PICK,data[key])
   require(allowed is None,f"{key} « {data[key]} » inconnu dans Extrabat. Valeurs possibles : "+', '.join((allowed or [])[:20])+'.')
 wanted={TEXT[k]:str(data[k]) for k in TEXT if data.get(k)}
 if data.get('telephone'):
  # Portable (06, 07) dans « Mobile 1 », sinon « Domicile ».
  phone=page.get_by_placeholder('Mobile 1' if data['telephone'].replace(' ','')[:2] in ('06','07') else 'Domicile',exact=True)
  require(phone.count()==1,'Champ téléphone introuvable.')
  phone.fill(data['telephone'],timeout=3000)
  require(phone.input_value()==data['telephone'],'Téléphone non saisi.')
 for selector,value in wanted.items():
  field=page.locator(selector)
  field.fill(value,timeout=3000)
  field.press('Escape')  # ferme la suggestion de commune sans la choisir
 # Le contrôle du compte lit le haut de la page : on y remonte après la saisie.
 page.evaluate('scrollTo(0,0)')
 page.wait_for_timeout(350)
 require(check() and page.locator(TEXT['nom']).input_value()==wanted[TEXT['nom']],'Saisie non confirmée. Vérifie le formulaire dans Edge.')
 # Extrabat peut corriger un champ (commune en majuscules) : on le signale sans bloquer, le bureau relit.
 changed=[k for k,sel in TEXT.items() if sel in wanted and page.locator(sel).input_value().strip().casefold()!=wanted[sel].casefold()]
 page.bring_to_front()
 return dict(filled=True,notice='La fiche est préparée dans Edge. Il ne reste plus qu’à la relire et à cliquer sur « Créer la fiche ».'
  +(' À vérifier : '+', '.join(changed).replace('_',' ')+'.' if changed else ''))
