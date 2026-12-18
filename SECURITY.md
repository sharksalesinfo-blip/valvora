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

- **Aanmelden.** Passwordless via invite-link of QR, op de website of in de telefoon-app. Onder de motorkap een Supabase anonymous sign-in; identiteit = lokale private key + `auth.uid()`. Er is geen wachtwoord en geen e-mailadres om te resetten.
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

## Telefoon-app (iOS/Android) — stand per 17 dec 2026 (app-versie 1.2.0)

De telefoon-app kan alles wat de website kan; na het verhuizen van een account, of na het aanmaken van een account op de telefoon, is de website niet meer nodig. Hieronder wat dat voor de beveiliging betekent.

**Versleuteling: hetzelfde formaat, geen nieuwe crypto**

- Berichten: `crypto_box` (X25519 + XSalsa20-Poly1305) met een nieuwe nonce per ontvanger-rij; bestanden en foto's: `crypto_secretbox` met een nieuwe sleutel en nonce per bestand, de sleutel reist in de versleutelde envelope; herstelcode: Argon2id (ops 3, 64 MB) + `crypto_secretbox`. Op de telefoon in pure JavaScript (`tweetnacl`, `@noble/hashes`), omdat WebAssembly daar ontbreekt.
- Tests in de repo (`expo/lib/crypto-core.test.ts`, 18 stuks) draaien de telefooncode tegen de modules van de website zelf, in beide richtingen: berichten, bestanden, envelopes (tekst, foto, document, locatie, doorgestuurd), herstelcode, verificatie-QR en uitnodigingslink.
- De telefoon schrijft de publieke sleutel van een account alleen als die nog leeg is (`publishKey`); een bestaand account houdt altijd zijn sleutel. Klopt de sleutel op de telefoon niet meer met de gepubliceerde, dan staat versturen uit.

**Hoe een account op de telefoon komt**

- **Verhuizen** (Profiel → Telefoon koppelen op de website): privésleutel en aanmelding gaan versleuteld naar de telefoon; de server bewaart alleen die versleutelde overdracht, maximaal 5 minuten, en geeft hem één keer uit. Daarna is de website op dat apparaat uitgelogd. Wie de koppelcode scant, bepaalt waar het account heen gaat: koppel alleen een code van je eigen telefoon. De website meldt zich daarbij niet af bij de server (dat zou de aanmelding van de telefoon beëindigen) maar verwijdert alleen zijn eigen opgeslagen sessie. Gevolg: de sessie is na het verhuizen niet ingetrokken; wie vóór het verhuizen al een kopie van de sessie uit die browser had, heeft die nog tot de telefoon twee keer heeft vernieuwd.
- **Opnieuw koppelen** (telefoon heeft de sleutel nog, maar de aanmelding is weg): alleen de aanmelding gaat versleuteld van een nog aangemelde browser naar de telefoon; de sleutel verlaat die browser niet. De telefoon neemt alleen een aanmelding van hetzelfde account aan en vervangt zijn opgeslagen sleutel nooit. De website maakt voor een account met een gepubliceerde sleutel geen nieuw sleutelpaar meer.
- **Herstelcode**: zelfde code en zelfde versleutelde kopie als de website. De code verlaat de telefoon niet; alleen de eerste tien tekens gaan naar de server om de kopie te vinden.
- **Nieuw account met een uitnodiging**: een anonieme aanmelding rechtstreeks bij de aanmelddienst, een sleutelpaar dat op de telefoon wordt gemaakt, en de uitnodiger als eerste contact. Zonder geldige uitnodiging wordt het account niet bewaard (er blijft dan, net als op de website, een leeg anoniem account achter op de server).
- Er is **geen tweede apparaat**: een account staat op één apparaat tegelijk. Zie "Niet gebouwd".

**Opslag op de telefoon**

- Sleutel en sessie staan in de Keychain (iOS) of Keystore (Android), alleen op dit toestel. Uitloggen wist de sleutel; zonder werkende herstelcode is het account dan weg. Wijst de server de aanmelding van de telefoon af (sessie voorbij), dan blijft de sleutel in de Keychain/Keystore staan en toont de app een scherm met herstelcode, opnieuw proberen of uitloggen; alleen uitloggen wist de sleutel (sinds app 1.2.1; eerder wiste de app de sleutel bij zo'n afwijzing). De sleutel staat dus langer op het toestel dan de sessie leeft; de bescherming daarvan is de toestelvergrendeling.
- Ontsleutelde foto's staan alleen in het geheugen. Een **document dat je opent** wordt ontsleuteld in de privé-cache van de app gezet, aan het deelvenster van de telefoon gegeven en daarna weer verwijderd. De app die je in dat venster kiest krijgt het document onversleuteld en kan het bewaren; dat valt buiten valvora.
- Een foto die je verstuurt wordt eerst verkleind en opnieuw als JPEG opgeslagen; daarbij vervallen locatie- en cameragegevens uit het origineel. Een document gaat ongewijzigd, dus met alles wat erin zit.

**Toestemmingen, en wanneer ze gebruikt worden**

- Camera: een foto maken, of een code scannen. Foto's: er één kiezen. Locatie: één keer lezen op het moment dat je "Mijn locatie" kiest; niet op de achtergrond. Meldingen: lokale melding bij een nieuw bericht.
- "Open in kaart" bij een ontvangen locatie geeft de coördinaten aan de kaart-app van de telefoon.

**Server: wat de telefoon mag**

- Alle gegevens lopen via getypeerde operaties onder `/api/public/`. Elke operatie controleert het token bij de aanmelddienst en werkt als die gebruiker onder RLS. Drie operaties werken bewust zonder token, elk met een eigen controle: `claimDeviceLink` (128-bit id, 5 minuten, één keer, alleen ciphertext), `lookupRecovery` (alleen ciphertext, neutraal antwoord) en `refreshSession` (het refresh-token is het bewijs; de aanmelddienst controleert het).
- Bedrag-achtige gegevens bestaan hier niet; afzender, eigenaar en paden komen uit het token of de database, nooit uit de request.
- **Bericht verwijderen** (`deleteMessage`): alleen de afzender, alleen in een gesprek waar die nog lid van is; verwijdert de kopie van elke ontvanger en het versleutelde bestand in de opslag. Live getest: zonder token 401, buitenstaander en ander lid 404 en het bericht staat er nog. Wat een ontvanger al op het scherm of in een andere app had, haalt dit niet terug; de afleverstatus-rijen van het bericht blijven als metadata staan.
- **Doorsturen**: de inhoud wordt opnieuw versleuteld voor de leden van het andere gesprek; een bestand krijgt een nieuwe sleutel en een eigen kopie in de map van dat gesprek. Dat een bericht is doorgestuurd staat ín de versleutelde envelope; de server ziet het niet.

**Metadata die de telefoon toevoegt**

- Het bestaan en tijdstip van een koppelpoging (`device_links`), en dat een toestel op zijn eigen deurbelkanaal luistert. Geen inhoud, geen sleutel.
- Verder dezelfde metadata als de website (sectie 2): wie met wie, wanneer, berichttype (`text`/`image`/`file`/`location`), grootte van ciphertext en afleverstatus.

**Meldingen**

- Lokaal: bij een nieuw bericht stuurt de database een leeg signaal naar een privékanaal dat alleen de ontvanger kan beluisteren; de telefoon toont dan zelf een melding met `"Nieuw bericht"` of `"Nieuw bericht in <groepsnaam>"`, nooit afzender of inhoud. Dit werkt alleen terwijl de app open is of net is weggelegd.
- **Met de app gesloten komt er geen melding.** Remote push naar de telefoon-app is niet gebouwd; er worden geen device-tokens opgeslagen en er is geen Apple-, Google- of Expo-pushdienst bij betrokken.
- Een bericht vanaf de telefoon roept, net als de website, `notify` aan; ontvangers op de website krijgen de bestaande inhoudsloze web push.

**Herstelcode: bekende zwakte (ongewijzigd, geldt ook voor de website)**

- De versleutelde kopie bevat de aanmelding van het moment waarop de code is gemaakt. De sessie vernieuwt zich ongeveer elk uur dat de app gebruikt wordt. Nagemeten: na één vernieuwing werkt de aanmelding uit de kopie nog, na de tweede niet meer. Een code is daardoor alleen betrouwbaar in de eerste één tot twee uur gebruik nadat hij is gemaakt. De sleutel in de kopie blijft wel goed, maar zonder geldige aanmelding kom je niet meer bij het account. Een mislukte poging met een oude code logt het apparaat dat nog werkt niet uit.
- Dit is nog niet opgelost. De voorgestelde aanpak staat in `docs/PROJECT_REFERENCE.md` onder "Herstelcode: voorgestelde verbetering".

**Niet gebouwd**

- **Tweede apparaat naast de website.** Daarvoor moet de server een extra sessie voor een bestaand account aanmaken. Anonieme accounts hebben geen aanmeldgegeven waarmee dat kan; het vraagt een verborgen aanmeldgegeven per account (waardoor het account blijvend niet meer anoniem is), een overzicht van apparaten met uitloggen op afstand, en aanpassingen aan uitloggen en herstel op de website, die nu van één sessie uitgaan. Zonder die onderdelen is een tweede apparaat niet veilig; daarom blijft het bij verhuizen.
- Remote push met de app gesloten (zie Meldingen).

**Niet getest**

- Alles is doorlopen in Quick view (een web-weergave van de app) en tegen de server. Niet op een toestel getest in versie 1.2.0: camera en scannen, het deelvenster (uitnodiging delen, document openen), documenten kiezen, de locatievraag, en hoe lang de herstelcode-berekening op een telefoon duurt.

**Forken:** de telefoon-app heeft, net als de website, een eigen backend nodig; de fork-guard beschermt alleen de website.

Details: `docs/PROJECT_REFERENCE.md`.

## Melden, blokkeren, account verwijderen en gebruiksregels (telefoon-app 1.2.1, 18 dec 2026)

Toegevoegd omdat beide app-winkels dit eisen voor apps waarin mensen elkaar inhoud sturen.

- **Melden.** Een melding bevat wie meldt, wie gemeld wordt, het gesprek, welk bericht (alleen het nummer), een reden en een eigen toelichting. **Nooit de inhoud van een bericht**: de server kan die niet lezen en de app stuurt hem niet mee. De beheerder kan dus alleen afgaan op de toelichting, en als maatregel een account verwijderen. Meldingen zijn vanuit de app voor niemand terug te lezen, ook niet voor de melder.
- **Blokkeren** is eenzijdig en privé: alleen de blokkeerder kan zijn blokkades zien. De server laat berichten van een geblokkeerde weg uit wat de blokkeerder ophaalt en verbergt het 1-op-1-gesprek. Het is een filter aan de ontvangende kant: de geblokkeerde kan nog versturen, en die versleutelde berichten blijven op de server staan. De website past dit filter niet toe.
- **Nieuwe metadata:** wie wie heeft geblokkeerd, en de meldingen. Beide zijn leesbaar voor de beheerder van de server.
- **Account verwijderen** (Profiel, onderaan) wist het account en alles wat eraan hangt van de server, inclusief de kopieën van zijn berichten bij anderen en de versleutelde bestanden. Het account-id komt uit het token; alleen het eigen account kan worden verwijderd. Wat een ander al op zijn scherm of in een andere app had, haalt dit niet terug. Meldingen over of door het account blijven zonder verwijzing staan.
- **Gebruiksregels** worden één keer per account per toestel geaccepteerd; die keuze staat alleen op het toestel.
- **Privacyverklaring:** `https://valvora.nl/privacy`; gebruiksregels: `https://valvora.nl/terms`.
- **Niet getest op een toestel:** de nieuwe schermen, het nieuwe icoon, het opstartscherm en het meldingsicoon.
