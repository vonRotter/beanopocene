# Beanopocene

A turn-based strategy game about the beans and their planet. Lead one bean people from the first campfire to
the age of electricity, beside two rival peoples on the same small world. Growing changes the planet; you can
heal it too, and caring for it is one of the ways to win. The name plays on *Anthropocene*.

It is a guest game of [Couch Party Island](https://vonrotter.github.io/couch/): it opens from a Game Hall
cabinet with the island's profile, saves per profile, and has a way back. The design, the owner's decisions,
and the milestone plan are in [`docs/design.md`](docs/design.md).

## State: early build

What works now:

- A world made from a seed: continents, coasts, rivers that run to the sea, hills, mountain ridges, forests,
  marsh, desert, snow, and bonus tiles (berries, fish, clay, stone). The unexplored map is under clouds.
- Your people start with a seeder, a scout, and a stick-bean. Move them (a path is shown first; click again to
  go; walks over several turns carry on by themselves), found cities, and choose what each city builds.
- Cities grow with food and build with work. A city works one ring of tiles around it (two from size 4),
  picking the best free ones. A seeder takes one person, so it needs a city of size 2.
- The two rival peoples (the Lima League and the Fava Folk) have their first cities on the map to be found.
  They do not act yet.
- The game saves at every turn, per Couch profile, and continues after a reload.

Next, in order (from the design): research and buildings, the rivals (thinking, combat, diplomacy), the
planet's health, wonders and the two victories, then Sprout's step-by-step help.

## Controls

| | |
|---|---|
| Pick a unit or city | click it (again to cycle through what stands on a tile) |
| Move | click a tile to see the path, click again to go; right-click goes at once |
| Look around | drag, or WASD / arrow keys; mouse wheel zooms |
| Next unit, or end the turn | Space or Enter (or the button) |
| Next unit | Tab |
| Found a city / fortify / wait | B / F / Z |
| Pause | Esc |

## Run it

```sh
npm install
npm run dev        # http://localhost:5173
npm test           # the rules (vitest)
npm run build
# a browser check against a running server (vite preview):
URL=http://127.0.0.1:4173/ CHROME=/path/to/chromium npm run smoke
```

Pushing to `main` builds and publishes the game to GitHub Pages (`.github/workflows/pages.yml`), at
`https://vonrotter.github.io/beanopocene/`.

## Code

- `src/rules/`: the rules, with no graphics (hexes, the world generator, moving, cities, the turn).
- `src/render/`: the three.js board (instanced tiles and decorations, rivers, sea, clouds) and the pieces.
- `src/ui/`: the HTML layer. `src/game.ts` ties it all together with the input.
- `src/couch.ts`: the Couch Party Island link. `src/strings.ts`: every text the player sees.

Built with three.js, TypeScript, and Vite.
