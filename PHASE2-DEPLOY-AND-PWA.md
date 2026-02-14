# Phase 2: Deploy + Add to Home Screen

Follow these steps to put your app on the internet and add it to your phone.

---

## Part A: Put your code on GitHub

1. Go to [github.com](https://github.com) and sign in (or create an account).
2. Click the **+** (top right) → **New repository**.
3. Name it (e.g. `spending-tracker`), leave other options as default, click **Create repository**.
4. On your laptop, open Terminal and run (use your repo URL from step 3):

   ```bash
   cd ~/Desktop/spending-tracker
   git remote add origin https://github.com/YOUR_USERNAME/spending-tracker.git
   git add .
   git commit -m "Add PWA and deploy"
   git push -u origin main
   ```

   (If you already have a remote or use `master` instead of `main`, use that. If it asks for login, use your GitHub username and a Personal Access Token as the password.)

---

## Part B: Deploy on Vercel

1. Go to [vercel.com](https://vercel.com) and sign in (use “Continue with GitHub” so it sees your repos).
2. Click **Add New…** → **Project**.
3. Import your **spending-tracker** repo (select it, click **Import**).
4. Before deploying, open **Environment Variables**.
   - Name: `OPENAI_API_KEY`
   - Value: paste your OpenAI API key (the one from `.env.local`).
   - Click **Add**, then **Deploy**.
5. Wait for the build to finish. You’ll get a URL like `https://spending-tracker-xxxx.vercel.app`. That’s your live app.

---

## Part C: Add to Home Screen on your phone

### iPhone (Safari)

1. On your phone, open **Safari** and go to your Vercel URL (e.g. `https://spending-tracker-xxxx.vercel.app`).
2. Tap the **Share** button (square with arrow pointing up).
3. Tap **Add to Home Screen**.
4. Edit the name if you want, then tap **Add**.
5. An icon appears on your home screen. Tap it to open the app like a normal app.

### Android (Chrome)

1. On your phone, open **Chrome** and go to your Vercel URL.
2. Tap the **menu** (three dots) → **Add to Home screen** or **Install app**.
3. Confirm. The icon appears on your home screen; tap it to open.

---

## Notes

- Your data stays in the browser on each device (phone has its own data, laptop has its own).
- Keep your OpenAI API key private; it’s only in Vercel’s Environment Variables and in your local `.env.local`, not in the code.
