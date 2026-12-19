import json,secrets,subprocess,sys
from unittest.mock import patch
import cloud,deepseek_vault as vault
vault._TARGET+='-test-'+secrets.token_hex(12)
token='sk-'+secrets.token_hex(26)
try:
 with patch.object(cloud,'deepseek',return_value='relance_sav'):
  assert not cloud.change(token,'deepseek')['remembered']
  assert vault.read() is None
  state=cloud.change(token,'deepseek',True)
  assert state['remembered'] and token not in json.dumps(state)
  assert vault.read()==token
  code="""import cloud,sys,deepseek_vault as v
v._TARGET=sys.argv[1]
cloud.restore()
assert cloud.key and cloud.remembered and cloud.provider=='deepseek'
assert cloud.key not in str(cloud.settings())
"""
  subprocess.run([sys.executable,'-c',code,vault._TARGET],cwd=__import__('pathlib').Path(__file__).parent,check=True)
  with patch.object(cloud,'deepseek',side_effect=cloud.CloudError('refus')):
   assert cloud.change('sk-'+secrets.token_hex(26),'deepseek',True)['remembered']
   assert cloud.key==vault.read()==token
  with patch.object(vault,'forget',side_effect=OSError()):
   assert cloud.change('','openai')['remembered']
  assert not cloud.change('','openai')['active']
  assert vault.read() is None
  cloud.restore()
  assert not cloud.key
  print('OK Windows, nouvelle session Python, refus, oubli')
finally:vault.forget()
