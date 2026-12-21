const fs = require('node:fs');
const path = require('node:path');
fs.cpSync(path.join(__dirname, '../src/styles'), path.join(__dirname, '../dist/styles'), { recursive: true });
