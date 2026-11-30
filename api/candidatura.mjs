import schema from '../server/schema-candidatura.json' with { type: 'json' };

const ORIGINS = new Set(['https://alphaathlete.com', 'https://www.alphaathlete.com']);
const ACTION = 'candidatura';
const LIMIT = 56 * 1024;
const plain = x => typeof x === 'string' ? x.trim() : null;
const safe = x => x.replace(/\u2060/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\r?\n/g, '<br>');
const label = x => x.replace(/[?:.]\s*$/, '');

export function valida(input) {
  if (!input || input.versione_questionario !== schema.versione || input.patto_accettato !== 'Sì' ||
      input.maggiorenne !== true || input.consenso_privacy !== true) return null;
  const first = plain(input.first_name), last = plain(input.last_name), email = plain(input.email), phone = plain(input.phone);
  if (!first || first.length > 100 || !last || last.length > 100 || !email || email.length > 254 ||
      !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email) || phone === null ||
      (phone !== '' && !/^\+[0-9]{8,15}$/.test(phone))) return null;
  const output = {
    fonte: 'alphaathlete.com · candidatura', pagina: '/', inviata_il: new Date().toISOString(),
    versione_questionario: schema.versione, first_name: first, last_name: last, email, phone,
    maggiorenne: true, consenso_privacy: true, consenso_lettere: input.consenso_lettere === true
  };
  const rows = [];
  for (const p of schema.passi) {
    if (p.tipo !== 'contatti') {
      const v = plain(input[p.chiave]);
      if (v === null || (!v && p.obbligatorio !== false)) return null;
      let shown = v;
      if (p.tipo === 'singola' || p.tipo === 'multipla') {
        const picked = p.tipo === 'singola' ? [v] : v.split(', ');
        if (new Set(picked).size !== picked.length || (p.tipo === 'multipla' && p.max && picked.length > p.max)) return null;
        if (picked.includes('nessuna') && picked.length !== 1) return null;
        const choices = picked.map(id => p.opzioni.find(o => o.valore === id));
        if (choices.some(o => !o)) return null;
        shown = choices.map(o => o.etichetta).join(', ');
      } else if (p.tipo !== 'spunta' && (v.length < (p.min ?? 0) || v.length > (p.max ?? 1500))) return null;
      output[p.chiave] = v;
      rows.push(label(p.titolo) + ': ' + (shown || '—'));
    }
    if (p.extra) {
      const v = plain(input[p.extra.chiave]);
      if (v === null || v.length > (p.extra.max ?? 300)) return null;
      if (p.extra.chiave === 'link_facoltativo' && v && !/^\S+\.\S+$/.test(v)) return null;
      output[p.extra.chiave] = v;
      rows.push(label(p.extra.etichetta) + ': ' + (v || '—'));
    }
  }
  output.riepilogo = rows.join('\n').replace(/\u2060/g, '');
  output.riepilogo_html = (phone ? ['Telefono: ' + phone] : []).concat(rows).map(safe).join('<br><br>');
  return output;
}

async function leggi(req) {
  const size = Number(req.headers.get('content-length'));
  if (size > LIMIT) throw RangeError('Corpo troppo grande');
  const reader = req.body?.getReader();
  if (!reader) throw SyntaxError('Corpo mancante');
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let tot = 0, data = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      tot += value.byteLength;
      if (tot > LIMIT) { await reader.cancel(); throw RangeError('Corpo troppo grande'); }
      data += decoder.decode(value, { stream: true });
    }
  } finally { reader.releaseLock(); }
  return JSON.parse(data + decoder.decode());
}

export async function candidatura(req, { env = process.env, fetcher = fetch } = {}) {
  const origin = req.headers.get('origin');
  const headers = { 'Cache-Control': 'no-store', Vary: 'Origin' };
  const answer = (status, error) => Response.json(error ? { ok: false, error } : { ok: true }, { status, headers });
  if (!ORIGINS.has(origin)) return answer(403, 'origine');
  headers['Access-Control-Allow-Origin'] = origin;
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: {
    ...headers, 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type',
  } });
  if (req.method !== 'POST') return answer(405, 'metodo');
  if (req.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') return answer(415, 'formato');
  if (!env.TURNSTILE_SECRET || !env.ALPHA_GHL_WEBHOOK) return answer(503, 'configurazione');
  let hook;
  try { hook = new URL(env.ALPHA_GHL_WEBHOOK); } catch { return answer(503, 'configurazione'); }
  if (hook.origin !== 'https://services.leadconnectorhq.com' || !/^\/hooks\/[^/]+\/webhook-trigger\/[^/]+\/?$/.test(hook.pathname) ||
      hook.search || hook.hash || hook.username || hook.password) return answer(503, 'configurazione');
  let raw;
  try { raw = await leggi(req); } catch (e) { return answer(e instanceof RangeError ? 413 : 400, 'formato'); }
  const fields = valida(raw);
  if (!fields) return answer(422, 'campi');
  const token = plain(raw.turnstile_token);
  if (!token || token.length > 2048) return answer(403, 'verifica');
  try {
    const verify = await fetcher('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST', body: new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: token }),
      signal: AbortSignal.timeout(6000),
    });
    if (!verify.ok) return answer(503, 'verifica');
    const proof = await verify.json();
    if (proof.success !== true || proof.action !== ACTION || proof.hostname !== new URL(origin).hostname) return answer(403, 'verifica');
    const upstream = await fetcher(hook, {
      method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(fields), signal: AbortSignal.timeout(8000),
    });
    const text = await upstream.text();
    if (!upstream.ok || !/request sent to trigger execution server/i.test(text) || /test request/i.test(text)) return answer(502, 'consegna');
    return answer(200);
  } catch { return answer(502, 'consegna'); }
}

export default { fetch: req => candidatura(req) };
