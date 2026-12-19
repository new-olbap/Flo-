"""Traitement local de fichiers de recette. Aucun accès à une messagerie."""
import base64,email.policy,hashlib,re
from email.parser import BytesParser
from email.message import EmailMessage

def parse(raw):
 m=BytesParser(policy=email.policy.default).parsebytes(raw)
 mid=str(m.get('Message-ID','')).strip()
 if not re.fullmatch(r'<[^<>\s@]+@[^<>\s@]+>',mid):raise ValueError('Message-ID absent ou invalide. Impossible de garantir le fil.')
 if any(len(m.get_all(h,[]))>1 for h in ('Message-ID','From','Reply-To','Subject')):raise ValueError('En-têtes ambigus.')
 addresses=getattr(m.get('From'),'addresses',[])
 if len(addresses)!=1:raise ValueError('Expéditeur ambigu.')
 sender=addresses[0]
 if not sender.domain or not sender.domain.lower().endswith('.test'):raise ValueError('Recette limitée à des expéditeurs fictifs en .test.')
 if m['Reply-To'] and [x.addr_spec for x in m['Reply-To'].addresses]!=[sender.addr_spec]:raise ValueError('Reply-To différent. Vérification manuelle.')
 part=m.get_body(preferencelist=('plain',))
 if not part:raise ValueError('Utiliser un message avec une partie texte brut.')
 text=part.get_content().strip()
 if not text or len(text)>8000:raise ValueError('Texte absent ou supérieur à 8 000 caractères.')
 refs=re.findall(r'<[^<>\s@]+@[^<>\s@]+>',str(m.get('References','')) or str(m.get('In-Reply-To','')))
 return {'subject':str(m.get('Subject',''))[:300],'body':text,'name':sender.display_name or sender.username,'email':sender.addr_spec,'mid':mid,'refs':refs[-12:],'root':hashlib.sha256((refs or [mid])[0].encode()).hexdigest(),'attached':any(m.iter_attachments())}

def read(raw):
 """Lecture d'un vrai mail pour l'agent : expéditeur, objet et texte. Aucun envoi possible depuis ici."""
 m=BytesParser(policy=email.policy.default).parsebytes(raw)
 addresses=getattr(m.get('From'),'addresses',[])
 if len(addresses)!=1:raise ValueError('Expéditeur absent ou ambigu.')
 part=m.get_body(preferencelist=('plain',))
 if not part:raise ValueError('Mail sans texte brut. Copie-colle son contenu dans la discussion.')
 text=part.get_content().strip()
 if not text or len(text)>8000:raise ValueError('Texte absent ou supérieur à 8 000 caractères.')
 s=addresses[0]
 return f"De : {s.display_name} <{s.addr_spec}>\nObjet : {str(m.get('Subject',''))[:300]}\n\n{text}"+('\n\n(Pièce jointe non lue.)' if any(m.iter_attachments()) else '')

def draft(data):
 if not data['body'].strip() or len(data['body'])>16000:raise ValueError('Brouillon vide ou trop long.')
 m=EmailMessage(policy=email.policy.SMTP)
 m['X-Unsent']='1'
 m['To']=data['email']
 m['Subject']='Re: '+re.sub(r'^(re\s*:\s*)+','',data['subject'],flags=re.I)
 m['In-Reply-To']=data['mid']
 m['References']=' '.join(data['refs']+[data['mid']])
 m.set_content(data['body'])
 return base64.b64encode(m.as_bytes()).decode('ascii')
