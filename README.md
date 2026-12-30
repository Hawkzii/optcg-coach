# Swing Coach

A free, unofficial coach for the One Piece Card Game. It reads finished OPTCG Sim matches (or OPlayTCG replay files), shows the turns that decided them and better lines, and keeps track of the online meta.

Everything runs in the visitor's browser. There are no accounts, and matches and decks never leave their device.

## How it stays up to date

The site is on Cloudflare Pages: https://optcg-coach.pages.dev. Every three hours a small timer (`updater/`) has it rebuilt, and each rebuild runs `npm run cloud`:

| What | From |
|---|---|
| New tournaments and deck lists | [Limitless](https://play.limitlesstcg.com) |
| Card list | [punk-records](https://github.com/buhbbl/punk-records) |
| Rules engine, as it was last Monday, only if it passes the test | [open-optcg](https://github.com/daavoo/open-optcg) |

If a source is down or sends something odd, the last good data stays. To update right now: open the project in Cloudflare and press **Retry deployment**, or push a change here.

## Setting it up again

1. Cloudflare, **Workers & Pages**, connect this repository as a Pages site. Build command `npm run cloud`, output folder `dist`.
2. In that site's settings, add a deploy hook for `main`.
3. Connect the repository again as a Worker with `updater` as its root folder, and save the hook there as a secret called `HOOK`.

## On your own computer

`npm ci`, then `npm run update`, `npm test`, `npm run build`. The site is in `dist/`.

## Credits

Not made or endorsed by Bandai, OPTCG Sim, OPlayTCG or Limitless. One Piece and its card texts belong to their owners. No card pictures are included: visitors see the ones in their own copy of the sim. Sources and licenses are in `src/licenses.txt`.
