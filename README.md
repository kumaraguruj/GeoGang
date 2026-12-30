# GeoGang

Your group, live on one map.

People sign in with Google, create or join a group, and choose to share their live location on one map.
React + MapLibre in the browser, one Fastify + WebSocket process on the server, Google Sheets for storage.

**[Open GeoGang](https://kumaraguruj.github.io/GeoGang/)**

## Try it now, without Google

Needs Node 22 or newer.

    npm install
    cp .env.example .env
    npm run dev

Open http://localhost:5173 and sign in with any name. For a second person, use a private window.
Data stays in memory until you add a Sheet.

## Connect Google

1. **Project.** In https://console.cloud.google.com create a project, then enable **Google Sheets API**.
2. **Sign-in.** Set up the OAuth branding (External audience). Create an OAuth client ID of type *Web application*.
   Under *Authorized JavaScript origins* add both `http://localhost` and `http://localhost:5173`, and later your
   https address. Copy the client ID to `GOOGLE_CLIENT_ID`. The client secret isn't used.
3. **Service account.** Under *IAM & Admin > Service accounts* create one with no roles, then add a JSON key.
   Copy `client_email` to `GOOGLE_SERVICE_ACCOUNT_EMAIL` and `private_key` to `GOOGLE_PRIVATE_KEY`, in double quotes
   with its `\n` kept. Delete the JSON file afterwards.
4. **Sheet.** Create an empty Google Sheet and share it, as Editor, with the service account's email only.
   Copy the id from its address to `SHEET_ID`. The app creates the tabs itself.
5. Set `SESSION_SECRET` (`openssl rand -base64 48`) and `DEV_LOGIN=false`, then restart.

If the OAuth app is in *Testing*, only the test users you list can sign in.

## Test on phones

Browsers give out location only over https (localhost is the exception), so a phone can't use your computer's
http address. Use an https tunnel to port 5173, or deploy. Then set `APP_ORIGIN` to that https address and add it
to the OAuth origins. For a tunnel, also add its host name to `server.allowedHosts` in `vite.config.ts`.

## Deploy

Use any host that runs a Docker container continuously with WebSockets. Set the variables from `.env.example`,
with `APP_ORIGIN=https://your-domain`, `DEV_LOGIN=false` and usually `TRUST_PROXY_HOPS=1`.

**Run exactly one instance.** Live state is in that process's memory; two instances would overwrite each other's Sheet
data. That rules out serverless hosting and autoscaling above 1.

## GitHub Pages with Google Apps Script

GitHub Pages can't run a server, so the published page can use an Apps Script attached to a Google Sheet instead.
It follows the same group rules (`server/groups.ts`). Phones check in every 10 seconds rather than staying connected.

`pages.config.json` must be filled in before the page will build.

1. **Sign-in.** In https://console.cloud.google.com create a *Web application* OAuth client with the authorized JavaScript
   origin `https://<you>.github.io`. Put its client ID in `pages.config.json`. A client ID is public, not a secret.
   Publish the OAuth app, or only the test users you list can sign in.
2. `npm run build:gas`
3. **Sheet.** Create an empty Google Sheet, open *Extensions > Apps Script*, and paste in `apps-script/Code.js`. In *Project
   Settings* turn on *Show "appsscript.json"* and paste that file too.
4. Run `setup` once and approve access. The script can open only this Sheet, and calls Google to check sign-ins.
5. *Deploy > New deployment > Web app*, run as *you*, access *Anyone*. Put the `/exec` address in `pages.config.json`.
6. Commit and push. The workflow publishes the page.

After changing `gas/` or the client ID, rebuild, paste again, and use *Manage deployments > Edit > New version* so the address stays the same.

- The Sheet holds users, groups, members, stops and active SOS alerts. **Positions and arrivals are never written to it**; positions stay in a temporary cache for at
  most 6 hours, and are deleted when you stop sharing or leave.
- Hand edits to the Sheet are picked up within 5 minutes.
- It's meant for a few small groups at a time. For more, use the server above.

The repo's *Settings > Pages > Source* must be *GitHub Actions*. Every push to `main` runs the tests and republishes.

## How the server uses the Sheet

- It is read once, at start. After that the server's memory is the truth and changed tabs are rewritten whole.
- **Stop the server before editing the Sheet by hand**, or your edit will be overwritten.
- Group, member and stop-sharing changes are saved within about 2 seconds. Positions are saved every 30 seconds.
- A failed save is retried with the newest data. A malformed row stops startup and names the row.
- `shareUntil` of 253402300799000 means "until I stop". Times are Unix milliseconds.
- Google Sheets keeps version history, so old positions can remain there after the app deletes them. Restrict who can
  open the Sheet.

## SOS

- The SOS button offers calling 112, alerting the group, and texting a map link by SMS. Change the number in `web/src/Sos.tsx`
  for groups outside India.
- An alert sounds a repeating alarm on every phone that has the group open, until that person answers it. Closed or locked
  phones ring only if that person has turned on alerts (see below). **It must never be the only way to call for help.**
- Sending keeps retrying on a bad signal. It also shares the sender's location for 8 hours.
- The sender ends it with "I'm safe now". The owner can end it too. It ends by itself after 12 hours.

## Languages

English, Tamil, Malayalam, Telugu, Kannada and Hindi. The page starts in the phone's language, and everyone can choose their own.
All phrases are in `web/src/strings/`, keyed by the English text, one line per phrase. To correct one, edit that line. To add a
language, add a column there and an entry in `web/src/i18n.tsx`. The tests fail if a phrase, a `{blank}` or a server message is
missing. The privacy policy and place search results are in English only.

## Trips

Each phone adds up its own distance, time and moving time (`web/src/trip.ts`) and sends only the totals. It ignores steps shorter
than the GPS accuracy, so standing still doesn't count, and sharp bends are cut slightly. If the page is closed for a while, the
gap counts as a straight line. After 6 hours without sharing, the next move starts a new trip.

## Without a signal

On the published site, `web/public/sw.js` keeps the page's own files and the map areas a phone has already shown (up to 1,500
files). `web/src/gas/saved.ts` keeps each group as last seen, for 24 hours. So GeoGang opens and shows last known places, and
calling 112 and texting a location still work. An SOS, a reply or a position waits and goes out when the signal returns, as long
as the page stays open.

## Alerts on locked phones

Works with the Apps Script backend only; the Node server doesn't offer it.

- Each person turns it on for their own phone, from the group. On iPhone the page must be added to the Home Screen first.
- It uses Web Push. The script encrypts each message for the phone it is going to (`gas/push.ts`), so Google, Apple or Mozilla
  deliver it without being able to read it. No Firebase project or keys are needed: the script makes its own on first use.
- Phone addresses are kept in the script's private properties, not in the Sheet. A phone the push service reports as gone is dropped.
- `web/public/sw.js` shows the notification and repeats it for about 50 seconds. It uses the phone's notification sound: a web
  app can't play a siren while locked, or override silent mode.
- To send from another copy of GeoGang, change `CONTACT` in `gas/alerts.ts`.

## Stops and arrival alerts

- Any member can add a stop (20 per group). Whoever added it, or the group owner, can remove it.
- Typing a stop's name suggests real places, from [Photon](https://photon.komoot.io)'s free public search. It allows reasonable
  use and throttles heavy use; `PLACE_SEARCH_ORIGIN` in `shared/constants.ts` can point to your own copy.
- Someone reaches a stop the first time they come within its radius: 50, 100, 250 or 500 m. The backend decides, so every
  phone agrees. It joins a person's last two positions, which catches driving past between updates, and ignores positions too
  vague to be sure.
- Everyone with the group open gets a banner, a chime and, on Android, a vibration. Others see it when they next open the group.
  Phones with alerts turned on get a notification.
- Arrivals are kept in memory for 6 hours, so someone still at a stop after that is announced again. Restarting the Node
  server also clears them.

## Rules worth knowing

- Positions arrive only while the group is open on screen. After 75 seconds without one, a person shows as "last seen".
- Positions older than 24 hours are deleted. Stopping, leaving or being removed deletes a position at once.
- Invite codes last 24 hours; a new one replaces the old. Only the owner can create them.
- Limits: 50 people a group, 20 groups a person, 10 join attempts a minute per IP address.

## Commands

`npm test`, `npm run typecheck`, `npm run build`, `npm start`

## Copyright

© 2026 [Phoenix Software Studio](https://www.phoenixsoftware.studio/). All rights reserved. Contact: hello@phoenixsoftware.studio

The libraries, fonts and map data GeoGang uses belong to their owners and keep their own licences.
