<h1 align="center">Napkin Games</h1>
<p align="center">
<i>Battleships and Dots and Boxes, on one phone, across phones or against the computer</i>
<br />
<b>🌐 <a href="https://napkin.peng.ly/">napkin.peng.ly</a></b><br />
</p>

<p align="center">
<a href="https://napkin.peng.ly/battleships"><img src="screenshot-battleships.png" width="270" alt="Battleships against the computer, halfway through, with two of its ships sunk and your own fleet in the corner" /></a>
<a href="https://napkin.peng.ly/dots-and-boxes"><img src="screenshot-dots-and-boxes.png" width="270" alt="Dots and Boxes against the computer on a 4 by 4 board, with most of the boxes claimed" /></a>
</p>

<details>
  <summary>Contents</summary>

- [About](#about)
- [Usage](#usage)
- [Deployment](#deployment)
- [Configuration](#configuration)
- [Development](#development)
- [Credits](#credits)

</details>

## About

The games you'd normally play on the back of a napkin, in a web app that works on any phone. Battleships and Dots and Boxes so far.

- Play the computer (three levels), pass one phone between you, or play across phones
- Battleships rule presets: Classic, Classic 1967, Russian and German, or mix your own
- Dots and Boxes for 2 to 4 players, from 2×2 to 6×6 boxes, with the Swedish and Icelandic starts too
- Send the other phone a link, a QR code or a five letter code
- Each phone keeps its own fleet, and checks the other one's answers once the game's over
- Drops signal? It picks up where it left off
- Works offline, installs as an app, no account and no ads

---

## Usage

Head to [napkin.peng.ly](https://napkin.peng.ly), pick a game, pick who you're playing and hit Play. The Rules button changes the board and the house rules, and the gear on the home screen has the settings (theme, sound, vibration, your name).

For more than one phone, one of you starts the game and everyone else scans the QR code, opens the link or types the code on that game's page. Joining with the code asks the host to let you in. In Dots and Boxes, if someone's gone for five minutes the rest can carry on without them.

---

## Deployment

There are two halves. The app is static files, and online play needs the relay, a small Cloudflare Worker with one Durable Object per game. Computer and pass-and-play games work without the relay.

### Option 1: Cloudflare

You'll need a Cloudflare account and a domain on it. Set `pattern` and `zone_name` under `routes` in [`src/relay/wrangler.jsonc`](../src/relay/wrangler.jsonc) and the route's `pattern` in [`wrangler.jsonc`](../wrangler.jsonc) to your own, then:

```shell
npm install
npm run build
npx wrangler deploy
npx wrangler deploy -c src/relay/wrangler.jsonc
```

That puts the app and the relay on the same domain, with the relay answering on `/room`.

### Option 2: Docker

There's a light-weight multi-arch image on DockerHub ([`notaflightrisk/napkin-games`](https://hub.docker.com/r/notaflightrisk/napkin-games)) and GHCR ([`ghcr.io/notaflightrisk/napkin-games`](https://github.com/NotAFlightRisk/napkin-games/pkgs/container/napkin-games)). Providing you've got Docker installed, just run:

```shell
docker run -p 8080:8080 notaflightrisk/napkin-games
```

The image is just the app, so for two-phone games build your own with a relay to talk to - `docker build --build-arg PUBLIC_RELAY_URL=https://your.relay .`

### Option 3: From a release

Each [release](https://github.com/NotAFlightRisk/napkin-games/releases) has the built app attached as a zip. Unzip it anywhere that serves static files, and send unknown paths to `404.html` and `/join/*` to `join.html`.

### Option 4: Build from source

Follow the [Development](#development) steps, then run `npm run build`. The site ends up in `build/`.

---

## Configuration

These are all read at build time, and they're all optional.

| Variable                  | What it does                                                            |
| ------------------------- | ----------------------------------------------------------------------- |
| `PUBLIC_RELAY_URL`        | Where the relay lives, if it's not on the same domain as the app        |
| `PUBLIC_PLAUSIBLE_SCRIPT` | A [Plausible](https://plausible.io/) script URL, to count games started |
| `PUBLIC_SENTRY_DSN`       | A Sentry or [Bugsink](https://www.bugsink.com/) DSN, to report crashes  |

The relay reports to its own DSN, passed in when you deploy it - `npx wrangler deploy -c src/relay/wrangler.jsonc --var SENTRY_DSN:<dsn>`.

---

## Development

You'll need [Node](https://nodejs.org/) 22.18 or newer, plus [Git](https://git-scm.com/). It's a [SvelteKit](https://svelte.dev/docs/kit) app, with the relay in `src/relay`.

```bash
git clone git@github.com:NotAFlightRisk/napkin-games.git
cd napkin-games
npm install
npm run dev
```

The dev server is then on [localhost:5173](http://localhost:5173). For two-phone games, run `npm run relay` alongside it and start the dev server with `PUBLIC_RELAY_URL=http://localhost:8787 npm run dev`.

The other scripts you'll want are `npm run check` (types), `npm test` (tests) and `npm run preview` (serve a production build locally). Alternatively, build the container with `docker build -t napkin-games .`

[![Open in VS Code](https://img.shields.io/badge/CodeSpaces-Try_Live-007ACC?style=for-the-badge&logo=vscodium&labelColor=1b2744&link=https%3A%2F%2Fgithub.com%2FNotAFlightRisk%2Fnapkin-games)](https://codespaces.new/NotAFlightRisk/napkin-games)

---

## Credits

##### Contributors

[![contributors badge](https://readme-contribs.as93.net/contributors/NotAFlightRisk/napkin-games?shape=squircle)](https://github.com/NotAFlightRisk/napkin-games/graphs/contributors)

---

<!-- License + Copyright -->
<p  align="center">
  <a href="https://github.com/NotAFlightRisk"><img width="64" src="https://pixelflare.cc/iain/gif/penguin-dance.gif" /></a><br>
  <sup>
    <i>Licensed under <a href="../LICENSE">MIT</a>, © <a href="https://peng.ly">NotAFlightRisk</a> 2026</i>
  </sup>
</p>

<!--
oooh, hello there! hope you're having a nice day :)
   |\__      |\___
 (:> __)X  (:o ___(
   |/        |/
-->
