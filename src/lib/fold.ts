/** Texto en minúsculas y sin tildes, para comparar ("Café Álvaro" → "cafe alvaro"). */
export function foldText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase("es-ES");
}
