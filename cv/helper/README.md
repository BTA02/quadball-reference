# Tracking helper

Runs on an admin's own computer and does the GPU work for the site's **Auto-track** panel
(Watch → a game → Record tab, admins only). It downloads the game's video, reads the goals,
flag catch and clock off the broadcast's scoreboard, and can follow the players with RF-DETR
Nano. The site shows what it found for review; nothing is saved until you add it.

## Windows

1. Get this repository onto the PC (`git clone`, or a zip from GitHub).
2. Double-click `cv/helper/start.cmd`. The first time it installs Node, ffmpeg and yt-dlp with
   winget, then asks you to run it again.
3. Open the site **on that PC**, pick a game, and press **Open** on the Auto-track panel. Allow
   access to your local network if the browser asks.

Mac or Linux: `brew install node ffmpeg yt-dlp` (or your package manager), then
`npm install && npm start` in this folder.

## Using the site on one computer and the GPU on another

With no helper running, the panel offers **Job for another computer**. Drop that file onto
`start.cmd` on the PC. It writes a `-results.json` beside it, which **Load results** reads back
in on the game's page. Player boxes need the helper itself, so they only show on the PC.

## Good to know

- Games without an on-screen scoreboard get no goals. Nothing else here spots events yet.
- Private videos can't be downloaded. Save your own copy as `cv/data/videos/<youtube id>.mp4`.
- If YouTube asks you to sign in, set `COOKIES_FROM_BROWSER=firefox` (or `edge`, `chrome`)
  before starting. That lets yt-dlp use that browser's YouTube login.
- Videos, results and the model (108 MB, fetched once) are kept in `cv/data/`.
- It listens only on this computer, port 4477, and answers only the live site and
  `localhost:3000`. Add another address with `ALLOW_SITE=https://...`.

## Files

| File | Job |
|---|---|
| `server.ts` | Local web server, and the job-file mode |
| `jobs.ts` | Queue: download → scoreboard → players |
| `video.ts` | yt-dlp and ffmpeg |
| `scoreboard.ts`, `ocr.ts`, `image.ts` | Find the scoreboard, whatever its style, and read it |
| `events.ts` | Scores over time → goals, flag catch, clock |
| `detector.ts`, `tracker.ts` | RF-DETR Nano on the GPU, then joining boxes into tracks |
