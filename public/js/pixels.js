// Little pixel people, Copy the office cat, and a 3x5 font for the whiteboard.
// Drawn the djp7 way: a grid of letters, and an ink for each letter.

export const SKIN = ['#ffdcb8', '#f3c39b', '#d9a066', '#b87a4b', '#8d5a36', '#5e3b24'];
export const HAIR = ['#2a1d17', '#5b3a24', '#a0632f', '#e0b354', '#c7472e', '#d9d9de', '#3b5bd6', '#e86aa8'];
export const SHIRT = ['#4fe0b0', '#6cb8ff', '#ff6f61', '#ffd23f', '#b58cff', '#3a4466', '#f2f2f2', '#2f9e6a', '#ff9f43'];
export const STYLES = ['short', 'long', 'bun', 'curly', 'cap', 'buzz'];
export const ITEMS = ['plant', 'duck', 'mug', 'cactus', 'tree', 'books', 'none'];
export const ITEM_NAMES = { plant: 'a plant', duck: 'a rubber duck', mug: 'a big mug', cactus: 'a cactus', tree: 'a tiny tree', books: 'a pile of books', none: 'nothing, clean desk' };

export function drawGrid(ctx, grid, ink, x, y, flip = false) {
  const w = grid[0].length;
  for (let r = 0; r < grid.length; r++) {
    const row = grid[r];
    for (let c = 0; c < row.length; c++) {
      const ch = row[c];
      if (ch === '.' || !ink[ch]) continue;
      ctx.fillStyle = ink[ch];
      ctx.fillRect(x + (flip ? w - 1 - c : c), y + r, 1, 1);
    }
  }
}

// a person from the waist up, facing you. 12 wide, 16 tall (rows 0-3 can be empty above short hair)
const HEADS = {
  short: ['............', '............', '...HHHHHH...', '..HHHHHHHH..', '..HSSSSSSH..'],
  long: ['............', '............', '...HHHHHH...', '..HHHHHHHH..', '.HHSSSSSSHH.'],
  bun: ['.....HH.....', '....HHHH....', '...HHHHHH...', '..HHHHHHHH..', '..HSSSSSSH..'],
  curly: ['............', '...H.HH.H...', '..HHHHHHHH..', '.HHHHHHHHHH.', '.HHSSSSSSHH.'],
  cap: ['............', '............', '...CCCCCC...', '..CCCCCCCCCC', '..SSSSSSSS..'],
  buzz: ['............', '............', '............', '...HHHHHH...', '..SSSSSSSS..'],
};
const FACE = ['..SSSSSSSS..', '..SESSSSES..', '..SSSSSSSS..', '...SSMMSS...', '....SSSS....'];
const LONG_SIDES = ['.HSSSSSSSSH.', '.HSESSSSESH.', '.HSSSSSSSSH.', '.H.SSMMSS.H.', '.H..SSSS..H.'];
const BODY = ['..TTTTTTTT..', '.TTTTTTTTTT.', '.TTTTTTTTTT.', '.TTTTTTTTTT.'];

export function personGrid(look, pose = 'focused', blink = false) {
  const style = STYLES.includes(look.style) ? look.style : 'short';
  let rows = [...HEADS[style], ...(style === 'long' ? LONG_SIDES : FACE), ...BODY];
  if (blink) rows = rows.map((r, i) => (i === 6 ? r.replace(/E/g, 'S') : r));
  rows = rows.map((r) => r.split(''));
  const set = (r, c, ch) => { if (rows[r] && c >= 0 && c < 12) rows[r][c] = ch; };
  if (pose === 'focused') {
    // headphones
    for (let r = 4; r <= 7; r++) { set(r, 1, 'P'); set(r, 10, 'P'); }
    for (let c = 2; c <= 9; c++) set(2, c, rows[2][c] === '.' ? 'P' : rows[2][c]);
    set(3, 1, 'P'); set(3, 10, 'P'); set(2, 2, 'P'); set(2, 9, 'P');
    set(5, 1, 'Q'); set(5, 10, 'Q'); set(6, 1, 'Q'); set(6, 10, 'Q');
  }
  if (pose === 'free') {
    // a mug, held up near the chin
    set(12, 9, 'M'); set(12, 10, 'M'); set(13, 9, 'M'); set(13, 10, 'M'); set(13, 11, 'm');
    set(11, 8, 'A'); set(12, 8, 'A');
  }
  if (pose === 'stuck') {
    // one hand up
    for (let r = 2; r <= 12; r++) set(r, 11, r < 4 ? 'A' : 'T');
    set(1, 11, 'A');
  }
  return rows.map((r) => r.join(''));
}

export function personInk(look) {
  const skin = SKIN[look.skin % SKIN.length] || SKIN[0];
  const shirt = SHIRT[look.shirt % SHIRT.length] || SHIRT[0];
  return {
    H: HAIR[look.hair % HAIR.length] || HAIR[0], S: skin, A: skin, E: '#1b1410', M: '#b8574a',
    T: shirt, C: SHIRT[(look.shirt + 3) % SHIRT.length], P: '#2a2f45', Q: '#ff6f61',
  };
}
// the mug overrides the mouth colour only where it's drawn
export function personInkFree(look) { return { ...personInk(look), M: '#f4f6fb', m: '#c9d0de' }; }

// Copy, the office cat (orange tabby), walking to the right
export const CAT = {
  a: ['...............O..O', '..............OOOOO', '..............OKOKO', 'OO............OOPOO', '.O...........OOWWO.', '..OOOOoOOoOOOOWWO..', '..OOOOOOOOOOOOW....', '..OoOOoOOOoOOO.....', '..O.O......O.O.....', '..W.W......W.W.....'],
  b: ['...............O..O', '..............OOOOO', '..............OKOKO', '.O............OOPOO', 'O............OOWWO.', '..OOOOoOOoOOOOWWO..', '..OOOOOOOOOOOOW....', '..OoOOoOOOoOOO.....', '...O.O....O.O......', '...W.W....W.W......'],
  sit: ['..O...O..', '..OOOOO..', '..OKOKO..', '..OOPOO..', 'O..OWWO..', 'O.OOWWOO.', '.OOOOoOO.', '.OOoOOOO.', '..WW.WW..'],
  ink: { O: '#f0913f', o: '#c96a22', K: '#1b1410', P: '#ff9cb0', W: '#fff4e6', N: '#f4f0e6', n: '#9aa0ad' },
};

// 3x5 letters for the whiteboard and the calendar
const F = {
  'A': '.#.#.#####.##.#',
  'B': '##.#.###.#.###.',
  'C': '.###..#..#...##',
  'D': '##.#.##.##.###.',
  'E': '####..##.#..###',
  'F': '####..##.#..#..',
  'G': '.###..#.##.#.##',
  'H': '#.##.#####.##.#',
  'I': '###.#..#..#.###',
  'K': '#.##.###.#.##.#',
  'L': '#..#..#..#..###',
  'M': '#.########.##.#',
  'N': '##.#.##.##.##.#',
  'O': '.#.#.##.##.#.#.',
  'P': '##.#.###.#..#..',
  'R': '##.#.###.#.##.#',
  'S': '.###...#...###.',
  'T': '###.#..#..#..#.',
  'U': '#.##.##.##.####',
  'W': '#.##.########.#',
  'Y': '#.##.#.#..#..#.',
  '0': '####.##.##.####',
  '1': '.#.##..#..#.###',
  '2': '##...#.#.#..###',
  '3': '##...#.#...###.',
  '4': '#.##.####..#..#',
  '5': '####..##...###.',
  '6': '.###..####.####',
  '7': '###..#.#..#..#.',
  '8': '####.#####.####',
  '9': '####.####..###.',
  'J': '..#..#..##.#.#.',
  'Q': '.#.#.##.##.#.##',
  'V': '#.##.##.##.#.#.',
  'X': '#.##.#.#.#.##.#',
  'Z': '###..#.#.#..###',
  '-': '......###......',
  '.': '.............#.',
  '!': '.#..#..#.....#.',
  ':': '....#.....#....',
  ' ': '...............',
};
export function text3x5(ctx, str, x, y, color) {
  ctx.fillStyle = color;
  let cx = x;
  for (const ch of String(str).toUpperCase()) {
    const g = F[ch] || F[' '];
    for (let i = 0; i < 15; i++) if (g[i] === '#') ctx.fillRect(cx + (i % 3), y + Math.floor(i / 3), 1, 1);
    cx += 4;
  }
  return cx - x - 1;
}
