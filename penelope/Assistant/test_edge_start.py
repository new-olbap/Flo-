import pilot,time
from unittest.mock import patch
from playwright.sync_api import BrowserType,BrowserContext
bridge=pilot.Bridge()
original=BrowserType.launch
new=BrowserContext.new_page
payload=dict(action='start',url='https://www.myextrabat.com/',account='Agent IA Homeco',approved=False)
def headless(self,**kwargs):
 kwargs['headless']=True
 return original(self,**kwargs)
def local(self):
 p=new(self)
 p.route('**/*',lambda route:route.fulfill(content_type='text/html',body='<body><header>Agent IA Homeco</header></body>'))
 return p
with patch.object(BrowserType,'launch',headless),patch.object(BrowserContext,'new_page',local):
 try:
  t=time.perf_counter()
  bridge.warmup().result()
  assert bridge.browser is None
  for i in range(3):
   start=time.perf_counter()
   print(bridge.run(payload,None,None),round(time.perf_counter()-start,3))
   if not i:first=bridge.page
   assert first is bridge.page and bridge.readonly
  try:bridge.run(dict(payload,account='Agent différent'),None,None)
  except pilot.Stop:pass
  else:raise AssertionError()
  assert 'visible' in bridge.run(dict(action='inspect'),None,None)['notice']
  bridge.pool.submit(first.close).result()
  bridge.run(payload,None,None)
  assert bridge.page is not first
 finally:bridge.run(dict(action='off'),None,None)
import tempfile,os
with tempfile.TemporaryDirectory() as temp,patch.dict(os.environ,{'LOCALAPPDATA':temp}):
 assert pilot.profile_dir('Agent IA Homeco',True)!=pilot.profile_dir('Agent IA Homeco',False)
 persistent=BrowserType.launch_persistent_context
 def simulated(self,*args,**kwargs):
  kwargs['headless']=True
  ctx=persistent(self,*args,**kwargs)
  ctx.route('**/*',lambda route:route.fulfill(content_type='text/html',body='<body><header>Agent IA Homeco</header></body>'))
  return ctx
 with patch.object(BrowserType,'launch_persistent_context',simulated):
  try:
   def begin():
    bridge.run(dict(payload,remember=True),None,None)
    assert bridge.keep and bridge.readonly
    return bridge.pool.submit(bridge.page.evaluate,'document.cookie').result()
   assert begin()==''
   bridge.pool.submit(bridge.page.evaluate,'document.cookie="fiction=demo; Max-Age=600; Secure"').result()
   bridge.run(dict(action='off'),None,None)
   assert begin()=='fiction=demo'
   assert bridge.run(dict(action='forget',confirmed=True),None,None)['forgotten']
   assert begin()==''
   print('OK reprise et oubli, profil fictif')
  finally:bridge.run(dict(action='off'),None,None)
