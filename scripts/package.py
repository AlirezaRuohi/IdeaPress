from pathlib import Path
import re
from zipfile import ZipFile, ZIP_DEFLATED
root = Path(__file__).resolve().parents[1]
output = root / 'dist'
output.mkdir(exist_ok=True)
version = re.search(r'Version:\s*([0-9.]+)', (root / 'plugin/ideapress/ideapress.php').read_text()).group(1)
filename = output / f'ideapress-bridge-{version}.zip'
with ZipFile(filename, 'w', ZIP_DEFLATED) as archive:
    for path in sorted((root / 'plugin').rglob('*')):
        if path.is_file():
            archive.write(path, path.relative_to(root / 'plugin'))
print(filename)
