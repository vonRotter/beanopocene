# Beanopocene

A turn-based strategy game about the beans and their planet. Lead one bean people from the first campfire to
the age of electricity, beside two rival peoples on the same small world. Growing changes the planet; you can
heal it too, and caring for it is one of the ways to win. The name plays on *Anthropocene*.

It is a guest game of [Couch Party Island](https://vonrotter.github.io/couch/): it opens from a Game Hall
cabinet with the island's profile, saves per profile, and has a way back. The design, the owner's decisions,
and the milestone plan are in [`docs/design.md`](docs/design.md).

## State: help, levels, and sound (milestone 6)

What works now:

- A new game asks how strong the rivals are. **Easy:** they make three quarters of the work and ideas and never
  start a war (they fight back if you start one). **Normal:** the same rules as you. **Hard:** they start with
  some ideas and work and make a quarter more.
- Four kinds of world (the Garden, the Scattered Isles, the Long Winter, After the Smoke) and five peoples to lead,
  each good at something and bad at something else. A small trophy shows which you have won with, and on what level.
- **Sprout**, an advisor bean, walks a new player through the first turn one step at a time: move the Scout,
  found a city, choose a build, choose research, end the turn. Each step waits for the player and makes the
  button to press glow. Later tips come when the game gets there (meeting a rival, the planet getting sick,
  the ways to win). Sprout can be skipped, and turned on or off in the pause menu.
- Little sounds, made in the browser (no sound files): footsteps, a new city, a finished build, a new idea,
  fights, wonders, war and peace, winning, and what happens to the land. M (or the pause menu) turns all sound off.
- Music, made fresh for each piece, with long rests of wind, waves, and birds between: the age picks the
  instruments, the planet's health the mood, and war adds a drum. The pause menu turns only the music off.

- A world made from a seed: continents, coasts, rivers that run to the sea, hills, mountain ridges, forests,
  marsh, desert, snow, and bonus tiles (berries, fish, clay, stone). The unexplored map is under clouds.
- Towns that grow: every size adds houses, every building and wonder is there to see, and a big city spills over its
  tile onto the fields, hills, and shallows around it.
- Something to find. **Old places** left by the beans who lived here before (a library, a seed store, a watchtower, a
  camp, a beetle meadow) glitter from afar; the first people to come opens one and chooses between two uses of it. Two
  **giants** sleep on a hoard: a fighter can try to push one over, and the card shows the odds. Three **great places**
  of nature give much to the city that works them, and half when the planet is below 60. Each old place you open has
  one of eight pages of the old beans' story; the pages stay with the profile and can be read in the pause menu.
- The sea of the Scattered Isles. **Places at sea** (a sunken boat, a silver shoal, beans adrift on a raft) wait for the
  first boat to come, whose people choose between two uses: something now, or something for good. **Sea routes:** an
  empty boat at a harbour on another island can stay and trade between there and your nearest harbour from then on (+4
  food, work, or ideas each turn for you, +2 for them), until there is a war. The rivals do both, too. A card explains
  it once, with your first boat. An empty boat can explore by itself (K).
- **The Great Beanstalk**, a fourth way to win. The Moon Bean lets a city plant it, and every city can feed it with its
  work until it reaches the moon. It needs a clear sky to grow well, its people choose how to go on at three heights
  (the last one belongs to a sleeping giant), and whoever takes its city takes it too. The rivals grow their own. T, or
  the button in the top bar, shows how tall they all are. `tests/stalk.mjs` plays it in a browser.
- Veterans: a fighter gets a name and a star with its first win, a second star with its third, and for each star you
  choose what it is good at (bold, steady, quick, or healer). It keeps them when it is upgraded.
- Your people start with a seeder, a scout, and a stick-bean. Move them (a path is shown first; click again to
  go), found cities, and choose what each city builds. A walk over several turns takes its next steps when you end
  each turn, so at the start of a turn you see where the bean is and can send it elsewhere or stop it.
- Explore (K, in a Scout's panel): the Scout explores by itself at the end of each turn, toward land you have not
  seen, away from enemy fighters and the land of a people at war with you. It stops and asks for orders when it
  meets a new people or has seen all it can safely reach.
- Cities grow with food and build with work. A finished build does not repeat: the city waits for the next
  choice, so units only appear when you ask for them.
- Research: 20 techs in three ages (Sprout, Steam, Spark) open units, buildings, and Gardener work (R, or the
  bulb in the top bar). Buildings: Granary, Workshop, Leaf Library, Walls, Park, Factory, Wind and Sun Farm, Recycler.
- The Gardener builds farms, mines, and roads, clears forests, and plants new ones.
- Keep working (K, on for every new Gardener): a Gardener with no orders finds work by itself each turn, within 4
  steps of where it stands, the nearest first: farms and mines on worked land, then roads, then new forests while
  the planet is below 90. With nothing useful nearby it waits (its panel says so) instead of walking across the
  map. It never clears a forest, and it does not ask for orders. The rivals' Gardeners keep to the same reach.
- Borders: each city claims the land around it (one ring, two from size 3, three from size 6), drawn in its
  people's colour. Cities work only their own people's land; no city can be founded in another's.
- Two rival peoples think for themselves: they explore with a Scout, found cities, research, build, work their
  land, and guard their cities. Lady Lima's League is slow to war and likes trade; Old Fava's Folk spread fast
  and take chances. On Normal they have the same rules as you (no extra work or ideas), and they see only what
  they have seen. Each researches what it likes (Lima books, medicine, and clean power; Fava bronze, steam, and
  Factories), with a little chance, so no two games go the same way.
- Asks: now and then a leader asks you for something, each ask once a game and only when it makes sense. Lady
  Lima asks you to plant a forest, to build no Factory for a while, to share your library, to send food in the
  dry years, or to teach her an idea. Old Fava asks for work, a race to the Great Pod, a promise to settle away
  from him, a fighter's idea, a city when he has no land left, or a city of his you took. The card says what yes
  and what no will bring; a promise shows on the Peoples card and is checked. Lima can turn cold but never goes
  to war over an ask; saying no to Fava can bring a threat, and a threat a war.
- Fights: pick a fighter and click an enemy to see the odds in words ("likely win", "risky", "likely loss"),
  click again to attack. A beaten bean runs home in a puff of dust. Slingers throw from two tiles away. Beans
  that never fight (Seeders, Scouts, Gardeners) run home from enemy fighters; an empty city at war is taken.
- Peoples (P, or the button in the top bar): peace or war, mood, what each rival remembers, trade deals, peace
  offers. A rival warns you about fighters in its land. Old Fava threatens before a war, and says why: his army
  is much stronger than your fighters near his border, he has no land left, or you said no to him. If the reason
  is gone 20 turns later (you guarded your cities), he backs down. Meeting a people shows each side where the
  other's capital is.
- The planet's health (G, or the globe in the top bar): one meter from 100 to 0 that every people moves. Big
  cities, mines, Factories, steam crawlers, and cleared forests lower it; forests, planted forests, Parks, Wind
  and Sun Farms, and Recyclers raise it. The planet card shows who moves it and what helps; each city shows its
  own footprint. Below 70 come dry years near big cities, below 50 rising seas over low coasts and storms that
  wreck farms and mines, below 30 all of it faster and every city loses a little food. The planet never makes
  anyone lose, and above 70 the land slowly turns back. The sky, haze, and sunlight follow the health, and so
  does the land: trees brown and thin out, rivers and sea turn murky, snow melts from the peaks, and birds and
  whales stay away, worst round the cities that do the harm, and all of it comes back as the planet heals.
- Green Pact: no Factories for either side. The Lima League offers one when the planet starts to suffer; the
  Fava Folk only when the haze is plain to see (and they stop asking after two refusals). Building a Factory
  under a pact breaks it, and every people remembers. A pact also holds back a rival's war of strength.
- War like Civilization, gentler: 13 kinds of units over three ages, among them Beetle riders, Flingers (a
  catapult), Canoes, and Steam boats. Boats carry beans over the water, Steam boats fight at sea and fire at
  the shore, and the rivals ship armies across the water to reach you. An old fighter in a city can be
  upgraded to the newest of its line with the city's work (U).
- Six wonders, one of each in the world: the Great Pod, the Lantern Tower, the Story Tree, the Clockwork
  Hall, the Seed Vault, and the World Garden. The rivals race for them too, and a finished wonder shows on its
  city. When a rival finishes one, a card says who built which wonder, that nobody else can build it now, which of
  your cities lost the race (they keep their work), and what it gives them. When a rival you have met starts a
  wonder you could still build, a message says so (with your turns to go if you are racing for it).
- Planet projects (late Steam Age and Spark Age): four one-time works, each built once per people, in one city:
  River Clean-up (Medicine: dried and flooded land in your borders turns back, +3 health), Seed Drones (Spark:
  up to 8 new forests on open land in your borders), Sun Roofs (Wind and Sun: solar panels on every house, a
  little healing from each city every turn), and Smoke Catchers (Cleaner Cities: half the smoke from your
  Factories, a white cap on the chimney). They are listed first in the city's build choices and on the planet
  card, and each is worth 5 points.
- Retire the Factory: a city with a Factory can close it for good (a button in the city panel; it asks first
  and shows the work lost and the smoke saved). The Factory goes quiet and grows ivy. Lady Lima's League
  retires its Factories when the planet is low or it holds the World Garden; Old Fava's Folk never do.
- A finished World Garden waits for the planet: if health is below 75 the care win waits (the top bar shows
  "🌷 75", the planet card says how fast health is moving), and it comes on the first turn health reaches 75.
- Four ways to win, for every people: by care (the World Garden while the planet's health is 75 or more), by the beanstalk,
  by conquest (every other people's first city), or by points after turn 200. The ways to win card (V) shows
  how far each one is.
- Factories smoke, Wind and Sun Farms turn, and Parks and Recyclers show on the city.
- The game saves at every turn, per Couch profile, and continues after a reload. Older saves are brought up
  to date.

Next (from the design): Sprout's step-by-step help, difficulty levels, sound, and a full play-through.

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
| A Gardener keeps working by itself, a Scout explores by itself, or not | K |
| Upgrade an old fighter (in a city) | U |
| Into a boat / off a boat | pick a bean, click its boat next to the shore; from the boat, click land next to it |
| Research | R (or the bulb in the top bar) |
| Peoples (peace, war, trade, Green Pact) | P (or the button in the top bar) |
| The planet | G (or the globe in the top bar) |
| Ways to win, points, wonders | V (or the trophy in the top bar) |
| Sound on or off | M |
| Pause (Sprout's help, sound, controls) | Esc |

On a controller (`src/ui/pad.ts`): the left stick moves the white ring over the map (let go, and it settles on a tile), A
picks and goes, B is one step back, X is the next thing to do or the end of the turn, Y the next unit, the right stick
zooms, and Start pauses. The D-pad steps between the buttons on the screen, and in a menu the stick does too. The hints
at the bottom and the words in the texts follow what is being used.

## Run it

```sh
npm install
npm run dev        # http://localhost:5173
npm test           # the rules (vitest)
npm run build
# a browser check against a running server (vite preview):
URL=http://127.0.0.1:4173/ CHROME=/path/to/chromium npm run smoke
URL=http://127.0.0.1:4173/ CHROME=/path/to/chromium node tests/sprout.mjs   # Sprout and the levels
URL=http://127.0.0.1:4173/ CHROME=/path/to/chromium node tests/pad.mjs      # a game on the controller alone
URL=http://127.0.0.1:4173/ CHROME=/path/to/chromium node tests/planet.mjs   # the land's look, life, and the music
URL=http://127.0.0.1:4173/ CHROME=/path/to/chromium node tests/worlds.mjs   # choosing a world and a people, and the ice
URL=http://127.0.0.1:4173/ CHROME=/path/to/chromium node tests/finds.mjs   # old places, giants, great places, veterans
URL=http://127.0.0.1:4173/ CHROME=/path/to/chromium node tests/sea.mjs   # places at sea, sea routes, the first boat
```

Pushing to `main` builds and publishes the game to GitHub Pages (`.github/workflows/pages.yml`), at
`https://vonrotter.github.io/beanopocene/`.

## Code

- `src/rules/`: the rules, with no graphics (hexes, the world generator, moving, cities, the turn).
- `src/render/`: the three.js board (instanced tiles and decorations, rivers, sea, clouds) and the pieces.
- `src/ui/`: the HTML layer. `src/game.ts` ties it all together with the input.
- `src/help.ts`: Sprout's steps. `src/ui/sound.ts`: the small sounds; `compose.ts` and `music.ts`: the music and nature.
- `src/island.ts`: tells the Couch island what you have done, once each (`p.<id>.island.from.beanopocene`: `win`,
  `winCare`, `wonder`), so the island can show it. Only with a Couch profile; an older save fills it in.
- `src/couch.ts`: the Couch Party Island link. `src/strings.ts`: every text the player sees.

Built with three.js, TypeScript, and Vite.
