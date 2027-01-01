# Beanopocene: design

A turn-based strategy game about the beans and their planet. You lead one bean people from the first
campfire to the age of electricity, alongside two rival peoples on the same small world. Growing
changes the planet: forests fall, the air fills with smoke, the coasts flood. You can heal it too,
and caring for the planet is one of the two ways to win.

The name plays on *Anthropocene*, the proposed name for the age in which people became the main force
changing the Earth.

It is a guest game of Couch Party Island: it opens from a Game Hall cabinet with the island's
profile and has a way back. Like Couch, it is meant to teach children a genre (here the "4X"
strategy game: explore, expand, exploit, exterminate), so it is accessible, but not necessarily easy.

## Decisions so far (from the owner)

| Question | Answer |
|---|---|
| History | Invented bean history with real echoes (a Great Pod, Bean Bronze, a Seed Vault) |
| The footprint | A core mechanic, gentle: growth changes the map, healing is possible, a care victory |
| First milestone | A small world, 2 computer rivals, about 3 eras, a few wonders, simple diplomacy, 2 victories, 45 to 60 minutes |
| Look | A tilted 3D toon hex board in three.js |
| Language | English; every text in one file so Norwegian can be added later |
| Audience | The same children as Couch; step-by-step help in the first match; easy, normal, and hard rivals |
| Couch | Shared profiles and a back button; the Game Hall cabinet goes in right away with an early build |

## The genre lesson

The skills a child practises here are the ones the genre asks for:

- **Planning ahead:** a city takes several turns to build a thing; a tech takes several turns to learn.
- **Trade-offs:** food or work, growth or the planet, peace or a bigger empire.
- **Reading a map:** terrain, rivers and hills, where to settle, where the rivals are.
- **Cause and effect over time:** a factory helps now and costs later; a park costs now and helps later.

## One turn

1. Each of your units can move (and act) once.
2. Each city grows, builds, and adds to your research.
3. You press **End turn**. The rivals take their turns, and the planet reacts.

Nothing happens while you think. There is no timer.

## The world

A hex map of about 30 by 20 tiles (pointy-top hexes), made from a seed: two or three landmasses,
coasts, a few rivers, hills, and mountain ridges. The unexplored world is hidden under clouds.

| Terrain | Food | Work | Notes |
|---|---|---|---|
| Meadow | 2 | 0 | best for farms |
| Plains | 1 | 1 | |
| Forest | 1 | 2 | heals the planet while it stands; slows movement; can be cleared or planted |
| Hills | 1 | 1 | +50 % defence; mines (+2 work) |
| Mountains | 0 | 1 | cannot be entered in milestone 1 |
| Desert | 0 | 1 | |
| Snow | 0 | 0 | |
| Marsh | 1 | 0 | slows movement |
| Coast | 1 | 0 | +1 idea; boats |
| Ocean | 1 | 0 | boats only |

A **river** along a tile adds 1 food and lets cities there grow faster. A few tiles carry a
**bonus** (berries, fish, clay, stone) with +1 of one yield.

## Three yields

- **Food** grows a city. A city of size N works N tiles around it (the city picks; the player can
  pin tiles later).
- **Work** builds units, buildings, and wonders.
- **Ideas** pay for research. There are no coins in milestone 1.

## Eras and research (bean history, real echoes)

About 20 techs in three eras. Each opens units, buildings, or improvements.

- **Sprout Age** (stone to bronze): Gathering (known at start), Fire Keeping, Farming, Clay Pots,
  Stone Tools, Reed Boats, Leaf Letters (writing), the Wheel, Bean Bronze.
- **Steam Age** (industry; the footprint grows fast): Ironwork, Steam Power, Factories, Rails,
  the Bean Press (printing), Medicine, Rifles.
- **Spark Age** (electricity and repair): Spark (electricity), Wind and Sun, Recycling, Cleaner
  Cities, Living Planet (opens the World Garden).

## Worlds and peoples

Every game used to begin the same way: one kind of world, and a people with no character of its own. A new game now
lets you choose both (`src/rules/worlds.ts`; the choice is remembered per profile). The Garden with the Bean Folk is the
game as it was, turn for turn, and an older save is one of those. The rivals keep their own characters everywhere.

| World | What is different | What it asks of you |
|---|---|---|
| The Garden | nothing | the basics |
| The Scattered Isles | an island for each people (at least 48 tiles) and three small free ones, with as much land in all as the Garden; places at sea and sea routes ([The sea of the Isles](#the-sea-of-the-isles)); the peoples meet when your boat finds them, or when a rival that knows Reed Boats comes by canoe (from turn 53) | boats early: a home island is full after seven or eight cities, and what floats goes to the first who comes |
| The Long Winter | ice over everything beyond 0.4 of the way to the poles; from turn 15 one tile thaws each turn, from the middle outwards, two while health is below 50. The tile tip says what is under the ice | plan for land that is not there yet; a sick planet gives land faster, at the usual price |
| After the Smoke | health starts at 54, and about half the meadows, plains, and forests are worn (`was`); from health 60 one tile a turn comes back, two from 70, three from 80 | heal early, among dry years, to have good land at all |

| People | Good at | Bad at |
|---|---|---|
| The Bean Folk | nothing special | nothing |
| The Wayfarers | Scouts, Seeders, and Gardeners +1 move; a Seeder costs 20; know Reed Boats | cities need 25 % more food to grow |
| The Kiln Folk | +1 work on every mine; know Fire | mines and Factories harm the planet 1.5 times as much |
| The Story Tellers | +1 idea in every city; know Fire | fighters cost 30 % more |
| The Grove Keepers | forests +1 food (−1 work); Gardeners twice as fast; know Farming | no farms, no Factories |

A win is remembered as a small trophy on the world's and the people's card, with the hardest level won
(`src/record.ts`). Nothing is locked behind it.

**Measured** (the simulator with the player's side played by the computer, 16 seeds a line, 200 turns; "builder" has
Lady Lima's mind). Care wins for the builder on Normal, 12 to 15 of 16 on every world and with every people. On Hard,
where the computer wins about half:

| Hard, builder | wins for you |
|---|---|
| Garden: Bean Folk / Wayfarers / Kiln Folk / Story Tellers / Grove Keepers | 7 / 6 / 7 / 7 / 9 |
| Isles / Long Winter / After the Smoke, Bean Folk | 4 / 9 / 7 |

The Isles on Hard were the hardest of these; why, and what was done about it, is in
[The sea of the Isles](#the-sea-of-the-isles) (that table is from before). The Grove Keepers first had their extra food without losing work, and won 16 of 16
on Normal at turn 114 instead of 143; the lost work and the ban on farms brought that to 15 of 16 at turn 130.

## Old places and great places

Exploring only took clouds away: there was nothing under them that a player could use at once, or want to get to
before a rival. Now there is (`src/rules/finds.ts`).

**Old places** were left by the beans who lived here before. About nine on a map, shared out so that every people has
as many near it. The first bean to come opens one, and its people choose between two uses. A Scout that explores goes
to one it can see first, stops there, and asks. The rivals open what their Scouts reach (Lady Lima reads, plants, and
lets the beetles graze; Old Fava takes the stones and the food).

| Place | One use | The other |
|---|---|---|
| Library | +25 ideas | +25 work in the nearest city |
| Seed store | the nearest city grows by one | up to 4 new forests around it, +2 health |
| Watchtower | see 5 steps around | see where the two nearest old places are |
| Camp | a Seeder joins you | +30 ideas |
| Beetle meadow | a Beetle rider joins you | +13 ideas, +2 health |

**Giants.** Two giant snails sleep far from every start on a hoard (+35 ideas, +35 work, and a star). Only a fighter can
wake one. The card shows the odds: a first Stick-bean wins less than one time in three, a Slinger or a rider about
half. A loser runs home with 1 health, and the giant stays tired for a few turns (it gets 1 health back each turn), so
two or three beans together do better than one. The rivals leave the giants alone.

**Great places.** Three of five on each map, on ground that suits them, in different peoples' parts of the world: the
Oldest Tree (+2 food, +2 ideas), the Warm Terraces (+4 food), the Humming Crystals (+4 ideas), the Singing Stones (+2
work, +2 ideas), and the Wind Bridge (+4 work), for the city that works them. The first people to see one gets 15
ideas. They give half, and lose their colour, while the planet is below 60. Nothing is built on them.

**The old beans' story** has eight pages, one for each old place opened, always in order. The pages read stay with the
profile, so the story goes on in the next game.

**Measured** (the simulator, the player's side played by the computer as a builder, 24 seeds a line, the same seeds with
and without all this): on Hard it wins 37 games of 120 with them and 46 without, on five kinds of game; on Normal 22 of
24 and 18 of 24. Neither difference is larger than luck can make it. Each people opens two or three old places.

## The sea of the Isles

The Scattered Isles used to be the Garden with water in between: a boat was good for war, and nobody else ever built
one. Now the sea of this world holds two things to do (`src/rules/sea.ts`; the other worlds have neither).

**Places at sea.** Six on a map, two different ones in each people's part of the open sea, two or three steps off the
shore. They glitter like the old places. The first boat to come chooses:

| Place | Now | For good |
|---|---|---|
| The sunken boat (one of those the old beans left in; it holds a page of their story) | +30 work in the nearest city | a reef: fish on this tile (+2 food), +2 health |
| The silver shoal | the nearest city grows by 2, the planet loses 2 | 3 new fishing grounds around it (+2 food each) |
| Beans adrift | a Seeder joins you, in the boat (if there is room) | +30 ideas |

The card says whether your cities reach the tiles that would change, so the choice is a real one: a reef nobody can
fish is only good for the planet.

**Sea routes.** A boat with nobody in it that lies at a harbour on another island can stay there and trade: it is no
longer yours to send about, and from then on it sails between that harbour and the nearest one of yours that starts no
route yet. It carries food, work, or ideas: +4 each turn for the harbour that opened the route, +2 for the other. The
city that opened it can change the cargo. There is one route between two peoples, so it matters who opens it, and one
between islands of your own. A route ends when the two peoples go to war or a harbour changes hands, and it stops while
an enemy's fighting boat lies in its way. On the map it is a line of buoys in its people's colour, with a little sail
boat going to and fro that shows its cargo.

**The rivals** do both. In peace each keeps one boat while there is something at sea for it: it brings Seeders to free
islands when home is full (Old Fava more than Lady Lima, who wants only five cities), goes to places at sea it has
seen, opens routes (to you, or between its own islands), and explores. Until turn 45 they stay in their own part of the
sea. Lady Lima leaves the wreck to the fish, spares the young ones, and listens to the beans adrift; Old Fava takes. Her
routes carry ideas, his work.

**For a newcomer** one card with three lines comes with the first boat (once for each profile). An empty boat can
explore by itself (K), like a Scout, and stops at anything that glitters.

**Why the Isles were lost on Hard, and what was done** (the simulator; the player's side is played by the computer, which
is not a person). Good play here is a player with Lady Lima's order of building who wants up to ten cities and goes
straight for the World Garden. On Hard it won 118 of 300 games on the Isles and 196 of 300 on the Garden. Nearly every
loss was Lady Lima's World Garden, around turn 110. It was not attacks (one city lost in 60 games), hunger, or slow
boats (nobody built any), and not the late meeting either: with the peoples meeting on turn 11 it did no better (15 of
100, against 17 for the plain builder). It was room. The Isles had the least land of the four worlds (40 % of the map;
the others 46 to 50 %). A player who stops at five cities does about as well on both worlds (27 and 33 of 100). Allowed
ten, it finds ten on the Garden and wins 62 of 100, but only eight on the Isles, and 39 of 100. So the Isles now have as
much land as the Garden. Bigger free isles in the same amount of land made it worse (42 and 37 of 100), because the home
islands shrank.

| Hard, Bean Folk | before | now |
|---|---|---|
| Isles, good play | 118 of 300 | 177 of 300 |
| Isles, good play that goes to sea early | (86 of 200) | 179 of 300 |
| Isles, good play, more land but nothing to do at sea | | 103 of 200 |
| Isles, builder as in the table above | 17 of 100 | 23 of 100 |
| Isles, careless (gives orders one turn in three) | 1 of 100 | 2 of 100 |
| Garden, good play | 196 of 300 | the same, game for game |
| Long Winter / After the Smoke, good play | 70 / 73 of 100 | the same, game for game |

On the other levels of the Isles: Normal, good play 53 → 57 of 60, careless 11 → 11; Easy, 60 → 60 and 40 → 37. What a
route brings hardly moves these numbers (8 a turn instead of 4: 47 and 46 of 100): a route is worth having, but it does
not decide a game. The price of the land: the water between two home islands is 2 tiles wide at the middle of the
range, where it was 3. An older save keeps its map, and has routes but no places at sea.

## Veterans

A fighter with five wins used to be the same as a new one. Now the first win gives it a name and a star, the third a
second star, and for each star its people choose something it is good at (`src/rules/vets.ts`): bold (+25 % attack),
steady (+25 % defence), quick (+1 move), or healer (+2 health each turn for itself and its friends beside it). It keeps
them when it is upgraded. The odds shown count them. The rivals' beans earn stars too: Lady Lima's become steady, then
healers; Old Fava's bold, then quick.

## Units

Beans with tools and outfits. Units are defeated without injury: a beaten bean drops its tool and
runs home in a puff of dust.

| Unit | Tech | Attack / defence / moves | Does |
|---|---|---|---|
| Seeder | (start) | – / 1 / 1 | founds a city (uses up the unit) |
| Gardener | Farming | – / 1 / 1 | builds farms, mines, roads; clears or plants forest |
| Scout | (start) | – / 1 / 3 | explores |
| Stick-bean | (start) | 2 / 2 / 1 | basic fighter and guard; becomes a Bronze guard, then a Rifle bean |
| Slinger | Stone Tools | 3 / 1 / 1 | throws from 2 tiles away; becomes a Flinger |
| Beetle rider | the Wheel | 3 / 1 / 2 | quick attacker; becomes a Steam crawler, then a Spark rover |
| Canoe | Reed Boats | – / 1 / 3 | carries 2 beans over water; never fights; becomes a Steam boat |
| Bronze guard | Bean Bronze | 2 / 4 / 1 | strong defender |
| Flinger | Ironwork | 6 / 1 / 1 | a catapult: throws from 2 tiles away |
| Steam crawler | Steam Power | 9 / 4 / 2 | strong attacker; smoky |
| Steam boat | Steam Power | 6 / 5 / 4 | carries 3 beans, sinks boats, fires at the shore |
| Rifle bean | Rifles | 5 / 7 / 1 | strong defender |
| Spark rover | Spark | 12 / 9 / 3 | fast, strong, clean |

### War over the water (as built)

- Boats are built only in cities by the water, go on water, and come into their people's harbours. A bean
  steps into a boat from the shore or a harbour (it costs a move); the boat carries it; it steps off onto
  land next to the boat. Paths for beans never cross water on their own.
- At sea only fighting boats defend: beans riding in a boat do not. A Steam boat fights other boats, and
  fires at the shore like a throw (three rounds; it cannot be beaten that way). Beans hit boats only by
  throwing. A beaten boat's beans swim home; a Canoe chased by a fighter goes home with its beans.
- Boats never take cities.
- Rivals across the water gather an army at the harbour nearest to your city, build a boat there, sail to
  your shore, and march inland. In tests on four maps where the rival was across the water, all four landed
  an army within 60 turns of war, and two of them took a city.

### Upgrades

An old fighter standing in one of your cities can become the newest unit of its line that your people
know (it may skip a step). It costs the city's stored work: the new unit's cost less half of the old one's,
and it uses the unit's turn. Rivals upgrade their fortified guards when their cities have the work.

Combat compares attack and defence (with terrain, fortifying, and health) and has a little chance.
Before attacking, the game shows how likely a win is in words ("likely win", "risky",
"likely loss").

## Cities

A city grows with food, builds one thing at a time, and works the tiles around it (one ring at
first, two rings from size 4). It shows on the board as a town that
grows with everything that happens to it (`src/render/townplan.ts` says where things stand, `src/render/town.ts` how
they look):

- **Every size adds houses**: three for each size up to 10, two after that. From size 4 the oldest are built two
  storeys high, from size 8 three. The hall grows too, and the square gets a well (3), market stalls (5), and a
  fountain (8).
- **Every building and wonder stands there**, on a lot of its own. Walls run around the city's own tile, with a gate
  toward each side the town can grow to.
- **It spills over its tile**, mostly from size 4 or 5: onto the land around, up hillsides, to the foot of mountains, and
  over the shallows on stilts. Trees and stones give way. Roads, rivers, fields' and tiles' middles, mines, old places,
  and great places stay free, so the board can still be read. It is only the look: the rules count the city as one tile.
- **Nothing moves about**: a town adds at its edge. A new building takes the place of a house or two, which move to the
  edge. New things rise out of the ground.

Buildings in milestone 1: Granary (food), Workshop (work), Leaf Library (ideas), Walls (defence),
Market Hall (happiness, later), Factory (much more work, smoke), Park (heals, a happier city),
Wind and Sun Farm (clean work; replaces a factory's smoke), Recycler (less smoke from the city).

## The footprint

The whole planet shares one **planet health** meter, from 100 (fresh) down to 0. Every people
on the planet affects it.

- **Lowers it:** cities above size 4, mines, factories, steam units, clearing forests.
- **Raises it:** standing forests, planting forests, parks, Wind and Sun farms, recyclers, the
  Seed Vault.

What happens when it falls (gentle, never a loss on its own, always reversible):

| Health | What changes |
|---|---|
| below 70 | dry years: now and then a meadow near a busy city dries to plains, a plains tile to desert |
| below 50 | rising seas: low coast tiles turn to marsh; storms can wreck a farm or mine |
| below 30 | everything above happens faster, and every city loses a little food |

Healing reverses it: with health above 70, dried and flooded tiles slowly turn back. The sky and the
light change with the health, from clear and blue to hazy and brown, so the state is always
visible without reading a number.

The land shows it too (`src/render/wear.ts`; only for the eye, no rule reads it). Each tile has a wear from
0 to 1: the planet's part (from health 90 down to 15), and more of it within 4 steps of a city that harms,
or less round one that heals. With wear, trees turn brown and then bare one after another, flowers go,
rivers and sea turn murky, snow melts from the peaks, and the sea stands a little higher; it all comes back
the same way. A city with dirty air has haze over its roofs. Birds fly while health is 55 or more (one,
two, or three flocks) and whales come up from 65. A dry year, a flood, a storm, and healing land play on
their own tile, each with a sound.

Sound (`src/ui/compose.ts`, `src/ui/music.ts`): each piece of music is written anew (a tune in three
turns, about a minute), with 35 to 80 seconds of only wind, waves, and birds between two. The age picks the
instruments (kalimba, reed, bells), health the scale and pace, and war adds a drum.

The rivals have a stance toward the planet. One of them cares and will propose a **Green Pact**;
the other does not, at first.

### How it is tuned (milestone 4)

All numbers are per turn and live in `src/rules/planet.ts`.

| Source | Effect |
|---|---|
| each person in a city above size 4 | −0.012 (halved by Cleaner Cities, halved again by a Recycler) |
| a mine (charged to the nearest city within 3 tiles) | −0.01 |
| a Factory | −0.3 (a Wind and Sun Farm in the same city leaves a quarter; a Recycler halves it) |
| a steam crawler | −0.03 |
| every forest tile on the planet | +0.0025 |
| Park / Wind and Sun Farm / Recycler | +0.03 / +0.03 / +0.02 |
| clearing / planting a forest (once) | −0.8 / +0.4 |

In simulations (`playTurn` for all three peoples over 200 turns, seeds 42, 2026, 777), a world where nobody
builds Factories sits between about 54 and 73 from turn 125 on. A world where the player builds like the
Fava Folk dips to 32–57 around turns 100–150 (the Steam Age) with dry years, floods, and storms, and climbs
back to 44–93 by turn 200 as Wind and Sun Farms and Recyclers arrive (the Spark Age). Stage changes going
up need 3 points more than going down, so the messages do not flicker.

The Green Pact: neither side builds Factories. The Lima League agrees whenever its mood is 0 or better and
offers one to a friend (mood 1 or better) once health is below 95; the Fava Folk agree when health is below 50 (or they are very friendly)
and offer only then. A rival waits 25 turns between offers and stops after two refusals; you can always
ask. Building a Factory under a pact ends every pact: mood −4 with pact holders, −1 with the others, and a
note they all keep. A rival under a pact does not start a war of strength (anger still can).

## Planet projects

Late in the game the planet's fate is mostly set by Factories already built, and a player who wants the care
win had little to do but wait. Planet projects give that player things to build, each one visible.

Each is built like a building, once per people and in one city at a time, and then works for the whole people.
They are listed first in the city's build choices, the planet card lists them, and each is worth 5 points.
Numbers live in `src/rules/projects.ts`.

| Project | Opened by | Cost | What it does | Where you see it |
|---|---|---|---|---|
| River Clean-up | Medicine (Steam) | 180 | dried and flooded land in your borders turns back at once; +3 health | the tiles change |
| Seed Drones | Spark | 220 | up to 8 forests on open meadow or plains in your borders (not worked tiles), +0.4 each | new forests |
| Sun Roofs | Wind and Sun | 240 | +0.02 health a turn for each of your cities | solar panels on the houses |
| Smoke Catchers | Cleaner Cities | 200 | your Factories make half the smoke | a white cap, paler smoke |

**Retire the Factory.** A city with a Factory can close it for good: it loses the Factory's work and stops its
smoke, and can never build one again. It is a choice the player makes in the city panel, which says what is
lost and what is saved (smoke per 10 turns) before asking. A retired Factory stays on the city, quiet, with
ivy and a tree on the chimney. Lady Lima's League retires its Factories when it holds the World Garden and
health is below 75, or when health is below 30. Old Fava's Folk never do.

**The World Garden waits.** A finished Garden with health below 75 does not win yet. The top bar shows
"🌷 75", the city and the planet card say what it waits for and how fast health is moving, and the Garden
shows buds instead of flowers. The care win comes on the first turn health is 75 or more.

**Keep working.** Every new Gardener has Keep working on (K, or the button in its panel; older saves load with
it off). A Gardener with no orders finds work by itself each turn, using the rivals' Gardener thinking: farms
and mines on tiles its cities work, then a road toward the nearest own city, then a new forest while health is
below 90, never next to a city. It never clears a forest, and it never asks for orders, so turns stay quiet.
Ordering it yourself always comes first. It only takes work within 4 steps of where it stands (GARDENER_REACH,
the nearest first, a tile it can walk to); with nothing useful nearby it waits on its own land, and its panel
says so, instead of walking across the map. The rivals' Gardeners follow the same rule.

**The rivals.** Lady Lima builds every project, early in her list. Old Fava builds only River Clean-up, late.

### How it played (simulator, 30 seeds a setting, 200 turns)

Before and after this change, with the player's side played by the computer:

| | Before | After |
|---|---|---|
| Turns from the Garden to the care win (builder player, median) | 27 (1 in 10 games: 57 or more) | 0 (1 in 10: 26 or more) |
| The same, expander player | 55 | 15 |
| Health at turns 100 / 125 / 150 (builder player) | 65 / 43 / 46 | 77 / 61 / 73 |
| Wins (builder player) | you care 17, Lima care 9, Fava points 3, you points 1 | you care 24, Lima care 6 |
| Wins (expander player) | you points 16, Lima care 8, Lima points 5, Fava points 1 | Lima care 27, you points 2, Fava points 1 |
| Gardener prompts per 100 turns | 66–73 | 0 |
| City-turns after turn 120 with nothing left to build | 95% | 89% |

The care win now comes sooner and more often, also for Lady Lima against a player who builds Factories. A
long wait still happens when a rival's Factories keep health low after the player has built every project.

### Orders that carry over (owner's play-test, December)

- **Walks step at the end of the turn.** A walk over several turns used to take its next steps at the start of
  the next turn, before the player could change it. Now End turn first walks every bean on the way somewhere
  (`walkOn`, in `yourTurnEnds`), then Scouts that explore, then Gardeners that keep working, and only then the
  rivals move and the world turns (`worldTurn`). At the start of a turn a bean on the way stands where it stopped,
  with its moves, its path shown when picked, and Stop walking in its panel. A bean that already walked this turn
  has no moves left, so it never walks twice. Beans on the way do not count as waiting for orders.
- **Explore (K) for Scouts.** Off until turned on. At the end of the turn the Scout walks, a step at a time, to the
  nearest seen land tile that would show unseen tiles (a little further for a much better view), over seen land,
  keeping off the land of a people at war with you and every tile a visible enemy fighter could reach in a turn.
  It stops, turns Explore off and says so when it meets a people you had not met, or when nothing is left it can
  safely reach. A walk you give it comes first.
- **A rival's wonder.** The finished wonder is a card, not a short message, so it is not missed among the other
  news of the rivals' turn. A rival starting any wonder is an event now (before, only the World Garden); the
  player hears of it when it is a people they have met and a wonder they can build.
- **Gardeners work near home** (above). In the simulator (30 seeds a setting, player played by the computer),
  the longest walk from where a Gardener became free to its next job fell from 11 to 17 tiles to 4 to 7, and
  walks over 6 tiles from 4 to 57 (per setting and people, 30 games) to 0 to 3. Gardeners do fewer jobs (Normal builder: you
  100 → 92, Lima 68 → 63, Fava 74 → 61 a game), since far fields now wait for a Gardener near them. Wins and
  health stayed about the same (Normal builder: you care 22, Lima care 8 before and after; median health at
  turn 125: 59 → 56; Normal expander 34 → 34; Hard builder 75 → 75).

## Diplomacy (simple)

Each rival is at **peace** or at **war** with you. From peace, you can propose a **trade deal**
(both get +1 idea per city connected by road or coast) or a **Green Pact** (both promise to build
no new factories; breaking it angers every rival). Rivals remember what you did and say so.

The rivals, each a bean people with a leader and a personality:

- **The Lima League**, led by Lady Lima: builders and planners; likes pacts; slow to war.
- **The Fava Folk**, led by Old Fava: proud and quick to expand; takes chances in war.

### How the rivals think (milestone 3)

- **What they know:** only tiles they have seen. Each starts with a city, a stick-bean on guard, and a Scout
  that explores. Peoples that have met know where each other's capital is (both ways).
- **Cities:** a guard in every city first (two from size 6); a Seeder while there is good land and fewer
  cities than they want (Lima 5, Fava 6); Gardeners (one for every two cities); then buildings in their own
  order (Lima: granary and library first; Fava: workshop and walls first). Fighters never exceed the guards
  plus, at war, a small army of about one for every two cities: no crowds.
- **Mood toward you:** fighters in their land annoy them (a warning first); quiet years at peace and a trade
  deal mend things. Lima goes to war only when angry (mood -6); Fava at mood -4, or after a threat (see
  "Rivals with their own minds" below for how that works now).
- **At war:** they attack what is in reach when the odds are good enough (Lima 60%, Fava 40%), or when
  friends stand next to the target (each try wears the defender down); Slingers always throw; empty cities
  are walked into. After 8 turns of war they offer peace when losing, or now and then anyway.
- Rivals keep the peace with each other in this milestone.

### Rivals with their own minds (as built, after milestone 6)

Measured with a headless simulator (the rivals' own code playing you), the rivals hardly ever went to war with a
player who plays: Fava's war of strength needed 1.5 times your *whole* strength, which a guard in each city
prevents. Both rivals researched the cheapest tech they could, so every game had the same order, and they asked
you for nothing. Now:

- **Research by liking** (`LIKES` and `chooseResearch` in `rules/ai.ts`): a tech's cost is divided by how much
  the rival likes it (a step toward a liked tech is liked at 0.6 of it), times a seeded chance of 0.6 to 1.4; one
  choice in seven is pure curiosity (the cheapest, by chance). Lima likes Leaf Letters, Medicine, and Wind and
  Sun; Fava likes Bean Bronze, Steam Power, Factories, and Wind and Sun (it makes work).
- **Threats and war** (`think`, `sense`, `threatHolds`): Fava compares his army (attack plus defence of his
  fighters) with your guard near his border (2 for each of your cities within 5 tiles of one of his, plus your
  fighters within 2 tiles of those cities). He threatens when his army is 1.5 times that guard ("you look
  weak"), or 1.25 times it when he knows no place left to settle (land hunger), with a chance each turn of twice
  his boldness, from turn 40. A no to some of his asks is a threat too (1.25 times). The war comes 8 to 20 turns
  after the threat, only if the reason still holds; after 20 turns he backs down and says so. No threats under a
  Green Pact, after he got what he asked for (30 or 50 turns), or for 30 turns after a peace. Easy rivals never
  threaten or start a war.
- **Asks** (`rules/asks.ts`): each once a game, from turn 20, at most one every 15 turns per rival, at peace, and
  never while a promise to that rival runs. The card shows the leader's words, a line for yes and a line for
  no, and two buttons.

| Leader | Ask | When | Yes | No |
|---|---|---|---|---|
| Lima | plant a forest | health below 97, you know Farming | a promise for 25 turns: a new forest in your land brings 25 ideas | mood −1 |
| Lima | no new Factory | you know Factories, no Green Pact with her | a promise for 20 turns: kept, 30 work to your capital; broken, mood −3 and no trade deal | mood −1 |
| Lima | share libraries | both have a Leaf Library, she likes you | 30 ideas for you and 30 for her | mood −1 |
| Lima | food in dry years | health below 70, a city with 15 food | that city gives her 15 food, mood +2 | mood −1 |
| Lima | teach an idea | turn 25, a tech you know she could learn next | she learns it and sends 15 ideas, mood +2 | mood −1 |
| Fava | 20 work | turn 30, his army at least your border guard | 20 work to him, no threats for 30 turns | mood −2 and a threat |
| Fava | race to the Great Pod | both know Bean Bronze, nobody has the Pod | the loser gives the winner 30 work (nobody wins if Lima builds it) | mood −1 |
| Fava | settle away from him | your Seeder within 4 tiles of his city | a promise for 30 turns: no new city within 5 tiles of his | mood −2 |
| Fava | teach a fighter's idea | turn 30, a tech that opens a fighter he could learn next | he learns it and pays 30 work | mood −1 |
| Fava | a city (land hunger) | no land left, a small city of yours near him | the city is his, no threats for 50 turns | mood −2 and a threat about land |
| Fava | a city back | you hold a city his people founded | it goes back, no threats for 50 turns | mood −2 and a threat |

  Lima's mood never falls below −4 because of an ask (she goes to war only at −6), so she turns cold but never
  fights over one. A broken promise to Fava about settling is a threat. On Easy, a no is only a worse mood.
- Saves stay version 7: a save without the new stance fields gets them on load (a threat from the last 20
  turns is kept as a threat for being stronger).
- **Measured** (the simulator, seeds 1–30 for each line, 200 turns; "you" played by the rivals' own code with
  Lima's mind (builder) or Fava's (expander); it guards each city but never answers a threat by guarding more,
  so the war numbers are an upper end for a player who listens; asks answered half yes, half no):

| | before | after |
|---|---|---|
| distinct rival tech orders (first 15 techs, 60 per line) | 1 (4 on Easy) | 52–59 |
| games with a war, Normal builder / expander / Hard / Easy | 1 / 0 / 4 / 0 of 30 | 8 / 17 / 13 / 0 of 30 |
| war fights involving you, Normal builder (all 30 games) | 0 | 133 (in 7 games) |
| diplomatic messages per 100 turns (active player) | 1.2–1.9 | 5.6–7.9 |
| asks per game (active player / passive player) | 0 | 5.9–7.3 / 2.3 |
| kinds of unit built by anyone (of 13), Normal builder | 7 | 9 |

  Always saying yes: 5 of 30 Normal builder games had a war; always saying no: 9 (11 of 15 wars came after a
  no). The "a city" and "a city back" asks are rare (in 1 to 7 of 30 games): the map seldom runs out of land.
  A side effect of research by liking: Fava learns Steam Power and Factories about 10 to 15 turns sooner, so
  the planet's Steam Age dip is deeper (median health at turn 125: Normal builder 43 → 38, Easy 57 → 38) and
  care wins on Easy fell from 23 to 14 of 30 games (Normal builder 26 → 24).

## Wonders

One of each in the world; the first people to finish one gets it.

| Wonder | Real echo | Effect |
|---|---|---|
| The Great Pod | the pyramids | +25 % work in its city |
| The Lantern Tower | the lighthouse of Alexandria | +1 idea in every city of its people by the water |
| The Story Tree | the library of Alexandria | a free tech, +2 ideas in its city |
| The Clockwork Hall | the first factories | +1 work on every mine its people work |
| The Seed Vault | the Svalbard seed vault | +0.25 planet health every turn |
| The World Garden | (victory) | build it to win by care |

### As built (milestone 5)

- Techs open them: Reed Boats → Lantern Tower (90 work), Bean Bronze → Great Pod (120), Leaf Letters → Story
  Tree (140), Medicine → Seed Vault (220), Factories → Clockwork Hall (260), Living Planet → World Garden
  (600). They are in `src/rules/wonders.ts`.
- Changes from the first plan, decided while building: there are no boats yet, so the Lantern Tower brings
  ideas by sea instead of moving boats; the wonder library is the Story Tree, because "Leaf Library" is
  already a city building; and the Seed Vault gives +0.25 a turn, because +1 would hold the planet at 100
  and make the footprint meaningless.
- When one people finishes a wonder, every other city building it stops and keeps its work. A wonder goes
  with its city when the city is taken. The Story Tree's free tech is the one being researched (or the
  cheapest one open).
- The Lima League builds the Story Tree, the Seed Vault, and the World Garden; the Fava Folk the Great Pod,
  the Clockwork Hall, and the Lantern Tower. A rival builds one wonder at a time per kind and only in a city
  that can finish it within 40 turns. When a rival starts the World Garden, its leader says so.
- Pacing: the Steam Age techs cost 1.4 times and the Spark Age 1.7 times the first numbers, and Living
  Planet 1100 ideas, so the tree lasts the 200 turns. In simulations against a player with one city, the
  Lima League wins by care between turns 169 and 190 in three of five seeds, and the other two end on
  score at turn 200. With everyone building Factories, the planet now bottoms out at about 17 around turn
  125 (all of stage 3) before the Spark Age repairs it.

## The Great Beanstalk

Two things were weak late in the game. After turn 120, a city had nothing left to build in 89 % of its turns
([How it played](#how-it-played-simulator-30-seeds-a-setting-200-turns)), and there was only one peaceful goal, the World
Garden, which suits a people that keeps small and clean. A people with many cities and smoking Factories had nothing to
aim at: in 40 simulated games on Hard, an expanding player lost all 40 to Lady Lima's Garden.

The beanstalk (`src/rules/stalk.ts`) is a goal for a whole people:

- **The Moon Bean** (Spark Age, 700 ideas, after Spark) lets a city plant it. From then on every city can *feed* it: all its
  work that turn becomes growth, turn after turn, until you tell it to do something else. 4000 growth reaches the moon and
  wins. With all cities feeding, that is about 25 to 35 turns.
- **It needs light.** All the work counts from health 70, three quarters from 50, half from 30, and a quarter below. So the
  smoky way there is slower, and the planet still matters to a people that does not want the Garden.
- **Three heights, three choices**, each asked once, with the camera looking up at the stalk: above the roofs (500: deep
  roots, safe from storms, or many leaves, +15 %), in the clouds (1400: open to everybody, +10 a turn from each people you
  are not at war with, or only your own, +2 work in every city), and above the clouds (2600: soup for the sleeping giant,
  +200 for all your stored food, or tiptoe past him, 65 in 100 for +400, else −280).
- **Everybody sees it.** From the clouds on, every people knows where it stands. Old Fava can threaten you for having one
  taller than his, and his army then marches on that city first. Whoever takes the city takes the stalk (three quarters
  of it is left). That works both ways: a rival's stalk can be raced, or taken.
- **The rivals** grow their own when everything they need is built. Old Fava looks for the Moon Bean; Lady Lima comes to it
  late. Both tell you when they plant one.

**Measured** (the simulator, 40 seeds a line on the Garden, Hard; the player's side is played by the computer, which never
goes to war over a beanstalk and never looks at anyone else's):

| Player's side | Before | After |
|---|---|---|
| Expander | Lima by care 40 | Fava by climb 18, Lima by care 9, you by climb 7, Lima by climb 6 |
| Builder | Lima by care 27, you by care 13 | Lima by care 24, Fava by climb 10, you by care 6 |
| Practised (goes straight for the Garden) | you by care 24, Lima by care 16 | you by care 23, Lima by care 11, Fava by climb 6 |

On Normal, the expander won 2 of 20 before and 16 of 20 now, all by the beanstalk, around turn 160. The builder loses more
often than before (25 of 40 won on Normal, against 19 of 20), mostly because this simulated player always learns the
cheapest idea first and so learns the Moon Bean on its way to the Garden without needing it. The practised player, who
picks its research, is not affected. How people play it has not been measured.

## Winning

- **Care victory:** learn Living Planet and build the World Garden, and have planet health 75 or more (a
  Garden built earlier waits for it).
- **The climb:** grow [the Great Beanstalk](#the-great-beanstalk) to the moon before anyone else.
- **Conquest victory:** hold every rival's first city (its capital).
- At turn 200, the game ends with a score: 2 a city, 1 a person, 2 a tech, 10 a wonder, 5 a planet project,
  and the planet's health / 4 (the same for everyone).
- Any people can win, the rivals too. After a win, the game can go on (the win is told once).
- The ways to win, the points, and the wonders of the world are on one card (V, or the trophy in the top
  bar).

You lose only if you lose every city.

## Help for new players

An advisor bean, Sprout, walks through the first match step by step: move the scout, found a city,
choose what to build, choose research, end the turn, meet a rival, see the planet react. Each step
waits for the player to do it, and the help can be skipped. Every button has a short tooltip, and
the board highlights what is possible (where a unit can go, where a city can be founded).

Rival levels: **easy** (slower rivals that never attack first), **normal**, and **hard** (rivals
get a head start in work and ideas).

### As built (milestone 6)

- **Levels** (`GameState.level`, chosen on New game; `RIVAL_PACE` and `HARD_START` in `rules/game.ts`): the
  rivals' work and ideas each turn are multiplied by 0.75 (easy), 1, or 1.25 (hard); yours never are. Hard
  rivals also start with 30 ideas and 15 work in their first city. Easy rivals never threaten or declare war,
  for anger or for strength; if you start one, they fight it and offer peace as usual. In a 150-turn run with a
  passive player (seeds 11, 42, 2026), the rivals knew 10–15 techs at turn 100 on easy, 11–18 on normal, and
  16–20 on hard: a real but modest gap. The level matters most for war (easy) and the wonder race (hard).
- **Sprout** (`src/help.ts`, `GameState.help`): nine steps. Five wait for an action (move, found, build,
  research, end the turn); the build step can also be passed with "Got it", since the first city already
  builds a Stick-bean. Then four tips: keep exploring (after the first turn), meeting a rival (when one is
  met), the planet (when health first drops below 100), and the ways to win (from turn 20). A step the player
  already did on their own is passed without being shown. The thing to press glows. Sprout is on by default
  for a new game (the toggle on the level menu is remembered per profile), off for older saves, and can be
  turned on or off in the pause menu. Without Sprout the full controls list shows once at the start.
- **Sound** (`src/ui/sound.ts`): Web Audio notes and filtered noise, no files. Many beans walking at once make
  one hop, not a crowd. Off with M or in the pause menu, kept per profile.
- Saves are version 7 (older saves load as normal games without Sprout).
- **Play-through:** a 200-turn browser game (seed 777, a simple scripted player) ran without console errors.
  Turns took about 0.5 s at turn 50 and 0.75 s at turn 200 in headless Chromium, and Lima won by care at
  turn 200. With software rendering, frames fell from about 5 to 3 per second as units grew from about 10 to
  218 (most of them the scripted player's idle Stick-beans), so frame time scales with the number of units.

## Controls

- **Mouse:** click a unit or a city to select it; click a tile to move there (a path is shown
  first; a second click confirms); drag or use the edges to pan; wheel to zoom.
- **Keyboard:** WASD or arrows pan; Space or Enter ends the turn; Tab goes to the next unit that
  needs orders; F fortify, B found a city, Z wait, U upgrade, K a Gardener keeps working, or a Scout or an empty boat explores,
  T the beanstalk, M sound.
- **Gamepad:** the left stick moves a ring over the board, A selects and confirms, B cancels, X is the next thing to
  do, Y the next unit, and the D-pad steps between the buttons on the screen (`src/ui/pad.ts`).

## Look

A tilted 3D board in three.js with toon shading. Hexes are bevelled tiles with height (mountains
rise, water sits low and moves). Forests are clusters of round toon trees. Cities are small bean
houses that grow into towns. Units are beans like the Couch beans, in their people's colour, with
tools and outfits by era. Clouds cover the unexplored map. Planet health tints the sky and the
light; factories smoke.

## Milestone plan

1. **Early build (for the cabinet):** a generated map, the board, the camera, explore, found
   cities, grow, build units, end turn, save per profile, a way back to Couch.
2. **Research and building:** the tech tree, buildings, improvements, the city screen.
3. **Rivals:** the two computer peoples, combat, diplomacy, borders.
4. **The footprint:** planet health, its effects on the map, the sky, the Green Pact.
5. **Wonders and winning:** the six wonders, both victories, the score.
6. **Help and polish:** Sprout's walkthrough, difficulty levels, sound, tests, and a full
   play-through.

Later, beyond milestone 1: more eras (Space Age), Norwegian, bigger maps, more
rivals. (Kinds of world and peoples to choose came after milestone 6: see "Worlds and peoples".)

## Code layout

- `src/rules/`: the game rules in plain TypeScript with no graphics (hexes, the map generator,
  the state, research, cities, units, combat, the footprint, the rivals' thinking). Tested with
  vitest.
- `src/render/`: the three.js board, units, cities, effects, and camera.
- `src/ui/`: the screens and panels (HTML).
- `src/couch.ts`: the link with Couch Party Island (profiles, saves, the way back).
- `src/strings.ts`: every text the player sees.
