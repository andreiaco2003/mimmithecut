# MimmitheCUT

App iPhone (Expo / React Native) per tenere un diario dei pasti durante una fase di dimagrimento (cut): kcal e macro, piano con recupero degli extra, peso, allenamenti e visite. Il nome viene dal gatto dell'autore. È un progetto personale, in italiano (con interfaccia inglese): nessuna garanzia, e non è un consiglio medico o nutrizionale.

## Cosa fa
- **Oggi**: kcal e macro del giorno, target che si adatta agli extra, pasti con foto (stima con Claude) o codice a barre (Open Food Facts), copia da ieri, pasti tipo, quantità anche a frazioni.
- **Settimana**: peso medio e ritmo, tendenza, previsione di arrivo all'obiettivo, recupero degli extra giorno per giorno, punteggio di aderenza.
- **Andamento**: grafici, visite e BIA.
- **Allena**: schede Full Body A/B, log delle serie, timer di recupero, trend e volumi.
- **Salute**: legge passi, calorie attive e peso da Apple Salute (Apple Watch incluso).
- Tutto resta sul telefono (SQLite); backup e ripristino in JSON da Opzioni.

## Requisiti
- Mac con Xcode e Node 20+
- iPhone con cavo (nel simulatore Salute e fotocamera non funzionano)
- Account Apple: quello gratuito basta per provarla sul tuo iPhone, ma l'app scade ogni 7 giorni e va reinstallata; con l'Apple Developer Program (99 €/anno) dura un anno e si può usare TestFlight
- Facoltativo, per le stime da foto: una chiave API Anthropic tua (console.anthropic.com), da incollare in Opzioni. Resta nel Keychain del telefono, non nel codice

## Installazione
```bash
npm install --legacy-peer-deps
npx expo prebuild --platform ios
npx expo run:ios --device --configuration Release
```
Se compare l'errore "No profiles for ...", apri `ios/*.xcworkspace` in Xcode, imposta il tuo Team in *Signing & Capabilities* e lancia una volta da lì. Cambia anche `bundleIdentifier` (e `package` per Android) in `app.json` con uno tuo.

Prima di compilare, in `src/expenditure.ts` (`HEIGHT_CM`, `AGE`) e `src/Body.tsx` (`HEIGHT_M`) inserisci altezza ed età di chi usa l'app: servono alla stima del dispendio.

## Impostazioni di partenza
L'app parte con un piano piatto da 2.000 kcal e senza recupero. Da Opzioni imposti peso obiettivo, piano, il giorno da cui contare gli extra e la data fino a cui recuperarli. Il recupero spalma gli extra su più giorni: taglio = min(debito / giorni rimasti, tetto giornaliero, piano − minimo).

## Struttura
`App.tsx` (Oggi) e in `src/`: `Week.tsx`, `Trend.tsx`, `Train.tsx`, `SettingsScreen.tsx`, `AddFlow.tsx`, `plan.ts` (piano e recupero), `adapt.ts`, `expenditure.ts` (dispendio), `db.ts` (SQLite e backup), `health.ios.ts` (HealthKit), `i18n.tsx` e `en.ts` (traduzione: il testo italiano è la chiave).

## Licenza
MIT, vedi `LICENSE`.

## Versione web

L'app ha anche una versione web, pubblicata con GitHub Pages: https://andreiaco2003.github.io/mimmithecut/

- I dati restano nel browser (IndexedDB) e non si sincronizzano con altri dispositivi: per spostarli si usa il backup JSON.
- Niente Apple Salute: passi, calorie attive e peso si inseriscono a mano.
- La chiave Anthropic per le stime da foto si inserisce nelle impostazioni e resta in questo browser.
- Su iPhone conviene aggiungere il sito alla schermata Home, così Safari non cancella i dati.

Per provarla in locale: `npm run web`.
