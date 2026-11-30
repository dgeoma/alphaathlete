import { test } from 'node:test';
import assert from 'node:assert/strict';
import { candidatura, valida } from '../api/candidatura.mjs';
import schema from '../server/schema-candidatura.json' with { type: 'json' };

const input = { first_name: 'Contatto', last_name:'Test', email: 'example@example.com', phone: '', maggiorenne: true,
  consenso_privacy: true, consenso_lettere: false, versione_questionario: schema.versione, turnstile_token: 'mock',
  riepilogo_html: '<script>non fidarti</script>', fonte: 'forged' };
for (const p of schema.passi) {
  if (p.tipo !== 'contatti') input[p.chiave] = p.opzioni ? p.opzioni[0].valore : p.tipo === 'spunta' ? 'Sì' :
    p.obbligatorio === false ? '' : '<Test> ' + 'x'.repeat(p.min ?? 5);
  if (p.extra) input[p.extra.chiave] = '';
}
input.patto_accettato = 'Sì';
const origin = 'https://alphaathlete.com';
const env = { TURNSTILE_SECRET:'fake', ALPHA_GHL_WEBHOOK:'https://services.leadconnectorhq.com/hooks/fake/webhook-trigger/not-live' };
const request = (body, allowed = origin) => new Request('https://api.example.com/api/candidatura', {
  method:'POST', headers:{ 'Content-Type':'application/json', Origin:allowed }, body:JSON.stringify(body)
});
const proof = { success:true, hostname:'alphaathlete.com', action:'candidatura' };
const never = () => { throw Error('unexpected network request') };

test('16 steps generate an escaped summary and preserve all responses, not client HTML', () => {
  assert.equal(schema.passi.length, 16);
  const fields = valida(input);
  assert.ok(fields);
  for (const k of ['livello_sport','sport_categoria','obiettivo_sport','fasce_call','letture_mente','professionista_mente']) assert.ok(k in fields);
  assert.ok(fields.riepilogo_html.includes('&lt;Test&gt;'));
  assert.ok(!fields.riepilogo_html.includes('<script>'));
  assert.equal(fields.fonte, 'alphaathlete.com · candidatura');
});
test('bad origin, missing consent, missing config, oversized body and CAPTCHA fail closed', async () => {
  assert.equal((await candidatura(request(input,'https://other.example'), {env,fetcher:never})).status,403);
  assert.equal((await candidatura(request({...input,consenso_privacy:false}), {env,fetcher:never})).status,422);
  assert.equal((await candidatura(request(input), {env:{},fetcher:never})).status,503);
  assert.equal((await candidatura(request({...input,nonsense:'x'.repeat(60000)}), {env,fetcher:never})).status,413);
  let calls = 0;
  const r = await candidatura(request(input), {env,fetcher:async () => { calls++; return Response.json({...proof,action:'other'}); }});
  assert.equal(r.status,403); assert.equal(calls,1);
});
test('GHL draft cannot falsely confirm success', async () => {
  let n=0;
  const r = await candidatura(request(input), {env,fetcher:async () => ++n===1 ? Response.json(proof) : new Response('Test request received')});
  assert.equal(r.status,502); assert.equal(n,2);
});
test('only protected, validated fields reach an active GHL workflow', async () => {
  let n=0;
  const r = await candidatura(request(input), {env,fetcher:async (url, opts) => {
    if (++n===1) return Response.json(proof);
    const forwarded=JSON.parse(opts.body);
    assert.ok(!('turnstile_token' in forwarded));
    assert.equal(url.href,env.ALPHA_GHL_WEBHOOK);
    return new Response('Request sent to trigger execution server');
  }});
  assert.equal(r.status,200); assert.deepEqual(await r.json(),{ok:true}); assert.equal(n,2);
});
