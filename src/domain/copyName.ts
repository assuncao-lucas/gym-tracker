/** A name for a copy that no routine has yet: "Treino A (cópia)", then "Treino A (cópia) 2"… */
export function copyName(wanted: string, routines: readonly { name: string }[]): string {
  const taken = new Set(routines.map((r) => r.name.trim().toLocaleLowerCase()))
  let name = wanted
  for (let n = 2; taken.has(name.toLocaleLowerCase()); n++) name = `${wanted} ${n}`
  return name
}
