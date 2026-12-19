import agent as a
a.init(':memory:')
r=a.ask('Quels SAV faut-il relancer ?')
assert 'SAV-040' in r['text'] and 'SAV-042' in r['text'] and 'SAV-038' not in r['text'] and 'SAV-045' not in r['text']
assert a.ask('Réponds au mail de Martin')['thread']==1
assert a.ask('Dossier SAV-040')['thread']==4
assert 'indisponible' in a.ask('Envoie le mail')['text']
assert 'D105' in a.ask('Derniers devis')['text']
assert a.listen(bytes(32000))==''
print('Test IA',a.infer('Ma pompe à chaleur ne chauffe plus, je suis dispo jeudi.',True))
print('OK')
