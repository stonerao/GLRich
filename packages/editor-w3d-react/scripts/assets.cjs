const fs = require('node:fs');
const path = require('node:path');
fs.copyFileSync(path.join(__dirname, '../src/style.css'), path.join(__dirname, '../dist/style.css'));
const icons = path.join(__dirname, '../src/ui/library/icons');
const output = path.join(__dirname, '../dist/ui/library/icons');
fs.mkdirSync(output, { recursive: true });
for (const name of fs.readdirSync(icons).filter(name => name.endsWith('.png'))) {
    fs.copyFileSync(path.join(icons, name), path.join(output, name));
}
