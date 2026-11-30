# PlayZone Uganda — Free Deployment on Render.com

## What you get
- **Backend URL:** `https://playzone-api.onrender.com`
- **Frontend URL:** `https://playzone-ug.onrender.com`
- Both free, HTTPS, WebSockets supported, persistent SQLite database

---

## Step 1 — Push to GitHub

1. Create a free account at https://github.com
2. Create a **new repository** called `playzone-uganda` (keep it public for free tier)
3. In your terminal (or Git Bash), run:

```bash
cd C:\Users\EDRINE\OneDrive\Desktop\matatu

git init
git add .
git commit -m "Initial PlayZone Uganda"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/playzone-uganda.git
git push -u origin main
```

Replace `YOUR_USERNAME` with your GitHub username.

---

## Step 2 — Create a Render account

Go to https://render.com and sign up with your GitHub account.

---

## Step 3 — Deploy the Backend

1. In Render dashboard → click **"New +"** → **"Web Service"**
2. Connect your GitHub repo `playzone-uganda`
3. Fill in:
   - **Name:** `playzone-api`
   - **Root Directory:** `server`
   - **Runtime:** Node
   - **Build Command:** `npm install && npx prisma generate && npx prisma db push`
   - **Start Command:** `npm start`
   - **Plan:** Free

4. Click **"Advanced"** → **"Add Disk"**:
   - **Name:** `db-data`
   - **Mount Path:** `/data`
   - **Size:** 1 GB

5. Set these **Environment Variables** (click "Add Environment Variable" for each):

   | Key | Value |
   |-----|-------|
   | `NODE_ENV` | `production` |
   | `PORT` | `10000` |
   | `DATABASE_URL` | `file:/data/prod.db` |
   | `JWT_SECRET` | *(click "Generate" — Render creates a random secret)* |
   | `JWT_EXPIRES_IN` | `7d` |
   | `CLIENT_ORIGIN` | `https://playzone-ug.onrender.com` |
   | `VAPID_PUBLIC_KEY` | `BFDp1f39x5vmO-gV2UMPBgMyP9ueZ6TENi_TOw_28vxC93Dn-fa28oJFMzWhcViqCzNSeir-OUkkg21QIs_cdgA` |
   | `VAPID_PRIVATE_KEY` | `uZkrBLvYn_TJAfBMHGeGSckSbLq1yP-HG2XIkCPPyAY` |
   | `VAPID_SUBJECT` | `mailto:admin@playzone.ug` |

6. Click **"Create Web Service"**
7. Wait for the build to finish (3–5 minutes first time)
8. Copy your backend URL — it will look like `https://playzone-api.onrender.com`

---

## Step 4 — Deploy the Frontend

1. In Render dashboard → click **"New +"** → **"Static Site"**
2. Connect the same GitHub repo
3. Fill in:
   - **Name:** `playzone-ug`
   - **Root Directory:** `client`
   - **Build Command:** `npm install && npm run build`
   - **Publish Directory:** `dist`

4. Set this **Environment Variable**:

   | Key | Value |
   |-----|-------|
   | `VITE_API_URL` | `playzone-api.onrender.com` *(just the hostname, no https://)* |

5. Click **"Advanced"** → **"Redirect/Rewrite Rules"** → Add:
   - **Source:** `/*`
   - **Destination:** `/index.html`
   - **Action:** Rewrite

6. Click **"Create Static Site"**
7. Wait for build to finish (~2 minutes)

---

## Step 5 — Update the Backend CORS

Once the frontend URL is confirmed, go back to the backend service:
- **Environment Variables** → update `CLIENT_ORIGIN` to your exact frontend URL
  e.g. `https://playzone-ug.onrender.com`

Then click **"Manual Deploy"** → **"Deploy latest commit"** to restart with the new URL.

---

## Step 6 — Test it!

Open `https://playzone-ug.onrender.com` in your browser.

- Register two accounts in separate browser tabs
- Create a Matatu room, join with the second account
- Ready up and start the game
- Test that real-time moves work

---

## Important: Free tier limitations

| Limitation | Detail |
|------------|--------|
| **Backend sleeps after 15 min** | First request after sleep takes ~30 seconds. This is fine for testing — upgrade to Starter ($7/month) for production |
| **SQLite on disk** | 1GB limit. Good for thousands of users. If you outgrow it, switch to Render's free PostgreSQL |
| **750 hours/month** | Roughly one month of continuous uptime — plenty for testing |

---

## Custom domain (optional, later)

Once you have a `.ug` domain:
1. Render dashboard → your static site → **"Custom Domains"**
2. Add `playzone.ug` and `www.playzone.ug`
3. Render generates a free SSL certificate automatically

---

## Updating the app after changes

```bash
git add .
git commit -m "your change description"
git push
```

Render auto-deploys on every push to `main`. Both services update automatically.
