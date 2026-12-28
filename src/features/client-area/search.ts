const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Every word typed is found in one of the texts, with or without accents. */
export function matches(search: string, ...texts: string[]) {
  const all = plain(texts.join(" "));
  return plain(search).split(/\s+/).every((word) => all.includes(word));
}
