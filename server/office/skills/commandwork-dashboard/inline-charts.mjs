// Puts the bundled Chart.js inside a dashboard, where it says <!-- chart.js -->, so the file works offline and in CommandWork's preview.
import { readFileSync, writeFileSync } from 'node:fs';

const file = process.argv[2];
const html = readFileSync(file, 'utf8');
if (!html.includes('<!-- chart.js -->')) throw new Error('Add <!-- chart.js --> to the <head> of ' + file + ' first.');
const library = readFileSync(new URL('./chart.js', import.meta.url), 'utf8');
// A function, so "$" in the library is not read as a replacement pattern.
writeFileSync(file, html.replace('<!-- chart.js -->', () => '<script>' + library + '</script>'));
console.log('Charts built in.');
