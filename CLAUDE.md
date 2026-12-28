# adawable

## Docs

The README is a front page: what adawable is, why, what it does, how to get it, and where to read more. The reference lives in `docs/`, one file to an area. A change to what adawable does changes its doc in the same commit, and its picture when it shows: `bun run screenshots <name>` retakes one.

The same files are the site at https://fatlard1993.github.io/adawable/, built from `site/` by `bun run build:site` and deployed by `.github/workflows/site.yml` on each push that touches them. Link between docs by their relative `.md` paths, which work on GitHub and which the site's build rewrites to its pages. A new page goes in the README's "Learn more" list, which sets the site's order.

## Pictures

No picture shows a real address, hostname, passcode, QR code that carries one, or a real song. They come only from `scripts/screenshots.js`, which runs a throwaway studio of made-up songs and never opens `~/.adawable`. Made sounds are faked there too: ElevenLabs costs money.
