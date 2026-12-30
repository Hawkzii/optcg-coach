# Swing Coach

A free, unofficial coach for the One Piece Card Game. It reads finished OPTCG Sim matches (or OPlayTCG replay files), shows the turns that decided them and better lines, and keeps track of the online meta.

Everything runs in the visitor's browser. There are no accounts, and matches and decks never leave their device.

## How it stays up to date

GitHub runs `.github/workflows/site.yml` on a timer and publishes the site again:

| What | When | From |
|---|---|---|
| Tournaments and deck lists | every 3 hours | [Limitless](https://play.limitlesstcg.com) |
| Card list | every day | [punk-records](https://github.com/buhbbl/punk-records) |
| Rules engine | every Monday, only if it passes the test | [open-optcg](https://github.com/daavoo/open-optcg) |

If a source is down or sends something odd, the last good data stays. To update right now: **Actions**, **Update and publish**, **Run workflow**.

## Putting it online

1. Put these files in a **public** GitHub repository, on the `main` branch.
2. **Settings**, **Pages**, **Source**: choose **GitHub Actions**.
3. **Actions**, **Update and publish**, **Run workflow**. The link shows up there after a few minutes.

### On Cloudflare Pages instead

Connect the repository, then set the build command to `npm run cloud` and the output folder to `dist`. That one command does every update above. To run it on a timer, call the project's deploy hook every few hours.

## On your own computer

`npm ci`, then `npm run update`, `npm test`, `npm run build`. The site is in `dist/`.

## Credits

Not made or endorsed by Bandai, OPTCG Sim, OPlayTCG or Limitless. One Piece and its card texts belong to their owners. No card pictures are included: visitors see the ones in their own copy of the sim. Sources and licenses are in `src/licenses.txt`.
