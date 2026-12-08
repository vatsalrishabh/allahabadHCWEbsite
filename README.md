# Chamber Portal — Advocate Dinesh Chandra Dwivedi (High Court of Judicature at Allahabad)

Digital legal portal and chamber operations platform for **Mr. Dinesh Chandra Dwivedi, Advocate** (S/o Parmanand Dwivedi · Bar Council of U.P. Reg. `5471/2008` · Enrolment `05-11-2008` · High Court Roll `10545` · AOR `A/D0646/2013`).

- **High Court Chamber**: Chamber No. 4, High Court of Judicature at Allahabad, Prayagraj (`211001`)
- **Naini Chamber**: C-309 Manas Vihar Apartment, Naini, Prayagraj (`211008`)
- **Official Call & WhatsApp**: `+91 9935761632`

---

## Key Capabilities

- **Online Certified Copies & Live Status Tracker**: Page-based pricing calculator, India Post Speed Post / Chamber No. 4 pickup modes, FIR/S.T. & Petitioner/Respondent fields, and real-time registry tracking (`AHC-CC-...`).
- **Razorpay Payment Gateway**: Server-side authoritative order creation (`POST /api/payments/create-order`), Razorpay Standard Checkout (UPI / Cards / NetBanking), and HMAC-SHA256 signature + capture verification (`POST /api/payments/verify`).
- **Comprehensive High Court & Tribunal Practice**: Covers **Writ-A** (Service), **Writ-B** (Land Disputes, U.P. Consolidation & DDC/SOC/Board of Revenue), **Writ-C** (Rent Control, DRT/SARFAESI, UPPCL Electricity, Universities, Police Protection & Civil Writs), **PIL** (Division Bench), **Company / NCLT**, **Tribunals** (CAT, DRT, AFT, UPPST, UP-RERA), **Criminal / Bail / U/S 482**, and **Civil / Family Appeals**.
- **Pre-Login Role Selection & Strict RBAC**:
  - **Advocate Admin** — Restricted exclusively to `vatsalrishabh00@gmail.com` across Firebase security rules, Express API routes, and client UI.
  - **Chamber Stenographer / Typing Writer** — Authorized via the Admin-managed `chamber_staff` roster; can draft, print, rename/tag Annexures, mark blurry scans, and manage court hearings without delete or financial access.
  - **Client Access** — Any verified Google account; can order certified copies, upload evidence, track status, view authorized drafts (read-only unless explicitly unlocked), and join court hearings.
- **Admin Transactions & Analytics Desk**: Live Razorpay transaction ledger, payment IDs, order IDs, payment methods, copy revenue, counsel fee ledger, and stenographer roster management.
- **Google Workspace & Maps Integration**:
  - Google Docs & Drive (client-separated litigation brief drafting)
  - Google Calendar & Google Meet (hearing scheduling & video conference links)
  - Google Chat, Contacts & Photos Picker (evidence import & chamber messaging)
  - Google Maps Platform (`@vis.gl/react-google-maps`) with interactive routing to Chamber No. 4 & Naini Chamber.
- **Encrypted Evidence Vault**: Magic-byte validation, SHA-256 checksums, Annexure tagging, and owner/chamber-only authenticated downloads.
- **One-Click Call & WhatsApp**: Persistent quick actions wired to `9935761632`.

---

## Tech Stack

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, Lucide Icons, Motion
- **Backend / Serverless**: Express (`server.ts`) + Vercel Serverless adapter (`api/index.ts`, `vercel.json`)
- **Database & Auth**: Firebase Authentication (Google Sign-In) & Cloud Firestore with hardened security rules (`firestore.rules`)
- **Payments**: Razorpay Orders & Payments REST API + Checkout SDK

---

## Environment Variables

Configure these in `.env` (local), AI Studio Secrets, or Vercel Project Settings -> Environment Variables (see `.env.example`):

| Variable | Side | Purpose |
| --- | --- | --- |
| `RAZORPAY_KEY_ID` | Server | Razorpay API Key ID (`rzp_test_...` or `rzp_live_...`) |
| `RAZORPAY_KEY_SECRET` | Server | Razorpay Key Secret for order creation & HMAC signature verification |
| `PAYMENT_HMAC_SECRET` | Server (Optional) | Extra secret for signing stateless checkout order tokens |
| `VITE_GOOGLE_MAPS_API_KEY` | Client | Google Maps JavaScript API key for chamber locator & routing |
| `APP_URL` | Server | Deployed site URL used in `robots.txt` and `sitemap.xml` |

---

## Local Development

```bash
npm install
npm run dev
```

The app and Express API run together on `http://localhost:3000`.

Check types and production build:

```bash
npm run lint
npm run build
```

---

## Firebase & Vercel Deployment Notes

1. **Authorize Your Production Domain in Firebase**:
   In Firebase Console -> **Authentication -> Settings -> Authorized domains**, add your deployed domain (for example `allahabad-hcw-ebsite.vercel.app`) so Google Sign-In works outside `localhost`.
2. **Deploy Firestore Security Rules**:
   Keep `firestore.rules` synchronized and deployed whenever rules are updated (`isAdmin()` strictly permits only `vatsalrishabh00@gmail.com`).
3. **Chamber Address Single Source of Truth**:
   Update `CHAMBER_ADDRESSES.officeChamber` in `src/lib/chamberConfig.ts` (and the static Schema.org JSON-LD block in `index.html`) to change the chamber address site-wide from one place.
