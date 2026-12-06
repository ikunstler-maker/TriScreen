| Date | Decision | What and why |
|---|---|---|
| 2026-12-06 | Variant B: live browser-to-browser sharing (WebRTC) | Owner chose B over a free Cloudflare backend (A) and data-in-URL (C): no accounts, no cost, nothing stored anywhere. Owner: «Погоджую план Б. Починай SHARE-1 в режимі оркестрації». |
| 2026-12-06 | "Zero Knowledge" = end-to-end encryption, zero access for intermediaries | Owner's term means: site, relays and STUN cannot read data or keys. Cryptographically the correct term is end-to-end encryption (not zero-knowledge proofs). Limits: messengers store the link; peers see each other's IP. |
| 2026-12-06 | Signaling: Trystero, Nostr primary + WebTorrent trackers fallback | No registration or keys. MQTT public brokers ruled out (operators forbid production use, ~122 KB). PeerJS cloud ruled out (sees plaintext SDP). Trystero 0.27.x, MIT. Relay URLs pinned in code, not library defaults. |
| 2026-12-06 | STUN only (Cloudflare + Google), no TURN | No free TURN without registration; TURN credentials in code would break the no-secrets rule. Expected 10–25 % failed connections (worse on mobile data); UI suggests Wi-Fi / another network. |
| 2026-12-06 | Both sender and viewer run in new `share.html` (+ same-origin JS), zero external resources | Security review: running the session in `index.html` would expose keys and session to Tailwind CDN, Google GSI/gapi, unpinned Chart.js. `index.html` puts the structured payload into `sessionStorage` and navigates the **same tab** to `share.html?mode=send` (its scripts unload); `share.html` reads and deletes the key at once. No window handle stays between the pages. History entries come from `testHistory` already loaded from Google Drive in `index.html`; `share.html` never loads gapi. Charts as inline SVG; severity bands in one shared module. |
| 2026-12-06 | Confirmation code shown only to recipient; sender types it | Security review: if both screens show the code, "confirm" is one click and a link interceptor passes. Recipient reads code to sender by voice / in person (not in the messenger with the link). |
| 2026-12-06 | High-risk approval granted | Owner: «Дозволяю» (direct browser-to-browser transfer of results). SHARE-2 ships together with the confirmation code (former SHARE-3), never without it. |
| 2026-12-06 | Confirmation code = 6 digits | Owner choice. Guess chance 1 in 1,000,000 with a single attempt. |
| 2026-12-06 | User explicitly chooses content each time | Owner: a clear message asks «тільки підсумкові бали» or «повні відповіді»; nothing preselected. |
| 2026-12-06 | Keep `ikunstler-maker.github.io`, no custom domain | Owner choice (no cost). Shared origin documented as part of the trust base. |

## Design (SHARE-1 output)

### Flow
1. `index.html`: «Поділитися наживо» → payload into `sessionStorage`, same-tab navigation to `share.html?mode=send`, which reads and deletes it. History needs the user signed in to Google Drive in `index.html` first. Fresh 256-bit secret `s` per share, never reused.
2. Sender picks wait time 5/15/30 min and what to include via an explicit choice, nothing preselected: «тільки підсумкові бали» or «повні відповіді» → link `share.html#s=…` → copy / `navigator.share` **before** waiting → returns to tab.
3. Recipient opens link → consent screen «Відкрити сесію? Ваша IP-адреса стане видимою відправнику і технічним сервісам з'єднання» → joins. Bots/scanners that don't click never connect.
4. Ephemeral ECDH; code appears **only on recipient screen**; recipient tells it to sender by voice/in person; sender types it. Mismatch or timeout → session destroyed, no retry.
5. Sender sends encrypted payload; recipient acks; sender closes room and wipes key material. Opening the link again → «Активної сесії немає».

### Crypto (WebCrypto only)
- `roomId = HKDF(s, "room")`; `s` (domain-separated) is Trystero `password` → SDP/ICE encrypted before relays. Verify in pinned version that trickle ICE is encrypted too.
- Code: `code = HKDF(ECDH, transcript, "sas")` truncated to 6 decimal digits; ephemeral ECDH (X25519, P-256 fallback), commit-then-reveal (recipient sends `H(pkR)` first); transcript = both keys, both DTLS fingerprints, both peer IDs, algorithm ID, roomId.
- Payload: AES-GCM, `kData = HKDF(ECDH ‖ s, transcript, "data")`, sent only after code match; counter nonces; chunk index, total and whole-payload hash in AAD.
- Exactly two peers: both sides abort if a third peer appears at any time.

### Payload
Structured data only, never HTML: `{v:1, kind:"result"|"history", scores, answers?, entries[]}`. Strict schema validation (length caps, strip bidi/control chars, reject `__proto__`/NaN/Infinity, no URL attributes from data). Render via `textContent`/`createElementNS`. Sender accepts only a fixed `ack` from the peer and renders nothing from it.

### Safety content
If PHQ-9 item 9 > 0 is included: explicit warning to sender before sending; recipient view shows crisis resources.

### Recipient hygiene
- Strip fragment via `history.replaceState`; data hidden until «Показати» tap.
- No localStorage / sessionStorage / IndexedDB / Cache API / service worker.
- `pagehide` wipes DOM and data; `pageshow.persisted` → «Активної сесії немає».
- CSP meta: `default-src 'none'; script-src` exact same-origin paths; `style-src 'self'; img-src 'self' data:; connect-src` pinned relay hosts; `base-uri 'none'; form-action 'none'; object-src 'none'`; `referrer: no-referrer`. Frame check in JS (`top !== self` → render nothing); meta CSP cannot set `frame-ancestors`.

### Viewer deterrence (deterrence only, stated honestly in UI)
Print CSS hides everything; no export buttons; copy/context menu/Ctrl+P/S/C blocked; blur on `visibilitychange`/`blur`; tiled watermark (session code + time).

### Supply chain
Trystero and deps pinned to exact versions; build script + lockfile committed under `scripts/`; SHA-256 of the vendored bundle recorded in the SHARE-2 decision file; diff reviewed on every update.

### Known limits (disclosed in UI and privacy policy)
- Both online at once; iOS Safari drops sockets in background → rejoin on `visibilitychange`, send only while both tabs are foreground.
- Peers learn each other's public IP on connection, **before** the code check. Relays/STUN see IPs, timing, site origin (health context) → privacy policy update as special-category data, explicit opt-in.
- Link leaked before first connection works for the whole wait window (fresh secret per share and short windows limit this).
- Recipient device: link stays in browser history (useless after session); app-switcher snapshots and memory cannot be fully cleared; screenshots/cameras cannot be blocked.
- Site runs at `ikunstler-maker.github.io` (no custom domain): every Pages repo of that account shares the origin and is part of the trust base.

### Not verified in SHARE-1
- Live connection on phones/mobile data: work environment blocks relay hosts → SHARE-2 on owner's devices.
- Trystero key derivation details (PBKDF2 vs SHA-256; reviewers disagree) → check against pinned source in SHARE-2.
