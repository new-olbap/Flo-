import eml,base64,email.policy
from pathlib import Path
from email.parser import BytesParser
raw=Path(__file__).with_name('exemple.eml').read_bytes()
item=eml.parse(raw)
assert item['email']=='alice@example.test' and 'à chaleur' in item['body']
item['body']='Bonjour, nous avons bien reçu votre demande.'
reply=BytesParser(policy=email.policy.default).parsebytes(base64.b64decode(eml.draft(item)))
assert reply['To']==item['email'] and reply['In-Reply-To']==item['mid'] and reply['X-Unsent']=='1'
assert reply.get_content().strip()==item['body']
follow=eml.parse(raw.replace(b'<test-101@example.test>',b'<test-102@example.test>\r\nIn-Reply-To: <test-101@example.test>'))
assert follow['root']==item['root']
for x in [raw.replace(b'alice@example.test',b'alice@example.com'),b'Reply-To: someone@example.test\r\n'+raw,raw.replace(b'Message-ID:',b'Other:')]:
 try:eml.parse(x)
 except ValueError:continue
 raise AssertionError('Message imprévu accepté')
print('OK EML')
