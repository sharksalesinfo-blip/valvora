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
| `refreshSession` | **geen** | Bewust publiek: het toegangstoken is dan meestal verlopen. Het refresh-token in de body is het bewijs; de auth-server verifieert en roteert het. |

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

## Bekende grenzen (telefoon v1)

- Meldingen op de telefoon alleen terwijl de app open is of net is weggelegd (zie "Meldingen: stand van zaken"); geen melding met de app gesloten. Daarnaast ververst de app terwijl hij open is (lijst elke 8 s, gesprek elke 4 s) en bij elk deurbelsignaal.
- Afbeeldingen, bestanden en locaties tonen alleen een verwijzing naar de website.
- Gesprekken starten, contacten, verificatie-QR en herstelcode zitten alleen in de website.
- Ongelezen-status staat alleen op het toestel, net als op de website.
- Een bearer die niet de vorm van een token heeft geeft 500 in plaats van 401 (afgewezen, geen data).
- De fork-guard geldt alleen voor de website; de telefoon-app gebruikt hem niet.

## Telefoon-app v1.1 (functiepariteit) — stand per 17 dec 2026

Vervangt "Bekende grenzen (telefoon v1)" waar het hieronder anders staat. Gebouwd en server-side getest; de nieuwe schermen zijn nog **niet** in Quick view of op een toestel doorlopen.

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

Niet gebouwd: tweede apparaat naast de website (punt 8), documenten openen/versturen, locatie versturen, doorsturen, bericht verwijderen, een nieuw account aanmaken op de telefoon, remote push.
