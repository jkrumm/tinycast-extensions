// The list Quick Add files into when the text names none; undefined sends no
// projectId, which argo files in the inbox. Before the list has loaded the
// preference cannot be checked and is sent as set.
export function defaultTarget(
  preference: string | undefined,
  projects: { id: string }[] | undefined,
): string | undefined {
  if (!preference) return undefined;
  if (!projects) return preference;
  return projects.some((p) => p.id === preference) ? preference : undefined;
}
