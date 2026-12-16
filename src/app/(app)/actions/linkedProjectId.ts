export function linkedProjectId(value: string | undefined, projects: readonly { id: number }[]) {
  if (!value || !/^[1-9]\d*$/.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) && projects.some((p) => p.id === id) ? id : null;
}
