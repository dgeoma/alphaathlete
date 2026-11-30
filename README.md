# alphaathlete.com

Il sito di Alpha Athlete, una community di Alpha Group.

Sito statico costruito con [Astro](https://astro.build). Font e immagini sono locali. Turnstile si carica soltanto al momento dell’invio della candidatura.

## Avvio

```bash
npm install
npm run dev
```

## Struttura

- `src/pages/` le pagine (home, regole, privacy, grazie, 404)
- `src/components/` i componenti (apertura, stendardo, tappe, questionario…)
- `src/data/` i testi condivisi fra più pagine
- `src/config.ts` le impostazioni del sito
- `public/` fogli di stile, script e immagini

## Pubblicazione

GitHub Pages si aggiorna solo con **Actions → Pubblica il sito → Run workflow**. Un push non pubblica.

### Candidature

- Su GitHub impostare le variabili pubbliche `PUBLIC_CANDIDATURA_API` (URL HTTPS terminante in `/api/candidatura`) e `PUBLIC_TURNSTILE_SITE_KEY`. Non mettere il webhook GHL in GitHub, nel build o nei log.
- Il progetto Vercel dedicato `alphaathlete-candidature` usa solo `api/candidatura.mjs`, `server/schema-candidatura.json` e un package Node 22 di tipo module. Configurare come segreti di produzione `ALPHA_GHL_WEBHOOK` e `TURNSTILE_SECRET`, poi ridistribuire la funzione. Il widget Turnstile deve accettare gli hostname ufficiali del sito.
- Aggiornando le domande: eseguire `npm run build` e `node scripts/schema-candidatura.mjs` per tenere allineata l’API. Verificare con `node --test tests/candidatura.test.mjs` e aggiornare sito e funzione insieme.
- Durante la rotazione GHL, configurare il riferimento dei campi nel nuovo workflow, attivarlo e fare una candidatura sintetica. Verificare un solo contatto, opportunità, nota e notifica interna. Solo dopo verificare la versione servita da Pages e spegnere il workflow precedente senza cancellarne i log.

© Alpha Consulting Group FZE
