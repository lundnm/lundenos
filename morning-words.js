// One line a day, in turn, so none comes back for over a month. All old enough to belong to everyone, and only lines
// their writers are known to have written (some in an old translation).
const T = 'Henry David Thoreau', E = 'Ralph Waldo Emerson', D = 'Emily Dickinson', W = 'Walt Whitman', L = 'Alfred, Lord Tennyson', S = 'William Shakespeare', M = 'Marcus Aurelius';
export const QUOTES = [
  ['Only that day dawns to which we are awake.', T],
  ['Write it on your heart that every day is the best day in the year.', E],
  ['He who kisses the joy as it flies lives in eternity\u2019s sun rise.', 'William Blake'],
  ['Begin at once to live, and count each separate day as a separate life.', 'Seneca'],
  ['To strive, to seek, to find, and not to yield.', L],
  ['I dwell in possibility.', D],
  ['Afoot and light-hearted I take to the open road, healthy, free, the world before me.', W],
  ['If there is no struggle, there is no progress.', 'Frederick Douglass'],
  ['Fortune favors the bold.', 'Virgil'],
  ['To affect the quality of the day, that is the highest of arts.', T],
  ['Do every act of your life as if it were the last.', M],
  ['All things are ready, if our minds be so.', S],
  ['Let us, then, be up and doing, with a heart for any fate.', 'Henry Wadsworth Longfellow'],
  ['Nothing great was ever achieved without enthusiasm.', E],
  ['Not knowing when the dawn will come, I open every door.', D],
  ['Far better it is to dare mighty things, to win glorious triumphs, even though checkered by failure.', 'Theodore Roosevelt'],
  ['A journey of a thousand miles begins with a single step.', 'Lao Tzu'],
  ['I am large, I contain multitudes.', W],
  ['First say to yourself what you would be, and then do what you have to do.', 'Epictetus'],
  ['Come, my friends, \u2019tis not too late to seek a newer world.', L],
  ['Hitch your wagon to a star.', E],
  ['He who has begun has half done. Dare to be wise. Begin!', 'Horace'],
  ['Hope is the thing with feathers that perches in the soul.', D],
  ['I am the master of my fate, I am the captain of my soul.', 'William Ernest Henley'],
  ['Our doubts are traitors, and make us lose the good we oft might win by fearing to attempt.', S],
  ['There is more day to dawn. The sun is but a morning star.', T],
  ['A thing of beauty is a joy for ever.', 'John Keats'],
  ['While we are postponing, life speeds by.', 'Seneca'],
  ['Not I, not any one else can travel that road for you, you must travel it for yourself.', W],
  ['A man\u2019s reach should exceed his grasp, or what\u2019s a heaven for?', 'Robert Browning'],
  ['Trust thyself: every heart vibrates to that iron string.', E],
  ['Come forth into the light of things, let Nature be your teacher.', 'William Wordsworth'],
  ['I am a part of all that I have met.', L],
  ['Seize the day, and trust tomorrow as little as you can.', 'Horace'],
  ['This above all: to thine own self be true.', S],
  ['The soul is dyed by the thoughts.', M],
];
// What is next here. Kept by hand: update it with every release. [what, more, 'calendar': until it is connected, or a date it goes on]
export const NEXT = [
  ['Your calendar', 'Ready to connect on your Mac', 'calendar'],
  ['After the new year', 'Scan: codes on your fridge and shelf'],
];
export const said = (t) => { const d = new Date(t - 4 * 36e5); return QUOTES[(((Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5) - 20816) % QUOTES.length) + QUOTES.length) % QUOTES.length]; };
