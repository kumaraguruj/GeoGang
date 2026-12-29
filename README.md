# GeoGang

Your group, live on one map.

People sign in with Google, create or join a group, and choose to share their live location on one map.
React + MapLibre in the browser, one Fastify + WebSocket process on the server, Google Sheets for storage.

**[Open the demo](https://kumaraguruj.github.io/GeoGang/)**. It uses the real map and your real location, but the other
people are simulated and nothing is sent to a GeoGang server.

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
   Copy the id from its address to `SHEET_ID`. The app creates the four tabs itself.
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

### GitHub Pages is only the demo

GitHub Pages serves static files, so it can't run the server that sign-in, live updates and the Sheet need.
`npm run build:demo` builds the demo, which swaps `web/src/api.ts` and `web/src/useGroup.ts` for the simulated versions in
`web/src/demo`. Every push to `main` runs the tests and redeploys it. The repo's *Settings > Pages > Source* must be
*GitHub Actions*.

## How the Sheet is used

- It is read once, at start. After that the server's memory is the truth and changed tabs are rewritten whole.
- **Stop the server before editing the Sheet by hand**, or your edit will be overwritten.
- Group, member and stop-sharing changes are saved within about 2 seconds. Positions are saved every 30 seconds.
- A failed save is retried with the newest data. A malformed row stops startup and names the row.
- `shareUntil` of 253402300799000 means "until I stop". Times are Unix milliseconds.
- Google Sheets keeps version history, so old positions can remain there after the app deletes them. Restrict who can
  open the Sheet.

## Rules worth knowing

- Positions arrive only while the group is open on screen. After 75 seconds without one, a person shows as "last seen".
- Positions older than 24 hours are deleted. Stopping, leaving or being removed deletes a position at once.
- Invite codes last 24 hours; a new one replaces the old. Only the owner can create them.
- Limits: 50 people a group, 20 groups a person, 10 join attempts a minute per IP address.

## Commands

`npm test`, `npm run typecheck`, `npm run build`, `npm start`
