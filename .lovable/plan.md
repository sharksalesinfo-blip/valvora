# Native phone app (iOS + Android) for valvora — v1

## Goal
A minimal phone app beside the website, on the same backend, the same accounts and the same tables: link an existing account, see the conversation list with unread badges, open a conversation, read and send end-to-end encrypted text, and get content-free notifications.

## One finding that changes point 1 of the scope
The website has no email or password: every account is an anonymous sign-in created through an invite (`src/routes/join.tsx`), and identity is "session on this device + private key on this device". There is therefore nothing to type in on a phone. "Sign in with an existing account" has to become "link this phone to my account", and that one step also solves point B (getting the key onto the phone). See B below; it holds the one decision I need from you.

## What gets built

```text
expo/  (new phone app)                 existing website + backend
  Link screen ── pairing ───────────►  Profile → "Link a phone"
  Conversations ─┐
  Chat ──────────┼─ typed API calls ►  src/routes/api/public/*  ─► same tables, RLS as the caller
  Crypto (JS) ───┘
  Doorbell (realtime, no data) ◄─────  trigger on messages
  Push token ───────────────────────►  notify function (neutral payload)
```

1. Phone app scaffolded under `expo/`, screens in Dutch like the website: Link, Conversations, Chat, and a Log out button.
2. Conversation list: direct and group chats, name, time of last message, unread dot. Unread stays device-local (last-read timestamp per conversation on the phone), exactly as the website does it on purpose, so the server learns nothing new.
3. Chat: load messages addressed to me, decrypt on the phone, send text. Images, files and locations show a neutral placeholder ("Open on the website").
4. Delivered/read: the phone writes `delivered` and `read` for incoming messages (respecting the read-receipts switch), so senders on the website do not see messages stuck on one tick. Showing ticks on the phone is not in v1.
5. Content-free notifications (see C).

## A. Crypto — same primitives, confirmed byte-identical
- The phone uses `tweetnacl` (pure JavaScript, no WebAssembly, no native code, so it also runs in the preview): `nacl.box` for messages, `nacl.secretbox` kept ready for files later.
- I tested this against the project's own `libsodium-wrappers-sumo` in this session, with the same key, nonce and a v1 envelope containing non-ASCII text:
  - `nacl.box` output equals `crypto_box_easy` output byte for byte; each library opens the other's ciphertext.
  - `nacl.secretbox` equals `crypto_secretbox_easy`.
  - Public key derived from a private key is identical.
  - BLAKE2b-16 from `@noble/hashes` equals `crypto_generichash(16)`, so fingerprints match.
  - Standard base64 with padding equals sodium's ORIGINAL variant.
- Not tested: decrypting a real stored message, because no private key exists outside users' devices. The first real check is after linking.
- Same wire format as `send-message.ts`: v1 JSON envelope, fresh 24-byte nonce per recipient row from the phone's system random generator (`expo-crypto`), nonce in its own column, one row per member including myself, shared `group_id` and `created_at`.
- A cross-library test (encrypt with one, decrypt with the other, both directions, plus envelope round-trip) is added to the project and kept.

## B. Private key and sign-in — decision needed
Rule for every option: the phone never generates a key pair for an account that already has a public key, and never writes `profiles.public_key`. If the key is missing, the phone shows the Link screen and nothing else.

Recommended: **pairing, phone as a second device**
1. Phone shows a one-time pairing code as QR and as copyable text. It contains a random pairing id and a throwaway public key made on the phone.
2. On the website, Profile → "Link a phone": scan the QR (the scanner is already in the project) or paste the text, which also works when website and app are on the same phone.
3. The website encrypts the private key to the phone's throwaway key and stores only that ciphertext in a short-lived row. The server never sees the key, same as today.
4. The phone fetches the row once (single use, 5 minutes), decrypts, and stores the key in the Keychain / Keystore via `expo-secure-store`.
5. The phone gets its own session, so website and phone stay signed in side by side.

Step 5 is the catch: the backend can only start a second session for an account that has a login identifier, and anonymous accounts have none. The server would attach a hidden, random, non-routable identifier (for example `<random>@device.invalid`) to the account when a phone is first linked. No real email, never shown, never mailed, but the account stops being "anonymous" in the technical sense and SECURITY.md has to say so. No policy in the migrations or code depends on the anonymous flag (searched: no use of `is_anonymous`). I have not yet proven that this path yields a working second session; that is build step 1, on a throwaway test account, before anything else.

Fallback, no change to accounts: **move instead of add**
The same pairing hands over the website's current session together with the key. The website on that device is then signed out; the account lives on the phone. This is what the recovery code already does. Simplest and safest, but you cannot use website and phone with the same account at the same time; the cross-device test would use two different accounts.

Not proposed: reusing the recovery code on the phone. It needs Argon2id with 64 MB, which is impractical in pure JavaScript on a phone, and it is also a "move".

## C. Notifications
- What I can confirm: while the app is open or recently backgrounded, the realtime doorbell tells the phone something arrived, and the phone can show a local notification with the same neutral text as the website ("Nieuw bericht" / "Nieuw bericht in <groepsnaam>").
- Remote push with the app closed: technically this is Expo push through Apple/Google, with the phone's token stored in a new table and the existing `notify` function sending the same neutral payload to those tokens as well. I could not confirm from Lovable's documentation that remote push is available in phone builds here, and it cannot work in the preview in any case. Plan: build it as the last step and test on an installed build; if it is not supported, v1 ships with local notifications only and I report that plainly.
- Either way the payload stays content-free: no sender, no text, no ciphertext. Web push and `push_subscriptions` are untouched.

## D. Fork guard
`src/lib/fork-guard.ts` only decides what the website's root page renders. The phone app does not import it and the API routes are not affected by it, so it cannot block the phone. The official `.env` flag stays as it is. A phone-side equivalent for forkers is not in v1; the fork checklist gets one line saying the phone app needs its own backend too.

## E. Database — additive only
- New table for pairing rows: id, owner, ciphertext, nonce, expiry, claimed-at. Owner-only write; claim is atomic and single use.
- New table for phone push tokens: user, token, platform. Own rows only.
- New trigger on `messages` that rings a per-user private realtime topic with an empty payload, plus the read policy for that topic.
- No column changed, renamed or removed; no existing policy changed.

## Technical details
- Phone data goes only through typed routes under `src/routes/api/public/`, each verifying the caller's token with the auth server and running with the caller's identity so RLS applies. No service role for reads.
- Operations: `listConversations` (type, name, members with display name and public key, last message time and sender), `listMessages` (my rows: ciphertext, nonce, sender, type, time, group id; paged), `sendMessage` (rows per recipient; server checks sender is the caller, caller is a member, every recipient is a member, type is `text`), `markStatus`, `registerPushToken`, pairing `createLink` (website, signed in) and `claimLink` (phone, by unguessable id, atomic).
- `sendMessage` triggers the existing neutral notification server-side for the same conversation only.
- `claimLink` is the one unauthenticated entry: 128-bit random id, 5-minute expiry, atomic single claim, returns only ciphertext. Documented with its reason.
- Pairing ids and tokens come from the system random generator; nothing from pairing is logged.
- Messages sent from the phone carry `sender_id` = caller from the token, never from the request body.

## Build order
1. Prove the second-session path on a test account (or switch to the fallback).
2. Scaffold the phone app; install the API client and sign-in binding.
3. Migrations (pairing table, doorbell trigger), then API routes.
4. Crypto module and cross-library test.
5. Website: "Link a phone" in Profile.
6. Phone: Link, Conversations, Chat, Log out.
7. Notifications: local first, remote push last.
8. SECURITY.md and README: second device, pairing, new metadata (push token, platform), fork line.

## Verification
- Cross-library crypto test passes.
- Negative tests live: every route without a token → 401; another user's conversation → 403 or empty; pairing row claimed twice → refused; expired row → refused.
- Phone → website and website → phone text in a direct chat and a group, both decrypt.
- After linking, `profiles.public_key` is unchanged.
- Anything that needs an installed build (secure storage on a real device, remote push) is reported as "not tested" until you try it.

## Notes
- `docs/PROJECT_REFERENCE.md` does not exist. This work touches backend, rights and security, so I propose creating it in this change; say if you would rather keep SECURITY.md as the only reference.
- The website and its backend publish together; the phone's routes only exist on the live site after a publish.

## Optional ideas
- Ticks on the phone.
- A "linked devices" list in Profile with revoke.
- Fork guard on the phone.
