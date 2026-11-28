const GROUPS = [
  "ABCDEFGHJKLMNPQRSTUVWXYZ",
  "abcdefghijkmnopqrstuvwxyz",
  "23456789",
  "!@#$%*-_",
];
export function generateStaffPassword(length = 20, source = globalThis.crypto) {
  if (!Number.isInteger(length) || length < 16 || length > 64)
    throw new Error("Choose a password length from 16 to 64 characters.");
  if (!source?.getRandomValues)
    throw new Error(
      "Secure password generation is unavailable in this browser.",
    );
  function index(size) {
    const bytes = new Uint8Array(1),
      limit = 256 - (256 % size);
    do {
      source.getRandomValues(bytes);
    } while (bytes[0] >= limit);
    return bytes[0] % size;
  }
  const alphabet = GROUPS.join("");
  const characters = GROUPS.map((group) => group[index(group.length)]);
  while (characters.length < length)
    characters.push(alphabet[index(alphabet.length)]);
  for (let position = characters.length - 1; position > 0; position--) {
    const other = index(position + 1);
    [characters[position], characters[other]] = [
      characters[other],
      characters[position],
    ];
  }
  return characters.join("");
}
