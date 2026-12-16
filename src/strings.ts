// Every text the player sees, in one place (English now; Norwegian can be added as a second table).

const EN = {
  'title.name': 'Beanopocene',
  'title.tag': 'Grow a people. Keep a planet.',
  'title.continue': 'Continue (turn {turn})',
  'title.new': 'New game',
  'title.back': 'Back to the island',
  'title.early': 'Early build: explore, found cities, grow. Rivals, research and the planet come next.',
  'title.newSure': 'Start a new game? The saved game is replaced.',
  'title.yes': 'Yes, start over',
  'title.no': 'Keep my game',

  'pause.title': 'Paused',
  'pause.resume': 'Back to the game',
  'pause.controls': 'Controls',
  'pause.title2': 'To the title screen',
  'pause.back': 'Save and go back to the island',

  'controls.title': 'Controls',
  'controls.body':
    '<b>Click</b> a unit or a city to pick it. <b>Click a tile</b> to see the path, and click again to go.<br>' +
    '<b>Drag</b> or <b>WASD / arrows</b> to look around; <b>wheel</b> to zoom.<br>' +
    '<b>Space</b> or <b>Enter</b>: next unit, or end the turn when everyone has orders.<br>' +
    '<b>Tab</b> next unit &middot; <b>B</b> found a city &middot; <b>F</b> fortify &middot; <b>Z</b> wait &middot; <b>Esc</b> pause',
  'controls.close': 'Got it',

  'top.turn': 'Turn {turn}',
  'top.cities': '{n} cities',
  'top.city1': '1 city',

  'end.turn': 'End turn',
  'end.next': 'Next unit ({n})',

  'unit.seeder': 'Seeder',
  'unit.scout': 'Scout',
  'unit.stick': 'Stick-bean',
  'unit.gardener': 'Gardener',
  'unitInfo.seeder': 'Founds a new city where it stands.',
  'unitInfo.scout': 'Quick on its feet: explores the world.',
  'unitInfo.stick': 'A basic guard with a stick and a lid for a shield.',
  'unitInfo.gardener': 'Builds farms and mines (coming soon).',
  'unit.moves': 'Moves {left} of {all}',
  'unit.fortified': 'Fortified',
  'unit.going': 'On the way ({turns} turns)',

  'act.found': 'Found a city (B)',
  'act.fortify': 'Fortify (F)',
  'act.wait': 'Wait (Z)',
  'act.wake': 'Wake up',
  'act.stop': 'Stop walking',

  'why.tooClose': 'Too close to another city (3 steps apart at least).',
  'why.badGround': 'A city cannot stand here.',

  'city.size': 'Size {size}',
  'city.food': 'Food {food} of {need}',
  'city.grows': 'grows in {n} turns',
  'city.grows1': 'grows next turn',
  'city.noGrow': 'not growing',
  'city.hungry': 'hungry: shrinks soon',
  'city.yield': '{yield} a turn',
  'city.building': 'Building',
  'city.turns': '{n} turns',
  'city.turn1': '1 turn',
  'city.never': 'needs work',
  'city.needSize': 'needs size {n}',
  'city.capital': 'Capital',
  'city.theirs': '{people}',

  'tile.river': 'river',
  'tile.yield': '{yield}',
  'tile.noEnter': 'cannot be entered',
  'tile.cloud': 'Unexplored',
  'terrain.meadow': 'Meadow',
  'terrain.plains': 'Plains',
  'terrain.forest': 'Forest',
  'terrain.hills': 'Hills',
  'terrain.mountains': 'Mountains',
  'terrain.desert': 'Desert',
  'terrain.snow': 'Snow',
  'terrain.marsh': 'Marsh',
  'terrain.coast': 'Coast',
  'terrain.ocean': 'Ocean',
  'bonus.berries': 'berries',
  'bonus.fish': 'fish',
  'bonus.clay': 'clay',
  'bonus.stone': 'stone',

  'toast.founded': '{name} is founded!',
  'toast.grew': '{name} grew to size {size}.',
  'toast.starved': '{name} went hungry and shrank.',
  'toast.built': '{name} finished a {unit}.',
  'toast.needSize': '{name} waits to grow before the {unit} can go.',
  'toast.met': 'You met {people}, led by {leader}.',
  'toast.saved': 'Game saved.',
  'toast.noPath': 'No way there.',
  'toast.turn': 'Turn {turn}',
};

export type StringKey = keyof typeof EN;

export function t(key: StringKey, vars: Record<string, string | number> = {}): string {
  return EN[key].replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? `{${k}}`));
}

/** "2 food · 1 work · 1 idea" */
export function yieldText(y: { food: number; work: number; ideas: number }): string {
  return `${y.food} food · ${y.work} work · ${y.ideas} ${y.ideas === 1 ? 'idea' : 'ideas'}`;
}
