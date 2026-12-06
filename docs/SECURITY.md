# Security & Privacy Model

WildAlert handles sensitive geolocation data, citizen phone numbers, and uploaded photographs. Several defense-in-depth protections are enforced at the server and API boundaries.

---

## 1. Image Upload Validation & Metadata Stripping

Uploaded photographs may be displayed on public tracking pages (`/track/:code`), so uploads go through two checks before storage or AI analysis:

1. **Upload Constraints (`server/src/middleware/upload.js`)**:
   - Accepts at most `1` file per request, up to `5 MB` (`20 KB` field limit, max `30` fields).
   - Restricts MIME types to `image/jpeg`, `image/png`, and `image/webp`.
   - Verifies actual **magic bytes** (`assertRealImage`) after Multer writes the file so spoofed extensions or `Content-Type` headers are rejected and immediately unlinked.
2. **Metadata Removal (`server/src/utils/stripMetadata.js`)**:
   - Rewrites uploaded files on disk before storage (`stripFileMetadata`):
     - **JPEG**: Drops all `APP1` (EXIF/GPS/XMP), `APP3–APP15`, `COM`, and Photoshop/IPTC segments while preserving JFIF/ICC profiles and synthesizing a minimal `Orientation` tag if needed so portrait photos render upright.
     - **PNG**: Drops `eXIf`, `tEXt`, `zTXt`, `iTXt`, and `tIME` chunks.
     - **WebP**: Drops `EXIF` and `XMP ` chunks and clears metadata flags in `VP8X`.
   - Temporary uploads sent to `POST /api/incidents/analyze-photo` are always deleted after inference (`finally { discardUpload(req.file); }`).

---

## 2. Reporter Contact & Location Privacy

- **Consent-Gated Contact Details**: Reporter name and phone number are stored only when `shareContact: true`. Even then:
  - Notification alerts (FCM push payloads and SMTP emails) **never** contain the reporter's name or phone number.
  - Public tracking (`GET /api/incidents/track/:code`) never returns reporter contact details and rounds coordinates (`approximate()`).
  - Responder certificate records (`GET /api/incidents/my-certificate`) exclude all reporter PII and list only the responder's own closed cases.
  - Unassigned alerted responders cannot view reporter contact info; `responderView()` exposes `reporter` **only** to the currently assigned responder (`assignedTo`).

---

## 3. Authentication & Role-Based Access Control (RBAC)

- **Passwords**: Hashed with `bcryptjs` (`10` salt rounds on registration, `12` rounds in `create-admin.js`). `passwordHash` has `select: false` on `User` and is stripped from `toSafeJSON()`.
- **Stateless JWTs**: Signed with `JWT_SECRET` (`7d` expiry). In `NODE_ENV=production`, server startup aborts if `JWT_SECRET` is missing, shorter than `32` characters, or uses a default placeholder.
- **Role Enforcement (`requireAuth`, `requireRole`)**:
  - `reporter`: Optional registration to track personal reports and view personal impact (`/api/auth/impact`). Anonymous reporting requires no account.
  - `rescuer` / `vet`: Must have `verified: true` approved by an admin before receiving dispatches or claiming cases (`POST /api/incidents/:id/accept`).
  - `admin`: Exclusive access to responder verification, incident search/re-dispatch, helpline configuration, live operations map, survey administration, and field logs.

---

## 4. HTTP Hardening & Rate Limiting

- **Headers & CSP (`server/src/app.js`)**: Uses `helmet` with `x-powered-by` disabled, `strict-origin-when-cross-origin` referrer policy, and explicit Content Security Policy directives restricting images, styles, fonts, workers, and API origins.
- **JSON Payload Limit**: Express JSON body parsing capped at `100kb`.
- **Rate Limits (`server/src/middleware/rateLimit.js`)**:
  - `POST /api/auth/register`, `POST /api/auth/login`: `30` requests / `15 minutes` per IP.
  - `POST /api/incidents`: `15` requests / `hour` per IP.
  - `POST /api/incidents/analyze-photo`: `30` requests / `hour` per IP.
  - `POST /api/incidents/track/:code/feedback`: `20` requests / `hour` per IP.
  - `POST /api/survey`: `30` requests / `hour` per IP.
  - Note: Set `TRUST_PROXY=1` behind a reverse proxy so `req.ip` reflects client addresses rather than the proxy address.

---

## 5. Production Safeguards

- `npm run seed` refuses execution when `NODE_ENV=production` to prevent well-known demo credentials (`@demo.test`) from entering live databases.
- `npm run purge-demo -- --yes` removes all `@demo.test` accounts and demo incidents while preserving real accounts and records.
- Do not commit `.env`, Firebase service account JSON files, or `backups/` artifacts to Git (`.gitignore` should exclude them).
