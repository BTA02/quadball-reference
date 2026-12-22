<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://github.com/user-attachments/assets/0aa67016-6eaf-458a-adb2-6e31a0763ed6" />
</div>

# Quadball Reference

A crowdsourced stats tracker for [quadball](https://en.wikipedia.org/wiki/Quadball):
tag events against game video, and the site turns them into box scores, player and
team profiles, and league leaderboards.

Live: <https://ai-studio-applet-webapp-742af.web.app>

## Run locally

**Prerequisites:** Node.js 20+

```sh
npm install
cp .env.example .env.local   # then fill in the values you need
npm run dev                  # http://localhost:3000
```

`GEMINI_API_KEY` is only needed for the stats-extraction scripts. See
[.env.example](.env.example) for the rest.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Vite dev server on port 3000 |
| `npm run build` | Production build into `dist/` |
| `npm run preview` | Serve the production build |
| `npm run lint` | Typecheck (`tsc --noEmit`) |
| `npm run test:rules` | Firestore security rules against the emulator |
| `npm run test:migration` | Privacy migration against the emulator |
| `npm run capture-landing` | Re-shoot the landing page previews (dev server running, Chrome installed) |

The emulator commands need Java 21 or newer.

## Landing page

Every word lives in [copy.ts](src/components/landing/copy.ts). The previews are screenshots of
the real app, so re-run `npm run capture-landing` after changing how the stats or watch pages
look, or when a player opts out of the public pages.

## Deploying

Releases are cut from `main` through GitHub Actions and deployed to Firebase
Hosting; rollbacks redeploy an earlier tag through the same path. See
**[docs/RELEASING.md](docs/RELEASING.md)**.

## Leaders Only

The public Stats view for anyone who isn't signed in. Player tables leave out the
negative columns (misses, turnovers, shooting %, off-pitch and relative +/-) and the Quadball
Advanced tab is hidden; sorting, filters and search work as normal. Signing in (any
Google account) shows everything. The page shows no sign of the mode. Implementation
and rationale live in [`src/lib/leadersOnly.ts`](src/lib/leadersOnly.ts).

### Trying it out

Sign out, or open any URL with `?leaders=on` (`http://localhost:3000/?leaders=on`),
which turns the mode on for that page load even while signed in. An admin can also
use "View As: User". The parameter only ever turns the mode *on*; `?leaders=off`
does nothing, on purpose, since a switch that could turn it off would be a public
bypass of the whole feature.

Two stricter pieces are built but parked in `src/lib/leadersOnly.ts`: trimming the
tables to the top 10% of each column with a frosted panel over the rest
(`LEADERS_TRIM`), and locking every column to best-first sorting
(`LEADERS_LOCK_SORT`).
