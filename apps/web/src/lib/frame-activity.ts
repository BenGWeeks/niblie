export type Observation = { pets: number[]; other: boolean; unclear: boolean };
export function activityLabels(observations: Observation[], names: string[]) {
  return observations.map((o, index) => {
    const previous = observations[index - 1];
    const visible = [...new Set(o.pets)].filter((id) => names[id]);
    const changes: string[] = [];
    if (previous && !previous.unclear && !o.unclear) {
      for (const id of visible)
        if (!previous.pets.includes(id)) changes.push(names[id] + " appears");
      for (const id of new Set(previous.pets))
        if (names[id] && !visible.includes(id))
          changes.push(names[id] + " leaves view");
    }
    if (changes.length) return changes.join(" · ");
    if (visible.length)
      return visible.map((id) => names[id]).join(" & ") + " in view";
    return o.unclear
      ? "Unclear"
      : o.other
        ? "Animal in view"
        : "No pet visible";
  });
}
