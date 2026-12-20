// Profiles can specify a breed in the species field, e.g. "Pygmy goat".
export function isGoat(species: string) {
  return /\bgoats?\b/i.test(species);
}

export function goatIds(animals: { id: string; species: string }[]) {
  return animals.filter((a) => isGoat(a.species)).map((a) => a.id);
}
