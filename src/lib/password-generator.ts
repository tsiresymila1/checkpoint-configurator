const groups = [
  "ABCDEFGHJKLMNPQRSTUVWXYZ",
  "abcdefghijkmnopqrstuvwxyz",
  "23456789",
  "!@#$%*-_+?",
];

function randomIndex(max: number): number {
  const bytes = new Uint8Array(1);
  const ceiling = Math.floor(256 / max) * max;
  do {
    crypto.getRandomValues(bytes);
  } while (bytes[0] >= ceiling);
  return bytes[0] % max;
}

export function generatePassword(length = 20): string {
  if (!Number.isInteger(length) || length < 12 || length > 128) {
    throw new RangeError("Password length must be between 12 and 128.");
  }
  const alphabet = groups.join("");
  const characters = groups.map((group) => group[randomIndex(group.length)]);
  while (characters.length < length)
    characters.push(alphabet[randomIndex(alphabet.length)]);
  for (let i = characters.length - 1; i > 0; i--) {
    const j = randomIndex(i + 1);
    [characters[i], characters[j]] = [characters[j], characters[i]];
  }
  return characters.join("");
}
