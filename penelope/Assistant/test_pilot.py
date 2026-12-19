import pilot
from playwright.sync_api import sync_playwright
from unittest.mock import patch
from types import SimpleNamespace
def blocked(f):
 try:f()
 except pilot.Stop:return
 raise AssertionError('Refus attendu')
with sync_playwright() as pw:
 b=pw.chromium.launch(channel='msedge',headless=True)
 p=b.new_page()
 doc="""<meta charset="utf-8"><main>Agent IA Homeco · TEST-1 · test@example.test · Nouveau devis
 <button onclick="box.hidden=false">Ajouter une ligne</button>
 <div id="box" hidden><input aria-label="Référence article" role="combobox" oninput="opt.hidden=false">
 <div role="option" id="opt" hidden onclick="box.hidden=true;ligne.hidden=false">R12 Radiateur pièce</div></div>
 <table><tr id="ligne" hidden><td>R12</td><td><input aria-label="Quantité" value="1"></td></tr></table></main>"""
 p.route('https://www.myextrabat.com/**',lambda route:route.fulfill(content_type='text/html',body=doc))
 p.goto('https://www.myextrabat.com/test')
 check=lambda:pilot.verify_page(p,'https://www.myextrabat.com','Agent IA Homeco','TEST-1','test@example.test')
 check()
 blocked(lambda:pilot.verify_page(p,'https://www.myextrabat.com','Agent IA Homeco','TEST-2','test@example.test'))
 driver=pilot.Bridge()
 driver.browser=b;driver.context=p.context;driver.page=p;driver.account='Agent IA Homeco';driver.base='https://www.myextrabat.com'
 assert 'Observation' in driver._run({'action':'inspect'},None)['notice']
 x=dict(action='search',term='radiateur',client='TEST-1',qty='2',unit='pièce')
 blocked(lambda:driver._run(x,'test@example.test'))
 assert p.locator('#box').is_hidden()
 with patch.dict('os.environ',{'HOMECO_EXTRABAT_TEST_CLIENT':'TEST-1'}):
  driver.readonly=False
  r=driver._run(x,'test@example.test')
  assert r['options']==['R12 Radiateur pièce']
  y=dict(action='select',token=r['token'],client='TEST-1',option=r['options'][0])
  print(driver._run(y,'test@example.test'))
  assert p.locator('tr input').input_value()=='2'
  blocked(lambda:driver._run(y,'test@example.test'))
 b.close()

