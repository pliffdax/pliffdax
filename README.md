<p align="center">
  <a href="https://pliffdax.dev">
    <img src="images/desk.svg" width="100%" alt="A snowy desk under a string of warm lights: a polaroid portrait in a Santa hat, a business card, a sticky note, a project folder, an index card and 2027 drawn in the snow.">
  </a>
</p>

<h3 align="center">Projects, short notes and experiments, kept on a desk.</h3>

<p align="center">
  <a href="https://pliffdax.dev"><b>pliffdax.dev</b></a>
</p>

<p align="center">
  <a href="https://github.com/pliffdax" title="GitHub"><picture><source media="(prefers-color-scheme: dark)" srcset="images/readme/github-dark.svg"><img src="images/readme/github-light.svg" width="18" height="18" align="center" alt="GitHub"></picture>&nbsp;github</a>
  &emsp;
  <a href="https://x.com/alleksa" title="X: @alleksa"><picture><source media="(prefers-color-scheme: dark)" srcset="images/readme/x-dark.svg"><img src="images/readme/x-light.svg" width="18" height="18" align="center" alt="X"></picture>&nbsp;x</a>
  &emsp;
  <a href="https://www.instagram.com/pliffdax1/" title="Instagram: @pliffdax1"><picture><source media="(prefers-color-scheme: dark)" srcset="images/readme/instagram-dark.svg"><img src="images/readme/instagram-light.svg" width="18" height="18" align="center" alt="Instagram"></picture>&nbsp;instagram</a>
  &emsp;
  <a href="https://open.spotify.com/user/y3h4fft19azfp9es33dbge0mh" title="Spotify: Pliffdax"><picture><source media="(prefers-color-scheme: dark)" srcset="images/readme/spotify-dark.svg"><img src="images/readme/spotify-light.svg" width="18" height="18" align="center" alt="Spotify"></picture>&nbsp;spotify</a>
  <br><br>
  <a href="https://t.me/Pliffdax" title="Telegram: @Pliffdax"><picture><source media="(prefers-color-scheme: dark)" srcset="images/readme/telegram-dark.svg"><img src="images/readme/telegram-light.svg" width="18" height="18" align="center" alt="Telegram"></picture>&nbsp;@Pliffdax</a>
  &emsp;
  <a href="https://t.me/pliffdax1" title="Telegram channel: @pliffdax1"><picture><source media="(prefers-color-scheme: dark)" srcset="images/readme/telegram-dark.svg"><img src="images/readme/telegram-light.svg" width="18" height="18" align="center" alt="Telegram channel"></picture>&nbsp;channel</a>
  &emsp;
  <picture><source media="(prefers-color-scheme: dark)" srcset="images/readme/discord-dark.svg"><img src="images/readme/discord-light.svg" width="18" height="18" align="center" alt="Discord"></picture>&nbsp;<code>pliffdax</code>
  &emsp;
  <a href="https://discord.gg/cjfdwDsXTK" title="Discord community"><picture><source media="(prefers-color-scheme: dark)" srcset="images/readme/discord-dark.svg"><img src="images/readme/discord-light.svg" width="18" height="18" align="center" alt="Discord community"></picture>&nbsp;community</a>
</p>

<br>

> **Now** &nbsp;·&nbsp; setting up this site from an empty README.

<br>

<details>
<summary><b>About this repo</b></summary>

<br>

The source of [pliffdax.dev](https://pliffdax.dev): a static [Astro](https://astro.build) site with no UI framework and no animation library.

**The desk.** The front page is a desk you can rearrange. Cards are dragged with a small hand-written spring loop (they lean into the pull and slide when thrown), the layout is remembered per visitor, and **tidy up** lines everything up.

**The lamp.** Cards cast their shadows away from one light. Pull the chain in the top bar and the lamp goes out: the light becomes a beam at the cursor, and glow stars stuck to the desk show wherever no card covers them. Clear the desk to read all forty.

**Opening a card.** A note or project lifts off the desk and unfolds into a sheet while everything else slides out of view; the folded corner, a click on the empty desk or <kbd>Esc</kbd> puts it back. The paper's flight runs on the Web Animations API, so it stays on the compositor.

**Notes and projects.** `/notes` and `/projects` are the same desk: cards that don't belong fly off, the rest settle into a grid. Every note and project is also a plain static page.

```sh
npm install
npm run dev       # http://localhost:4321
npm run build     # static output in dist/
```

Pull requests run the required Astro checks and build. Merging into `main`
automatically publishes to the VPS. See [deployment and rollback](ops/README.md).

| What | Where |
| --- | --- |
| Notes | `src/content/notes/*.md` |
| Projects | `src/content/projects/*.md` |
| Socials, one file each | `src/content/socials/*.yaml` |
| “Now” and its history | `src/data/now.ts` |
| Default spots on the desk | `src/lib/layout.ts` |
| Desk engine | `src/scripts/desk.js` |
| Lamp chain | `src/scripts/lamp.js` |
| Glow stars | `src/lib/sky.ts` |
| Winter look: snow, string of lights | `src/scripts/snow.js`, `src/scripts/garland.js` |
| Winter portrait (the usual one is `images/avatar.png`) | `images/avatar-winter.jpg` |
| Desk wood and paper textures | `images/desk/` |
| Link preview image (a screenshot, update by hand) | `images/og.jpg` |
| Picture at the top of this README (card screenshots, update by hand) | `images/desk.svg` |

The wood is [American Walnut Veneer](https://polyhaven.com/a/american_walnut_veneer) from Poly Haven (CC0).

</details>
