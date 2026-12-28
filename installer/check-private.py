# Fails if a build that anyone can download holds a home address, an email address, a user folder or a secret.
# Usage: python check-private.py <folder>
import re,sys
from pathlib import Path
rules=[r'\b(?:192\.168|172\.(?:1[6-9]|2\d|3[01])|10\.\d{1,3})\.\d{1,3}\.\d{1,3}\b',r'root@[\w.]*\d',
    r'(?i)[\w.]+@(?:gmail|outlook|hotmail)\.',r'(?i)[a-z]:\\{1,2}users\\{1,2}\w',r'\b(?:gh[pousr]_|github_pat_)\w{16}',r'PRIVATE KEY']
others={'PresentMon.exe','PresentMon-LICENSE.txt','WebView2Loader.dll','Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll'}
found=checked=0
for file in Path(sys.argv[1]).rglob('*'):
    if not file.is_file() or file.name in others or file.suffix in ('.jpg','.png'):continue
    data=file.read_bytes();checked+=1
    # Programs keep their text as UTF-16, at even or odd positions.
    for text in {data.decode('latin-1'),data.decode('utf-16-le','ignore'),data[1:].decode('utf-16-le','ignore')}:
        for rule in rules:
            for match in re.finditer(rule,text):
                found+=1;print(f'{file}: {match.group()}')
print(f'{checked} files checked, {found} findings')
sys.exit(bool(found) or not checked)
