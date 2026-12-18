# valvora — projectreferentie

Lees dit vóór elke wijziging aan architectuur, datamodel, rechten/RLS, functies, secrets of security, en werk het in dezelfde wijziging bij. Het beveiligingsmodel zelf (wat wel en niet beschermd is) staat in `SECURITY.md`.

## Onderdelen

| Onderdeel | Waar | Rol |
| --- | --- | --- |
| Website / PWA | `src/` (TanStack Start) | Alle functies. Privésleutel in IndexedDB. Praat direct met de database onder RLS, plus server functions in `src/lib/*.functions.ts`. |
| Telefoon-app | `expo/` (Expo, iOS + Android) | v1: koppelen, gesprekkenlijst, tekst lezen en sturen, uitloggen. Privésleutel en sessie in Keychain/Keystore (`expo-secure-store`). |
| Telefoon-API | `src/routes/api/public/*` | De enige weg van de telefoon naar data. Getypeerde operaties; `expo/lib/api.gen.ts` en `api-contract.json` worden gegenereerd (`bun run gen:api`), nooit met de hand bewerken. |
| Push (web) | `supabase/functions/notify` | Enige push-pad. Inhoudsloos ("Nieuw bericht"). Controleert JWT en lidmaatschap. Bereikt alleen websites/PWA's, geen telefoon-apps. |
| Deurbel (telefoon) | trigger `messages_ring_doorbell` + `expo/components/MessageAlerts.tsx` | Leeg signaal op een privékanaal per gebruiker; de telefoon haalt daarna zelf op wat er veranderd is en toont zelf een lokale, inhoudsloze melding. |

## Identiteit en sessies

- Accounts zijn anonieme aanmeldingen via een uitnodiging. Geen e-mail, geen wachtwoord.
- Identiteit = sessie op het apparaat + privésleutel op het apparaat. Er is geen multi-device.
- **Telefoon koppelen is verhuizen, niet toevoegen.** De website draagt sleutel én sessie over; daarna is de website op dat apparaat uitgelogd. Een tweede, eigen sessie voor de telefoon is onderzocht en niet gebouwd: sessies aanmaken met de serversleutel is op dit platform geblokkeerd.
- De telefoon genereert nooit een sleutelpaar voor een account en schrijft nooit `profiles.public_key`. Wijkt de sleutel op de telefoon af van de gepubliceerde sleutel, dan staat versturen uit.

## Sessie vernieuwen op de telefoon (gerepareerd 18 dec 2026, app 1.2.1)

- Oorzaak van de fout in 1.0 t/m 1.2.0: de API-client vraagt voor élke aanroep een token aan `expo/lib/session.ts`, ook voor de vernieuwingsaanroep zelf. Bij een verlopen token wachtte die aanroep daardoor op de vernieuwing waar hij zelf deel van was; hij werd nooit verstuurd en niets liep ooit af (lege laadbalkjes, geen foutmelding, refresh-token ongebruikt).
- Nu: de vernieuwingsaanroep gaat zonder token de deur uit, gelijktijdige aanroepen delen één vernieuwing, en na 20 seconden zonder antwoord faalt de aanroep (`SessionUnreachableError`) in plaats van te blijven hangen. Vernieuwen gebeurt bij de eerstvolgende aanroep na verlopen; er is geen achtergrondproces nodig.
- 401 van `refreshSession` = sessie voorbij: status `ended`, scherm `expo/components/SessionEnded.tsx` (herstelcode, opnieuw proberen, uitloggen). **De privésleutel wordt daarbij niet gewist**; dat gebeurt alleen bij uitloggen. Een herstelcode van een ander account wordt op dat scherm geweigerd.
- Eerste keer laden van een scherm heeft een limiet van 20 seconden (`expo/lib/deadline.ts`); daarna toont het scherm een melding met "Opnieuw proberen".
- Tests: `expo/lib/session.test.ts` (echte API-client, alleen netwerk en toestelmodules vervangen). Dezelfde test tegen de 1.0-code blijft hangen.
- Geïnstalleerde testbuilds ("Try on Android") praten met de preview-server, niet met de gepubliceerde site. De wijzigingen aan operaties sinds 1.0 zijn alleen toevoegingen (extra uitvoervelden, optionele invoervelden).

## Koppelen (telefoon ⇄ website)

1. Telefoon maakt een wegwerp-sleutelpaar en een willekeurig id van 128 bits (systeem-RNG) en toont `valvora-link:1:<id>:<publieke sleutel>` als QR en als tekst.
2. Website (Profiel → Telefoon koppelen, `src/lib/device-link.ts`) versleutelt `{ user_id, private_key, refresh_token, access_token }` met `crypto_box` naar die sleutel en schrijft alleen de ciphertext in `device_links`.
3. Telefoon haalt de rij op via `claimDeviceLink`, ontsleutelt en bewaart alles in de beveiligde opslag.
4. Website ziet `claimed_at`, logt lokaal uit (sessie wordt niet ingetrokken).

De server ziet de sleutel en de tokens nooit in leesbare vorm. Niets uit dit pad wordt gelogd.

## Telefoon-API: operaties

Alle operaties verifiëren de bearer met `auth.getClaims()` (`src/lib/supabase-auth-api.server.ts`) en draaien als de aanroeper, dus onder RLS. Geen service role voor leeswerk.

| Operatie | Auth | Controle |
| --- | --- | --- |
| `getMe`, `listConversations`, `listMessages` | bearer | RLS; `listMessages` filtert op `recipient_id = aanroeper` |
| `sendMessage` | bearer | aanroeper is lid, elke ontvanger is lid, geen dubbele ontvangers; `sender_id` komt uit het token; type altijd `text`; roept daarna `notify` aan als de aanroeper |
| `markStatus` | bearer | RLS (alleen voor ontvangen berichten); leesbevestigingen-schakelaar wordt server-side toegepast |
| `claimDeviceLink` | **geen** | Bewust publiek: een telefoon die gekoppeld wordt heeft nog geen sessie. Eigen controle: eenmalige atomische claim in de database (`claim_device_link`), id van 128 bits, 5 minuten geldig, rij wordt bij ophalen leeggemaakt, bevat alleen ciphertext. |
| `refreshSession` | **geen** | Bewust publiek: het toegangstoken is dan meestal verlopen. Het refresh-token in de body is het bewijs; de auth-server verifieert en roteert het. Antwoordt alleen 401 als de aanmelddienst het token of de sessie zelf afwijst (`refresh_token_not_found`, `refresh_token_already_used`, `session_not_found`, `session_expired`, `user_not_found`, `user_banned`); elk ander falen is 503, zodat een storing of configuratiefout nooit als "sessie weg" bij de telefoon aankomt. |

## Datamodel (toevoegingen voor de telefoon)

- `device_links` (id, owner_id, ciphertext, nonce, sender_public_key, created_at, expires_at, claimed_at)
  - RLS: eigenaar mag aanmaken, verwijderen en de metadata lezen. Kolomrechten: `ciphertext`, `nonce` en `sender_public_key` zijn voor niemand terug te lezen; geen UPDATE.
  - Trigger `device_links_set_expiry` zet `expires_at` altijd server-side op 5 minuten.
  - `claim_device_link(_id)`: SECURITY DEFINER, alleen uitvoerbaar door `service_role` (EXECUTE ingetrokken voor PUBLIC, anon, authenticated; controleert `auth.role()`). Ruimt rijen ouder dan een uur op.
- Deurbel voor nieuwe berichten:
  - Functie `ring_message_doorbell()` (SECURITY DEFINER, `search_path = ''`, EXECUTE ingetrokken voor PUBLIC, anon, authenticated) en trigger `messages_ring_doorbell` (AFTER INSERT op `messages`). Stuurt via `realtime.send` een lege payload, event `messages_changed`, naar het privékanaal `user:<recipient_id>`. Alleen als de ontvanger iemand anders is dan de afzender. Een mislukt signaal blokkeert het opslaan van het bericht niet.
  - Policy `users read own doorbell topic` op `realtime.messages` (SELECT, `TO authenticated`): alleen het eigen kanaal `user:<auth.uid()>`. Dit is de enige policy in het `realtime`-schema; de bestaande openbare kanalen van de website (`postgres_changes`) zijn er niet door geraakt.
  - Het signaal bevat geen gesprek, afzender of inhoud. De telefoon vraagt na elk signaal `listConversations` op.
- Geen bestaande tabel, kolom of policy is gewijzigd.

## Meldingen: stand van zaken

| Waar | Wat | Status |
| --- | --- | --- |
| Website / PWA | Web push via `notify`, ook met de site gesloten | Werkt (ongewijzigd) |
| Telefoon, app open of net weggelegd | Lokale melding door de telefoon zelf na een deurbelsignaal. Tekst gelijk aan de website: "Nieuw bericht" of "Nieuw bericht in <groepsnaam>". Geen melding voor het gesprek dat open op het scherm staat; één melding per gesprek. Toestemming wordt één keer gevraagd, direct na het koppelen. | Gebouwd; signaal en rechten live getest, de melding zelf niet op een toestel getest |
| Telefoon, app gesloten | Remote push (APNs/FCM/Expo push) | **Niet gebouwd.** De Lovable-documentatie bevestigt alleen geplande/lokale meldingen voor telefoon-apps, geen remote push. Er is daarom geen tabel voor device-tokens en `notify` stuurt niets naar telefoons. |

Hoe lang "net weggelegd" duurt bepaalt het besturingssysteem: het pauzeert de verbinding van een app op de achtergrond na korte tijd (seconden tot enkele minuten). Daarna komt er pas weer een melding als de app geopend wordt.

## Crypto

- Website: `libsodium-wrappers-sumo` (`src/lib/crypto.ts`). Telefoon: `tweetnacl` + `@noble/hashes` (`expo/lib/crypto-core.ts`), omdat de telefoon geen WebAssembly heeft.
- Zelfde primitives en formaat: `crypto_box` voor berichten, base64 (standaard, met padding), nonce van 24 bytes per rij in een eigen kolom, v1-envelope, één rij per lid.
- `expo/lib/crypto-core.test.ts` bewijst de compatibiliteit tegen libsodium in beide richtingen (`bun test` in `expo/`). Laat die test staan en draai hem bij elke cryptowijziging.

## Secrets

Alleen server-side: `SUPABASE_SERVICE_ROLE_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_PUBLIC_KEY`, `VAPID_SUBJECT`. De telefoon-app bevat geen geheimen.

## Bekende grenzen (telefoon, v1.2.0)

- Meldingen op de telefoon alleen terwijl de app open is of net is weggelegd (zie "Meldingen: stand van zaken"); geen melding met de app gesloten. Daarnaast ververst de app terwijl hij open is (lijst elke 8 s, gesprek elke 4 s) en bij elk deurbelsignaal.
- Een account staat op één apparaat tegelijk (verhuizen); geen tweede apparaat.
- Een verwijderd bericht verdwijnt bij een ander pas als die het gesprek opnieuw opent (er is geen signaal voor verwijderen; de website luistert er ook niet naar).
- Een antwoord toont het aangehaalde bericht alleen als dat op dit toestel te ontsleutelen is; anders "Antwoord op een eerder bericht".
- Een uitnodigingslink opent de website, niet de app: in de app plak je de link (Koppel deze telefoon → Ik heb een uitnodiging).
- Ongelezen-status staat alleen op het toestel, net als op de website.
- Een bearer die niet de vorm van een token heeft geeft 500 in plaats van 401 (afgewezen, geen data).
- De fork-guard geldt alleen voor de website; de telefoon-app gebruikt hem niet.
- Quick view praat met de laatst opgeslagen versie van de server, niet met ongesavede wijzigingen; nieuwe operaties test je daar pas na opslaan, of met de API-aanroepen omgeleid naar de dev-server.

## Telefoon-app v1.1 (functiepariteit) — stand per 17 dec 2026

Gebouwd, server-side getest, en in v1.2.0 scherm voor scherm doorlopen in Quick view (zie "Telefoon-app v1.2").

Nieuwe operaties (allemaal bearer + RLS als aanroeper, tenzij genoemd):

| Operatie | Controle |
| --- | --- |
| `updateProfile`, `createAvatarUpload`, `setAvatar`, `removeAvatar` | Alleen eigen rij / eigen map `avatars/<user id>/avatar-<tijd>.jpg`; pad wordt uit het token opgebouwd. `public_key` is niet te schrijven. |
| `getRecoveryStatus`, `saveRecovery`, `disableRecovery` | Eigen rij in `key_recovery`; `owner_id` uit het token. |
| `lookupRecovery` | **Geen auth**, bewust: gelijk aan de website (`fetchRecoveryByLookup`). Geeft alleen ciphertext voor een `recovery_id` van 10 willekeurige tekens; één neutraal antwoord bij niet gevonden. Service role alleen voor deze ene lookup. |
| `getInvite`, `rotateInvite` | Alleen de eigen uitnodiging; schrijven via service role na tokencontrole (tabel staat geen gebruikers-writes toe). |
| `listContacts`, `addContact`, `verifyContact`, `clearVerification`, `lookupContactKey` | Lezen onder RLS. `addContact` (invite of handle) geeft één uniforme responsvorm; wederzijdse contactrijen via service role na tokencontrole. Verifiëren wordt op de telefoon beslist; de server controleert alleen dat de gescande sleutel de gepubliceerde is. |
| `createConversation` | Elke deelnemer moet een eigen contact zijn (gelezen onder RLS); aanmaken via service role, zoals de website. |
| `renameConversation`, `addMembers`, `removeMember` | Onder RLS: leden hernoemen; alleen de maker voegt toe of verwijdert anderen; iedereen kan zichzelf verwijderen. |
| `createAttachmentUpload`, `getAttachmentUrl` | Ondertekende links, gemaakt als aanroeper; storage-RLS laat alleen leden toe in `attachments/<conversation id>/<uuid>.enc`. |
| `listStatuses` | Onder RLS (leden). |
| `sendMessage` (uitgebreid, optionele velden) | `type`, `attachmentPath` (moet in de map van dit gesprek staan), `replyToMessageId` (moet een voor de aanroeper leesbaar bericht van dit gesprek zijn). |

Datamodel: één nieuwe policy, `creator removes group members` (DELETE op `conversation_members`, `TO authenticated`, alleen de maker van een groep). Verder niets gewijzigd.

Crypto op de telefoon (`expo/lib/crypto-core.ts`): herstelcode met Argon2id uit `@noble/hashes` (zelfde parameters als libsodium `crypto_pwhash`, opslimit 3, memlimit 64 MB), bestanden met `nacl.secretbox`, volledige v1-envelope, verificatie-QR `{"v":1,"uid","pk"}`. Tests in `expo/lib/crypto-core.test.ts` draaien tegen de modules van de website zelf.

## Telefoon-app v1.2 (volledige pariteit) — stand per 17 dec 2026

App-versie 1.2.0, Android `versionCode` 4. Geen databasewijziging: de bestaande policies dekken alles (`senders delete own messages`, `members delete own attachments`, `users update own profile`).

Nieuwe operaties:

| Operatie | Controle |
| --- | --- |
| `deleteMessage` (`DELETE /conversations/$id/messages`) | Bearer + RLS als aanroeper. Verwijdert alle rijen van één `group_id` waar `sender_id` de aanroeper is (expliciet filter én policy), plus het bijbehorende bestand in `attachments` (alleen de uploader mag dat). Getest: geen token 401, verzonnen token 401, buitenstaander 404, ander lid 404 en het bericht blijft; afzender 200; bestand daarna 404. |
| `publishKey` (`PUT /me/key`) | Bearer + RLS. Vult `public_key` en `key_fingerprint` van de eigen rij **alleen als `public_key` leeg is** (`.is("public_key", null)`); anders 409. Getest: geen token 401, account met sleutel 409 en sleutel ongewijzigd, misvormde sleutel 400. |

Zonder nieuwe operatie, met bestaande:

- **Document versturen/openen**: zelfde pad en envelope als de website (`type: "file"`, `crypto_secretbox`, max 20 MB). Openen: ontsleutelen, tijdelijk in de privé-cache (`valvora-open/`), deelvenster, daarna verwijderd. Bestandsnaam van de afzender wordt opgeschoond voordat hij als bestandsnaam dient.
- **Locatie versturen**: `expo-location`, één keer lezen, zes decimalen en hele meters, envelope `type: "location"`. Geen achtergrondlocatie (plugin-opties staan uit).
- **Doorsturen**: nieuwe envelope met `fwd: true`; een bestand wordt gedownload, ontsleuteld, met een nieuwe sleutel versleuteld en in de map van het doelgesprek gezet, zoals `forwardTo` op de website.
- **Nieuw account** (`expo/lib/signup.ts`): `signInAnonymously` met een eigen client die niets bewaart → `addContact` met de uitnodiging (ongeldig: account wordt niet bewaard) → `publishKey` → `updateProfile` (naam) → opslaan in de Keychain/Keystore. Een herhaalde poging na een netwerkfout gaat verder met hetzelfde account en dezelfde sleutel.

Gerepareerd tijdens het doorlopen: `parseInvite` pakte het eerste id in de tekst in plaats van de `code`-parameter, waardoor een link op een adres dat zelf een id bevat (zoals een preview-adres) werd afgewezen.

Nieuwe native onderdelen (dus een nieuwe build nodig): `expo-document-picker`, `expo-location`, `expo-sharing`.

## Herstelcode: voorgestelde verbetering (nog niet gebouwd)

Probleem: de versleutelde kopie bevat het refresh-token van het moment van aanmaken. De aanmelddienst vervangt dat token bij elke vernieuwing (ongeveer elk uur gebruik). Nagemeten op 17 dec 2026 tegen de eigen backend, via `refreshSession`: het token van één vernieuwing terug werkt nog (200), het token van twee vernieuwingen terug niet meer (401), en het apparaat zelf blijft daarna gewoon aangemeld (200). Een code geeft dus na de tweede vernieuwing, één tot twee uur gebruik na het aanmaken, geen toegang meer. De sleutel in de kopie blijft wel te openen.

Veiligste kleine stap (A): de kopie na elke vernieuwing automatisch opnieuw verzegelen.
- Bij het maken van de code de afgeleide wrap-key (32 bytes, uitkomst van Argon2id) bewaren naast de privésleutel: Keychain/Keystore op de telefoon, IndexedDB op de website. Geen extra blootstelling: wie daar bij kan, heeft de privésleutel al.
- Na elke geslaagde vernieuwing: payload met het nieuwe refresh-token opnieuw versleutelen (nieuwe nonce, zelfde salt en wrap-key) en opslaan met `saveRecovery`. Geen Argon2 nodig, dus direct.
- Website: de `TOKEN_REFRESHED`-afhandeling die bij "optie 3" is weggehaald komt terug, nu met deze herverzegeling; de tekst "de code is tijdsgebonden" kan weg.
- Server: één schrijfactie per actief apparaat per uur op `key_recovery`; `updated_at` wordt een activiteitssignaal (de aanmelddienst ziet die activiteit al).
- Blijft over: de code werkt zolang het laatst opgeslagen token nog bruikbaar is. Na herstel op een nieuw apparaat delen oud en nieuw apparaat één sessie; wie het eerst twee keer vernieuwt, zet de ander buiten. Voor "telefoon kwijt of stuk" is dat goed genoeg; het is geen tweede apparaat. Hoe lang een token bruikbaar blijft op een apparaat dat uit staat, is niet nagemeten.

Duurzame oplossing (B): de kopie bevat alleen de privésleutel, en de server geeft een nieuwe sessie af na bewijs van bezit van die sleutel. Dat vraagt door de server aangemaakte sessies voor bestaande accounts: hetzelfde bouwblok als een tweede apparaat (zie hieronder), en dus dezelfde voorwaarden.

## Tweede apparaat: waarom niet gebouwd

Nodig, en nu afwezig:
1. Een aanmeldgegeven per account waarmee de server een extra sessie kan afgeven. Anonieme accounts hebben er geen; een verborgen adres (`<willekeurig>@device.invalid`) maakt het account blijvend niet-anoniem. Dat is voor bestaande accounts niet terug te draaien.
2. Een lijst van apparaten met uitloggen op afstand, anders blijft een verloren apparaat voor altijd aangemeld mét sleutel.
3. Uitloggen op de website alleen voor dat apparaat (nu: alle sessies), en herstel dat niet op één sessie leunt (zie B hierboven).
4. Een test met twee echte apparaten.
Zonder 1–3 samen is het niet veilig; 1 alleen bouwen levert een account op dat niet meer te beperken is. Remote push is ook niet gebouwd.
