# Deploy TrustMart to Vercel (frontend + API in one project) with MongoDB Atlas

Local development and Vercel use the **same MongoDB Atlas database** (free M0 is enough).

## 1. MongoDB Atlas (once)
1. https://cloud.mongodb.com → create a free **M0** cluster.
2. **Database Access** → add a database user (username + password; avoid special characters or URL-encode them).
3. **Network Access** → Add IP Address → `0.0.0.0/0` (Vercel IPs are dynamic).
4. **Connect → Drivers** → copy `mongodb+srv://<user>:<password>@<cluster>.mongodb.net/` and fill in the password.

## 2. Local: connect and seed (once)
```bash
cd trustmart
# create trustmart/.env containing:  MONGODB_URI=mongodb+srv://...
npm run db:check
npm run seed            # add  -- --reset  to wipe and reload
```
Demo accounts (password `Demo@12345`): `buyer@trustmart.demo`, `seller@trustmart.demo`, `admin@trustmart.demo`.
**Change or delete these accounts before sharing the link widely.**

## 3. Vercel
```bash
npx vercel login
cd trustmart
npx vercel link
npx vercel env add MONGODB_URI production       # the same Atlas string
npx vercel env add JWT_SECRET production        # long random string
npx vercel env add AUTO_SEED production         # value: false
npx vercel env add GEMINI_API_KEY production    # optional; without it the AI chat shows "not configured"
npx vercel env add GEMINI_MODEL production      # e.g. gemini-3.8-flash (verify your key can call it)
npx vercel --prod
```
`vercel.json` already builds the client (`npm run build`, which also copies product photos to `client/public/images`),
routes `/api/*` to `api/index.js` (the Express app) and serves everything else as the SPA.

## 4. Verify
- `https://<your-app>.vercel.app/api/v1/ready` → `database: "up"`.
- Open the site in an incognito window and on a phone; log in with a demo account; add to cart; place and pay (simulated).
- Free-tier caveats: Atlas M0 and Vercel Hobby have usage limits; Gemini free-tier rate limits apply to the AI chat.
