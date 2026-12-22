# Contributing

Thanks for helping with Annotate.js (`@reviewjs/annotate`). Issues and pull requests are welcome.

## Setup

```bash
git clone https://github.com/reviewjs/annotate.git
cd annotate
npm ci
npx playwright install
npm start
```

`npm start` serves the demo at <http://localhost:4200>. The same page is published at <https://reviewjs.github.io/annotate/>.

## What to edit

`annotate.js` is the classic script and the source of the ES module. `annotate.d.ts` is the source of the TypeScript declarations. After changing either, regenerate the published module files:

```bash
npm run build
```

That writes `annotate.mjs` and `annotate.d.mts`. Do not edit those two by hand. `annotate.d.cts` is the small CommonJS type entry and is maintained on its own.

`annotate.min.js`, the compressed file for script tags, is not kept in git. `npm pack` and `npm publish` make it from `annotate.js`. To make it yourself, run `npm run build:min`.

The `VERSION` string in `annotate.js` is copied into the README, `index.html`, `examples/wordpress.php`, and the version assertion in the Playwright tests by `scripts/set-version.mjs` during `npm version`. Change the version through that script rather than editing the copies separately.

## Tests

```bash
npm run test:server      # reference servers, no browser
npm run test:chromium    # the check the GitHub Pages workflow runs
npm test                 # Playwright across the configured desktop browsers
```

Playwright expects the demo server on port 4200. `npm test` starts one when that port is free, and reuses a server that is already running.
