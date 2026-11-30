import { readFileSync, writeFileSync } from 'node:fs';

const html = readFileSync('dist/index.html', 'utf8');
const match = html.match(/<script\b(?=[^>]*\bid="candidatura-dati")[^>]*>([\s\S]*?)<\/script>/);
if (!match) throw Error('Configurazione candidatura mancante');
const { versione, passi } = JSON.parse(match[1]);
if (passi.length !== 16) throw Error('Attesi 16 passaggi');
const out = JSON.stringify({ versione, passi: passi.map(({ chiave, tipo, titolo, min, max, obbligatorio, opzioni, extra }) => ({
  chiave, tipo, titolo, min, max, obbligatorio, ...(tipo === 'singola' || tipo === 'multipla' ? { opzioni } : {}), extra
})) }, null, 2) + '\n';
if (process.argv.includes('--check')) {
  if (out !== readFileSync('server/schema-candidatura.json', 'utf8')) throw Error('Schema server diverso dal questionario');
} else writeFileSync('server/schema-candidatura.json', out);
