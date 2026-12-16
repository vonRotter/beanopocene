# Beanopocene

A turn-based strategy game about the beans and their planet. Lead one bean people from the first campfire to
the age of electricity, beside two rival peoples on the same small world. Growing changes the planet; you can
heal it too, and caring for it is one of the ways to win. The name plays on *Anthropocene*.

It is a guest game of [Couch Party Island](https://vonrotter.github.io/couch/): it opens from a Game Hall
cabinet with the island's profile, saves per profile, and has a way back. The design, the owner's decisions,
and the milestone plan are in [`docs/design.md`](docs/design.md).

## State: rivals, fights, and peoples (milestone 3)

What works now:

- A world made from a seed: continents, coasts, rivers that run to the sea, hills, mountain ridges, forests,
  marsh, desert, snow, and bonus tiles (berries, fish, clay, stone). The unexplored map is under clouds.
- Your people start with a seeder, a scout, and a stick-bean. Move them (a path is shown first; click again to
  go; walks over several turns carry on by themselves), found cities, and choose what each city builds.
- Cities grow with food and build with work. A finished build does not repeat: the city waits for the next
  choice, so units only appear when you ask for them.
- Research: 20 techs in three ages (Sprout, Steam, Spark) open units, buildings, and Gardener work (R, or the
  bulb in the top bar). Buildings: Granary, Workshop, Leaf Library, Walls, Factory, Wind and Sun Farm.
- The Gardener builds farms, mines, and roads, clears forests, and plants new ones.
- Borders: each city claims the land around it (one ring, two from size 3, three from size 6), drawn in its
  people's colour. Cities work only their own people's land; no city can be founded in another's.
- Two rival peoples think for themselves: they explore with a Scout, found cities, research, build, work their
  land, and guard their cities. Lady Lima's League is slow to war and likes trade; Old Fava's Folk spread fast
  and take chances. They have the same rules as you (no extra work or ideas) and see only what they have seen.
- Fights: pick a fighter and click an enemy to see the odds in words ("likely win", "risky", "likely loss"),
  click again to attack. A beaten bean runs home in a puff of dust. Slingers throw from two tiles away. Beans
  that never fight (Seeders, Scouts, Gardeners) run home from enemy fighters; an empty city at war is taken.
- Peoples (P, or the button in the top bar): peace or war, mood, what each rival remembers, trade deals, peace
  offers. A rival warns you about fighters in its land, and threatens before a war of strength. Meeting a
  people shows each side where the other's capital is.
- The game saves at every turn, per Couch profile, and continues after a reload. Older saves are brought up
  to date.

Next, in order (from the design): the planet's health, wonders and the two victories, then Sprout's
step-by-step help and difficulty levels.

## Controls

| | |
|---|---|
| Pick a unit or city | click it (again to cycle through what stands on a tile) |
| Move | click a tile to see the path, click again to go; right-click goes at once |
| Look around | drag, or WASD / arrow keys; mouse wheel zooms |
| Next thing to do, or end the turn | Space or Enter (or the button) |
| Next unit | Tab |
| Attack | pick a fighter, click an enemy (odds are shown), click again |
| Found a city / fortify / wait | B / F / Z |
| Research | R (or the bulb in the top bar) |
| Peoples (peace, war, trade) | P (or the button in the top bar) |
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
