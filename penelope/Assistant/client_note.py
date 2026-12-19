"""Écrit une note dans le formulaire « Ajouter une action » de la fiche ouverte. Ne clique jamais sur « Valider »."""
from pilot import Stop
from draft_fill import same

FORM='form#add_action'
AREA='#f_actions_observations_textarea'

def require(test,reason):
 if not test:raise Stop(reason)

def fill(driver,page,x,check):
 ctx=driver.picker.bound
 text=x.get('text')
 require(ctx and ctx[4]==x.get('clientContext') and x.get('confirmed') is True and isinstance(text,str) and text.strip(),'Fiche ou note non confirmée.')
 page.evaluate('scrollTo(0,0)')
 page.wait_for_timeout(350)
 require(same(page,ctx,check),'Compte ou fiche différente. Note non écrite.')
 link=page.locator('a#f_actions.lien_menu:visible')
 require(link.count()==1 and link.inner_text().strip()=='Actions','Menu « Actions » non reconnu sur la fiche.')
 link.click(timeout=4000)
 try:page.locator(FORM).wait_for(state='attached',timeout=8000)
 except Exception:raise Stop('La page Actions ne s’est pas affichée. Ouvre « Actions » sur la fiche dans Edge, puis refais la demande.') from None
 form=page.locator(FORM)
 if not form.is_visible():
  page.locator('#f_actions_ajouter:visible').click(timeout=4000)
  form.wait_for(state='visible',timeout=5000)
 # Le formulaire doit viser cette fiche et elle seule.
 client=ctx[1].rstrip('/').rsplit('/',1)[-1]
 require(form.count()==1 and (form.get_attribute('action') or '').endswith('/clients/actions/ajouter/'+client),'Le formulaire d’action ne correspond pas à cette fiche.')
 area=form.locator(AREA)
 require(area.count()==1 and not area.input_value().strip(),'Une note est déjà en cours de saisie. Termine-la ou vide-la dans Edge.')
 area.fill(text,timeout=3000)
 page.evaluate('scrollTo(0,0)')
 page.wait_for_timeout(350)
 require(check() and page.url==ctx[1] and area.input_value()==text,'Saisie non confirmée. Vérifie la note dans Edge.')
 page.bring_to_front()
 return dict(filled=True,notice='La note est écrite dans Edge, sur la page Actions de la fiche. Il ne reste plus qu’à la relire et à cliquer sur « Valider ».')
