"""Isolated text-only reader. Invoked with a size-limited PDF on stdin."""
import io
from pathlib import Path
import sys

def main():
    if sys.platform.startswith('linux'):
        import resource
        resource.setrlimit(resource.RLIMIT_AS,(512*1024*1024,512*1024*1024))
    sys.path.insert(0,str(Path(__file__).resolve().parent/'vendor/pdf-reader.zip'))
    from pypdf import PdfReader
    reader=PdfReader(io.BytesIO(sys.stdin.buffer.read(8*1024*1024)))
    if reader.is_encrypted:
        return 1
    remaining=160001
    for page in reader.pages[:20]:
        data=((page.extract_text() or '')+'\n').encode('utf-8')[:remaining]
        sys.stdout.buffer.write(data)
        remaining-=len(data)
        if not remaining:
            break
    return 0

if __name__=='__main__':
    sys.exit(main())
