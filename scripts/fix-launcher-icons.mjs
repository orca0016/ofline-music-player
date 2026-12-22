import fs from 'node:fs';
import path from 'node:path';

const res = path.resolve('android/app/src/main/res');
const values = path.join(res, 'values');
fs.mkdirSync(values, { recursive: true });
fs.writeFileSync(path.join(values, 'nava_launcher.xml'),
  '<?xml version="1.0" encoding="utf-8"?>\n<resources><color name="nava_launcher_background">#07070D</color></resources>\n');

for (const dir of fs.readdirSync(res, { withFileTypes: true })) {
  if (!dir.isDirectory() || !dir.name.startsWith('mipmap-anydpi')) continue;
  for (const name of ['ic_launcher.xml', 'ic_launcher_round.xml']) {
    const file = path.join(res, dir.name, name);
    if (!fs.existsSync(file)) continue;
    const xml = fs.readFileSync(file, 'utf8');
    const fixed = xml.replaceAll('@mipmap/ic_launcher_background', '@color/nava_launcher_background');
    if (fixed !== xml) fs.writeFileSync(file, fixed);
  }
}
