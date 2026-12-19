"""Single app-owned generic credential in the current Windows user's local vault."""
import ctypes as c
from ctypes import wintypes as w
import os

_TARGET='HomecoChauffage/Penelope/DeepSeek/v1'
_GENERIC=1
_LOCAL_MACHINE=2
_NOT_FOUND=1168

class Credential(c.Structure):
 _fields_=[('Flags',w.DWORD),('Type',w.DWORD),('TargetName',w.LPWSTR),
  ('Comment',w.LPWSTR),('LastWritten',w.FILETIME),('CredentialBlobSize',w.DWORD),
  ('CredentialBlob',c.c_void_p),('Persist',w.DWORD),('AttributeCount',w.DWORD),
  ('Attributes',c.c_void_p),('TargetAlias',w.LPWSTR),('UserName',w.LPWSTR)]

Ptr=c.POINTER(Credential)
if os.name=='nt':
 api=c.WinDLL('Advapi32',use_last_error=True)
 for fn,args in [(api.CredWriteW,[Ptr,w.DWORD]),(api.CredReadW,[w.LPCWSTR,w.DWORD,w.DWORD,c.POINTER(Ptr)]),(api.CredDeleteW,[w.LPCWSTR,w.DWORD,w.DWORD])]:
  fn.argtypes=args
  fn.restype=w.BOOL
 api.CredFree.argtypes=[c.c_void_p]
 api.CredFree.restype=None

def save(value,target=None):
 if os.name!='nt' or not value or len(value)>1200:raise OSError()
 data=c.create_string_buffer(value.encode('utf-16le'))
 try:
  item=Credential(Type=_GENERIC,TargetName=target or _TARGET,UserName='Penelope.DeepSeek',
   Persist=_LOCAL_MACHINE,CredentialBlob=c.addressof(data),CredentialBlobSize=c.sizeof(data)-1)
  if not api.CredWriteW(c.byref(item),0):raise OSError()
 finally:c.memset(data,0,c.sizeof(data))

def read(target=None):
 if os.name!='nt':return None
 ptr=Ptr()
 if not api.CredReadW(target or _TARGET,_GENERIC,0,c.byref(ptr)):
  if c.get_last_error()==_NOT_FOUND:return None
  raise OSError()
 try:
  item=ptr.contents
  if not item.CredentialBlob or not 1<=item.CredentialBlobSize<=2400:raise OSError()
  return c.string_at(item.CredentialBlob,item.CredentialBlobSize).decode('utf-16le')
 finally:api.CredFree(ptr)

def forget(target=None):
 if os.name=='nt' and not api.CredDeleteW(target or _TARGET,_GENERIC,0) and c.get_last_error()!=_NOT_FOUND:raise OSError()
