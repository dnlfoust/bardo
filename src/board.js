// Board layout for the Bardo prototype. One string per row, one character per tile.
//   .   plain ground
//   T   tree (blocks ranged attacks)
//   A/B portal pair (landing on one sends the unit to its partner)
//   X   temple (locked until a team kills the other team's mage)
//   1   team 1 home base
//   2   team 2 home base
//
// PLACEHOLDER layout. Replace with the real board once it is designed.
const BOARD_LAYOUT = [
  '1.T...T..',
  '.........',
  '..A...B..',
  'T.......T',
  '....X....',
  'T.......T',
  '..B...A..',
  '.........',
  '..T...T.2',
];

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { BOARD_LAYOUT };
}
