/** Friendly names for players who have not chosen one, and for bots. */
const NAMES = [
  'Tiger', 'Rocket', 'Shapla', 'Doel', 'Badshah', 'Comet', 'Ninja', 'Biscuit', 'Falcon', 'Jhinuk',
  'Pixel', 'Toofan', 'Lucky', 'Panda', 'Ilish', 'Storm', 'Mango', 'Joker', 'Maverick', 'Shimul',
  'Turbo', 'Bijoy', 'Cosmo', 'Mishti', 'Legend', 'Nova', 'Sultan', 'Pepper', 'Megh', 'Captain',
] as const;

/** A random name that is not in use yet. */
export function randomName(taken: Iterable<string> = []): string {
  const used = new Set([...taken].map((name) => name.trim().toLowerCase()));
  const free = NAMES.filter((name) => !used.has(name.toLowerCase()));
  return free[Math.floor(Math.random() * free.length)] ?? 'Player';
}
