// Profiles can specify a breed in the species field, e.g. "Pygmy goat".
export function isGoat(species: string) {
  // Some imports use separators or compounds such as "billygoat".
  return /(?:^|[^\p{L}])(?:billy|nanny|pygmy)?goats?(?!\p{L})/iu.test(species);
}

export function goatIds(animals: { id: string; species: string }[]) {
  return animals.filter((a) => isGoat(a.species)).map((a) => a.id);
}
