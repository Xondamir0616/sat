"""Package the offline application and its tests for an installed Python 3.9+."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / 'dist' / 'SAT-Training-Lab.zip'
FILES = [
    '.env.example', 'AGENTS.md', 'CONTRIBUTING.md', 'README.md', 'START.bat',
    'RUN-TESTS.bat', 'launch.sh', 'package.json', 'packaging/build_windows.py',
    'server/vendor/pdf-reader.zip', 'server/server.py', 'server/study_tools.py', 'server/pdf_worker.py',
    'server/bank_schema.py','server/bank_parser.py','server/table_export.py','server/bulk_store.py','server/bulk_worker.py',
    'server/bulk_api.py','server/library_backup.py','server/page_worker.py','server/worker_limits.py',
    'tests/bulk_tests.py','tests/bulk_browser.py','tests/bulk_benchmark.py',
    'packaging/vendor_pdf.py', 'tests/exam_browser.py', 'tests/browser_smoke.py', 'tests/run_tests.py',
    'web/index.html', 'web/assets/summit.webp', 'web/assets/dm-sans.woff2', 'web/assets/dm-sans-LICENSE.txt', 'web/data/questions.json', 'web/data/lessons.json',
    'web/data/taxonomy.json','web/data/category-ids.json',
]
SOURCE_PATTERNS = ['web/js/**/*.js', 'web/css/*.css', 'tests/frontend/*.test.js', 'docs/*.md']

def build():
    files = [ROOT / name for name in FILES]
    for pattern in SOURCE_PATTERNS:
        files.extend(ROOT.glob(pattern))
    DEST.parent.mkdir(exist_ok=True)
    with ZipFile(DEST, 'w', ZIP_DEFLATED) as archive:
        for path in sorted(files):
            archive.write(path, path.relative_to(ROOT))
    return DEST

if __name__ == '__main__':
    print(build())
