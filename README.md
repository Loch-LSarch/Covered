# Covered

A shift board for the Giuseppe's crew in San Luis Obispo. See your shifts, drop one, offer one to a coworker, or pick one up.

This is made by and for the crew. It is not an official Giuseppe's website. Get the owner's OK before you use the restaurant's name or rely on it for real shifts.

**No names or phone numbers belong in these files.** Anyone can read a public GitHub project. The crew list and schedule live in your private database instead.

## Set it up (about 30 minutes, once)

### 1. Put the files on GitHub
1. At github.com, make a new **public** repository. Leave "Add a README" off.
2. Choose **uploading an existing file**, then drag in everything *inside* this folder (not the folder itself).
3. Press **Commit changes**.
4. Go to **Settings > Pages**. Under Branch pick **main** and **/ (root)**, then **Save**.
5. After a minute or two, that page shows your web address. Open it. You should see the app in **practice mode** with made-up people.

### 2. Make the shared database
GitHub holds the pages, but it can't hold a schedule everyone shares. Supabase does that part.
1. Make an account at supabase.com and create a project. Pick a West US region.
2. Open **SQL Editor**, paste in all of `supabase/1-setup.sql`, and press **Run**.
3. Copy the **setup code** it shows. Keep it private: it makes someone the manager.
4. Go to **Authentication > Sign In / Providers** and turn on **Anonymous sign-ins**. (This lets people join with just a name and PIN, no email.)

### 3. Connect the two
1. In Supabase, open **Project Settings > API Keys** and copy the **publishable** key (older projects call it "anon"). Your project's web address looks like `https://something.supabase.co`.
2. On GitHub, open `config.js`, press the pencil, and paste both between the quotes. These two are safe to be public. **Never paste a "secret" or "service_role" key here.**
3. Commit. Practice mode turns off within a few minutes.

### 4. Make yourself the manager
Open your web address with `#setup` on the end, like `https://yourname.github.io/covered/#setup`. Enter the setup code, your name and a PIN.

### 5. Add the crew and the schedule
1. In **Manage**, add each person with their job. First names are enough.
2. Press **Type in this week** and enter the shifts.
3. Press **Share the link** and text it to the crew. Each person taps their name and picks a PIN.
4. On an iPhone, open the link in Safari, then Share > **Add to Home Screen**. The first time you open it from there, paste the invite link and enter your PIN again.

### 6. Optional: read the schedule from a photo
This sends the photo to Claude, which costs a little per photo and needs a separate paid API account at platform.claude.com. You can skip it and type the week in.
1. In Supabase, open **Edge Functions** and make a new function named exactly `read-schedule`. Paste in `supabase/2-photo-reader.ts` and deploy.
2. In the Edge Function **Secrets**, add `ANTHROPIC_API_KEY` with your key.
3. In `config.js`, change `photoReading: false` to `true`.

Always check the shifts it reads against the wall before you save.

## Good to know
- **It doesn't send alerts.** After you drop a shift, tap **Text it to the crew** to share it in your group text.
- **Free Supabase projects pause after about a week without use.** Normal use keeps it awake. If it pauses, press Restore in Supabase.
- **Forgot a PIN?** A manager can reset it in Manage > Edit.
- **Someone left?** Remove them in Manage, then press **Make a new link**.
- **The app warns people before they go over 40 hours**, but it doesn't know every overtime rule. The manager should still look.
- **The history in Manage** shows who dropped and took each shift.
- To change the app's name, edit `config.js`, the title in `index.html` and `manifest.webmanifest`.

Fonts: Barlow, SIL Open Font License. Database library: supabase-js, MIT License.
