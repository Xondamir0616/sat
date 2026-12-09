"""Rebuild the offline reader from the two pinned Python distributions."""
import base64
import hashlib
from importlib.metadata import distribution
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED, ZipInfo

DEST=Path(__file__).resolve().parents[1]/'server/vendor/pdf-reader.zip'
def build():
    with ZipFile(DEST,'w') as archive:
        for name,version in [('pypdf','6.21.4'),('typing_extensions','4.16.0')]:
            dist=distribution(name)
            if dist.version!=version:
                raise RuntimeError(f'Install {name}=={version} before rebuilding the reader.')
            for entry in sorted(dist.files,key=str):
                path=str(entry)
                if '__pycache__' in path or not (path.startswith('pypdf/') or path=='typing_extensions.py' or path.endswith('/licenses/LICENSE')):
                    continue
                data=dist.locate_file(entry).read_bytes()
                digest=base64.urlsafe_b64encode(hashlib.sha256(data).digest()).decode().rstrip('=')
                if not entry.hash or entry.hash.mode!='sha256' or entry.hash.value!=digest:
                    raise RuntimeError(f'Unexpected file digest for {path}')
                archive.writestr(ZipInfo(path),data,compress_type=ZIP_DEFLATED)
if __name__=='__main__':
    build()
