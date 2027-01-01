# Swing Coach

A free, unofficial coach for the One Piece Card Game. It reads finished OPTCG Sim matches (or OPlayTCG replay files), shows the turns that decided them and better lines, and keeps track of the online meta.

Everything runs in the visitor's browser. There are no accounts, and matches and decks stay on their device unless they turn on sync.

## Match replay

`src/games.js` can record the whole table after every play (`parseAny(text, { frames: true })`), and `src/watch.js` plays it back. Card pictures come from the player's own sim folder.

## Sync

A player can turn on sync in Settings to have the same history on every device. They get a code; the browser makes a key from it and locks each match before sending it (`src/sync.js`), so the online copy can't be read without the code, not even by whoever runs the site. `functions/api/sync.js` stores those locked copies in a Cloudflare D1 database. It needs one setting: in the Pages project, **Settings, Bindings**, a D1 database called `DB`. The tables make themselves.

## How it stays up to date

The site is https://tcgswing.com, on Cloudflare Pages (https://optcg-coach.pages.dev still works and offers to move people over). Twice a day a small timer (`.github/workflows/daily.yml`) saves the time in `data/tick.txt`, that save has Cloudflare rebuild the site, and each rebuild runs `npm run cloud`:

| What | From |
|---|---|
| New tournaments and deck lists | [Limitless](https://play.limitlesstcg.com) |
| Card list | [punk-records](https://github.com/buhbbl/punk-records) |
| Rules engine, as it was last Monday, only if it passes the test | [open-optcg](https://github.com/daavoo/open-optcg) |

If a source is down or sends something odd, the last good data stays. To update right now: open the project in Cloudflare and press **Retry deployment**, or push a change here.

## Setting it up again

1. Cloudflare, **Workers & Pages**, connect this repository as a Pages site. Build command `npm run cloud`, output folder `dist`.
2. Under the repository's Actions tab, turn workflows on. The timer needs no secret.
3. Optional: for faster updates, add a deploy hook for `main`, connect the repository again as a Worker with `updater` as its root folder, and save the hook there as a secret called `HOOK`.

## On your own computer

`npm ci`, then `npm run update`, `npm test`, `npm run build`. The site is in `dist/`.

## Credits

Not made or endorsed by Bandai, OPTCG Sim, OPlayTCG or Limitless. One Piece and its card texts belong to their owners. No card pictures are included: visitors see the ones in their own copy of the sim. Sources and licenses are in `src/licenses.txt`.
