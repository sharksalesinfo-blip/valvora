# Security — valvora

Dit document beschrijft de **werkelijke** beveiligings- en privacy-eigenschappen van valvora, niet de bedoeling. Het is geschreven voor drie lezers: onderhoud, een forker die een eigen instance opzet, en gebruikers die willen weten wat wel en niet beschermd is.

valvora is gebouwd voor besloten kringen (familie, vrienden, vaste teams). Het is geen publieke berichtendienst en niet onafhankelijk geauditeerd.

---

## 1. Wat valvora wél beschermt

- **End-to-end versleuteling van inhoud.** Tekst, bestanden en locatiepunten worden client-side versleuteld voordat ze de browser verlaten. De server slaat uitsluitend ciphertext op.
  - Berichten: `crypto_box` (X25519 + XSalsa20-Poly1305). Zie `src/lib/crypto.ts` (`encryptMessage` / `decryptMessage`).
  - Bestanden: `crypto_secretbox` met een losse, per-bestand symmetrische sleutel; die sleutel wordt zelf via `crypto_box` aan de ontvanger gestuurd. Zie `encryptFile` / `decryptFile` in `src/lib/crypto.ts`.
  - Envelope met type/metadata (bestandsnaam, mime, caption, fwd-vlag, lat/lng) zit **binnen** de versleutelde payload — zie `src/lib/message-envelope.ts`.
- **Verse, unieke nonce per bericht en per bestand** via `randombytes_buf` (libsodium). Nonce wordt apart naast de ciphertext opgeslagen; er wordt nooit een nonce hergebruikt.
- **Geen telefoonnummer, geen e-mail, geen commerciële tracking.** Aanmelden gebeurt passwordless via een invite-link of QR (Supabase anonymous sign-in). Er is geen koppeling aan een extern identiteits-ecosysteem.
- **Out-of-band sleutelverificatie.** Gebruikers kunnen elkaars publieke sleutel verifiëren via QR + leesbare fingerprint (`publicKeyFingerprint` in `src/lib/crypto.ts`, UI in `src/components/verify-contact-dialog.tsx` / `key-qr-code.tsx`). Geverifieerde status wordt opgeslagen in `contact_verifications`. Bij een **sleutelwijziging mid-sessie** waarschuwt de app — er is een realtime listener op `profiles.public_key`.
- **Push-meldingen bevatten nooit inhoud.** De `notify` edge function bouwt zelf een neutrale payload (`"Nieuw bericht"` of `"Nieuw bericht in <groepsnaam>"`) en heeft technisch geen toegang tot de ciphertext. De client accepteert ook alleen `{ conversation_id }` als input. Zie `supabase/functions/notify/index.ts`.
- **Row Level Security op alle gebruikerstabellen.** Gebruikers kunnen alleen gesprekken en berichten zien waar ze lid van zijn. Contact-koppelingen en invite-tokens lopen via afgeschermde server-functions (`src/lib/contacts.functions.ts`, `src/lib/recovery.functions.ts`).
- **Avatars privé.** De `avatars` storage bucket is non-public en zichtbaarheid mirrort de profielregel: alleen de eigenaar, hun contacten of leden van een gedeeld gesprek kunnen een avatar lezen (zie laatste migratie in `supabase/migrations/`).

## 2. Wat valvora **niet** beschermt — de eerlijke grenzen

- **Metadata is leesbaar voor wie service-role-toegang tot de database heeft** (de serverbeheerder van die instance, of iemand met een rechtmatig bevel richting die beheerder). Concreet zichtbaar:
  - wie lid is van welk gesprek (`conversation_members`) — dus *wie-met-wie*
  - tijdstippen van berichten en gesprekken (`messages.created_at`, `conversations.updated_at`)
  - display name, handle, publieke sleutel en fingerprint (`profiles`)
  - contactenlijst en geverifieerd-status (`contacts`, `contact_verifications`)
  - push-subscription endpoints (`push_subscriptions`)
  - groepsnamen (voor type=group conversations)
  - **aflever- en leesstatus per bericht** (`message_status`): welk bericht (group_id), welke ontvanger, welk tijdstip en welk niveau (afgeleverd of gelezen). Dit zegt iets over wie wanneer online was en wie wanneer las — bewust benoemd als uitbreiding van de metadata-grens. `delivered` wordt naast in het chatscherm ook geschreven door een globale inbox-listener en een resume-inhaalslag bij visibility/focus — nog steeds zonder berichtinhoud, nog steeds pure metadata.

  **Inhoud van berichten en bestanden is dat niet** — alleen ciphertext + nonce staat op de server.

- **Leesbevestigingen zijn uitschakelbaar en wederkerig** (`profiles.read_receipts_enabled`, standaard aan). Zet een gebruiker ze uit, dan schrijft zijn client geen `read`-status meer én verbergt hij ook de blauwe vinkjes van anderen. Het `delivered`-niveau (twee grijze vinkjes) blijft altijd actief — dat zegt iets over de techniek, niet over gedrag.


- **Geen forward secrecy.** Elke gebruiker heeft één X25519-sleutelpaar dat over de hele levensduur van het account hergebruikt wordt. Als een private key ooit lekt, is in principe alle eerdere én latere inhoud van die gebruiker leesbaar voor wie ook de ciphertext bezit. Dit is een bewuste keuze: een Signal-achtig double-ratchet protocol is niet geïmplementeerd omdat zelfgebouwde crypto op dat niveau meer risico dan winst geeft.
- **Sleutelopslag is browser-IndexedDB, geen hardware-enclave.** Zie `src/lib/local-key-store.ts`. Een browser kent geen écht veilige, niet-exporteerbare opslag voor X25519. Bij apparaat-toegang of malware op het apparaat is de private key in principe uitleesbaar door code in dezelfde origin.
- **Niet onafhankelijk geauditeerd.** De crypto-implementatie leunt op libsodium (goed), maar de manier waarop valvora die gebruikt is niet door externe cryptografen gereviewd.
- **Geen multi-device.** De private key staat alleen op het apparaat waarop hij is gegenereerd. Inloggen op een tweede apparaat zonder herstelcode = nieuw sleutelpaar = oude berichten niet leesbaar op dat tweede apparaat.
- **Geen bescherming tegen een rechtmatig bevel** richting de serverbeheerder voor de metadata die hierboven als leesbaar staat. valvora claimt dat ook niet te doen.

## 3. Account- en herstelmodel

- **Aanmelden.** Passwordless via invite-link of QR. Onder de motorkap een Supabase anonymous sign-in; identiteit = lokale private key + `auth.uid()`. Er is geen wachtwoord en geen e-mailadres om te resetten.
- **Herstelcode (optioneel).** Bij het aanmaken kan een gebruiker een herstelcode opslaan (30 base32-tekens, zes blokken van vijf). Implementatie in `src/lib/recovery.ts`:
  - De eerste 10 tekens zijn een publieke `recovery_id` (lookup-handle in de DB).
  - De laatste 20 tekens zijn het geheim. Via Argon2id (`crypto_pwhash`, ALG_ARGON2ID13, ops=3, mem=64 MB) wordt daaruit een 32-byte wrap-key afgeleid.
  - De server slaat alleen `{ ciphertext, nonce, kdf_salt, kdf_opslimit, kdf_memlimit }` op (tabel `key_recovery`). Het geheim verlaat het apparaat nooit. Er is geen server-side reset.
- **Wat zit er in de versleutelde herstel-blob.** Bewust gekozen voor "optie 3" (kortere, tijdsgebonden window, simpeler code) boven proof-of-possession + admin-minted session. De payload bevat `{ v: 1, user_id, private_key, refresh_token, access_token? }` (zie `RecoveryPayload` in `src/lib/recovery.ts`). Gevolgen, eerlijk benoemd:
  - **Herstel is tijdsgebonden.** Het werkt zolang de meegegeven `refresh_token` nog geldig is. Supabase laat refresh-tokens na een periode van inactiviteit verlopen. Wie zeer lang inactief is geweest, kan met een oude herstelcode mogelijk niet meer inloggen — de UI op `/recover` zegt dat dan ook (zie `src/routes/recover.tsx`).
  - **Een uitgelekte herstelcode geeft, naast de private key, ook tijdelijk geldige sessietokens prijs.** Behandel de code als een sleutel: bewaar hem fysiek of in een wachtwoordmanager, niet in een mailbox.
- **Wat herstel wél terugbrengt:** dezelfde identiteit (`auth.uid()` + `public_key`), contacten, verificaties, en alle berichten/bestanden die als ciphertext op de server staan.
- **Wat herstel níet terugbrengt:** berichten of bestanden die alleen lokaal op een verloren apparaat stonden (er is geen lokale geschiedenisbackup).

## 4. Self-hosting / forken

Een fork is een **gesloten eiland**: gebruikers op verschillende valvora-instances kunnen niet met elkaar chatten. Dat is bewust en past bij het "losse kring"-model.

### Fork-checklist (lees dit eerst)

Loop deze vijf punten af **vóór** je de fork live zet. Punt 1 is niet-overslaan-baar: zonder eigen backend maken jouw gebruikers accounts aan in de database van iemand anders.

1. **Eigen backend.** Maak een nieuw, leeg Supabase/Lovable Cloud-project. Overschrijf in `.env`:
   - `VITE_SUPABASE_URL` en `SUPABASE_URL` → jouw nieuwe project-URL
   - `VITE_SUPABASE_PUBLISHABLE_KEY` en `SUPABASE_PUBLISHABLE_KEY` → jouw publishable/anon-key
   - `VITE_SUPABASE_PROJECT_ID` en `SUPABASE_PROJECT_ID` → jouw project-ref

   Draai **nooit** met de originele waarden. Zie ook de "originele-instance-check" hieronder.
2. **Eigen VAPID-paar.** Genereer een vers keypair (web-push standaard, P-256). Hergebruik nooit dat van de oorspronkelijke instance. Zet als serverside secrets: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, en `VAPID_SUBJECT` als geldige URL (`mailto:jij@domein.tld` of `https://domein.tld`). De public key komt automatisch in de client via `src/lib/vapid.functions.ts`.
3. **Vereisten die anders stil falen.** Zie de detail-lijst onder deze checklist: `libsodium-wrappers-sumo` (niet de minimal build), anonymous sign-ins AAN in Supabase, alle migraties toepassen, buckets `attachments` + `avatars` privé, `notify` edge function deployen — en géén debug-/test-pushfunctie meedeployen.
4. **Branding & SEO.** Pas alle verwijzingen naar `valvora` / `valvora.nl` aan naar je eigen naam en domein: `public/manifest.webmanifest`, JSON-LD-blok in `src/routes/__root.tsx`, `public/llms.txt`, `public/robots.txt`, `public/sitemap.xml`, `public/valvora-icon.svg` en `public/valvora-og.png.asset.json`. Anders draai je onder andermans merk met duplicate content.
5. **Licentie & herkomst.** Voeg een licentiebestand toe (zie `LICENSE` in de repo) en zet bovenaan je README: "Dit is een fork van valvora; dit is niet de officiële instance." Eindgebruikers moeten weten met wiens code en instance ze praten — relevant omdat een forker `src/lib/crypto.ts` kan wijzigen.

### Detail-lijst: wat een forker moet inrichten



- **`libsodium-wrappers-sumo` is vereist**, niet `libsodium-wrappers` (de minimal build). De minimal build mist `crypto_pwhash` (Argon2id); de app compileert dan schoon maar de herstelcode crasht bij runtime. Zie `package.json` en alle imports in `src/lib/crypto.ts` / `src/lib/recovery.ts`.
- **Anonymous sign-ins moeten AAN staan** in het Supabase-project. Anders mislukt elke aanmelding direct, zonder duidelijke foutmelding voor de eindgebruiker.
- **`VAPID_SUBJECT` moet een geldige URL zijn** — `mailto:adres@domein.tld` of `https://domein.tld`. Een kaal e-mailadres laat de `notify` edge function bij boot crashen (`web-push` valideert dit strikt) en er komt dan geen enkele push aan. Default fallback in de code is `mailto:admin@example.com`; zet dit expliciet op iets correct.
- **VAPID-sleutelpaar als secrets**: `VAPID_PUBLIC_KEY` en `VAPID_PRIVATE_KEY`. De public key komt ook in de client (via `src/lib/vapid.functions.ts`). De private key blijft serverside.
- **Edge functions** die uitgerold moeten zijn: `notify` (in `supabase/functions/notify/`). Dit is bewust het enige pad dat pushes kan versturen, en alleen na server-side membership-check op `conversation_members` — er is geen ongeautoriseerd "all-subscriptions"-endpoint.
- **Storage buckets** (beide privé): `attachments` (versleutelde bestanden) en `avatars`.
- **Database**: alle migraties in `supabase/migrations/` toepassen. Dat zet onder andere op: `profiles`, `contacts`, `contact_verifications`, `conversations`, `conversation_members`, `messages`, `push_subscriptions`, `key_recovery`, `user_invites`, plus RLS-policies en de `private.shares_conversation_with()` helper waar het avatar-policy op leunt.
- **Auth providers**: alleen anonymous sign-in is nodig. Geen e-mail, geen OAuth.
- **PWA-icon en manifest** zijn cosmetisch maar zorg dat het origin (HTTPS) klopt — service worker en push-subscription weigeren anders te registreren.

## 5. Verantwoordelijkheid en scope

- valvora is gebouwd voor **besloten kringen**, niet als publieke dienst.
- Een self-hoster is voor zijn eigen instance verwerkingsverantwoordelijke onder de AVG; valvora levert geen centrale dienst en kan dat dus niet voor je zijn.
- valvora **omzeilt geen overheids- of juridische toegang tot metadata**. Voor inhoud is er niets te overleggen omdat de server die niet bezit; voor metadata (zie sectie 2) ligt dat anders.
- Gebruik valvora niet als enige communicatiekanaal voor situaties waar leven of vrijheid van afhangt. Voor dat dreigingsmodel zijn er specifiek-daarvoor-gebouwde en geauditeerde tools.

---

## Bijlage — bronverwijzingen

| Claim | Geverifieerd in |
|---|---|
| crypto_box voor berichten, crypto_secretbox voor bestanden, verse nonce per item | `src/lib/crypto.ts` |
| Envelope-veld (bestandsnaam, caption, locatie) zit binnen ciphertext | `src/lib/message-envelope.ts` |
| Private key in IndexedDB, niet op de server | `src/lib/local-key-store.ts`, `src/lib/ensure-keys.ts` |
| Push-payload bevat geen inhoud; caller-membership wordt server-side gecheckt | `supabase/functions/notify/index.ts` |
| Argon2id-KDF en samenstelling van herstel-payload | `src/lib/recovery.ts` |
| `libsodium-wrappers-sumo` is de gebruikte build | `package.json` |
| Avatar-RLS mirrort profielzichtbaarheid | laatste migratie in `supabase/migrations/` |

## Bijlage — discrepanties tussen aanname en code

Tijdens het opstellen geen discrepanties gevonden tussen wat in eerdere iteraties is gecommuniceerd en wat de code werkelijk doet. `notify` is bewust het enige pad dat pushes kan versturen, en doet dat alleen na een server-side membership-check op `conversation_members`. Er bestaat geen ongeautoriseerd "all-subscriptions"-pad.

## Telefoon-app (iOS/Android) — aanvulling

- **Zelfde versleuteling.** De telefoon-app gebruikt dezelfde primitives en hetzelfde formaat als de website (`crypto_box`, nonce per bericht), in pure JavaScript (`tweetnacl`). Een test in de repo controleert dit tegen libsodium in beide richtingen.
- **Koppelen is verhuizen.** Via Profiel → Telefoon koppelen gaan je privésleutel en je aanmelding versleuteld naar de telefoon; de server slaat alleen die versleutelde overdracht op, maximaal 5 minuten, en geeft hem één keer uit. Daarna is de website op dat apparaat uitgelogd. Er is nog steeds geen multi-device.
- **Opslag op de telefoon.** Sleutel en sessie staan in de Keychain (iOS) of Keystore (Android), niet in een back-up naar een ander toestel. Uitloggen op de telefoon wist de sleutel; zonder herstelcode is het account dan weg.
- **Wie de koppelcode scant, bepaalt waar het account heen gaat.** Koppel alleen een code van je eigen telefoon: wie jou een vreemde koppelcode laat invoeren, krijgt je account.
- **Nieuwe metadata op de server:** het bestaan en tijdstip van een koppelpoging (`device_links`), en dat een toestel op zijn eigen deurbelkanaal luistert (verbonden of niet). Geen inhoud, geen sleutel.
- **Meldingen op de telefoon zijn lokaal.** Bij een nieuw bericht stuurt de database een leeg signaal ("er is iets") naar een privékanaal dat alleen de ontvanger kan beluisteren. De telefoon haalt daarna zelf de gesprekkenlijst op en toont zelf een melding met dezelfde neutrale tekst als de website (`"Nieuw bericht"` of `"Nieuw bericht in <groepsnaam>"`): nooit afzender of inhoud. Dit werkt alleen terwijl de app open is of net is weggelegd. **Met de app gesloten komt er geen melding**: remote push naar de telefoon-app is niet gebouwd, omdat niet bevestigd is dat het platform dat ondersteunt. Er worden geen device-tokens opgeslagen en er is geen Apple-, Google- of Expo-pushdienst bij betrokken.
- **Een bericht vanaf de telefoon** roept, net als de website, `notify` aan; ontvangers op de website krijgen dus de bestaande inhoudsloze web push.
- **Waarom verhuizen en geen tweede apparaat.** Een tweede, eigen sessie voor de telefoon naast de website vraagt dat de server een sessie voor een bestaand account aanmaakt. Dat is op dit platform geblokkeerd en kon dus niet bewezen worden; daarom draagt de website de bestaande sessie over en logt zichzelf uit.
- **Forken:** de telefoon-app heeft, net als de website, een eigen backend nodig; de fork-guard beschermt alleen de website.

Details: `docs/PROJECT_REFERENCE.md`.
