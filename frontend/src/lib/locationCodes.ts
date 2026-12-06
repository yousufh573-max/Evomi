// The server lists each place with its gateway code. A selection saved earlier may hold an older code derived from
// the place's name, or the name itself, so matching accepts those and always returns the current code.

export interface LocationCodeOption {
  code: string;
  name: string;
}

export const nameDerivedCode = (name: string) => name.normalize('NFC').trim().toLowerCase().replace(/\s+/g, '.');

// Mirrors the server's resolveTargeting: a value equal to a code selects it; anything else is read as a name, in
// the same normalized form the server uses, and a name several places share resolves to nothing rather than a guess.
// Last, a code is matched ignoring case, since countries are listed as "US" and saved selections are lowercased.
export function resolveStoredCode(value: string, options: LocationCodeOption[]): string {
  const typed = value.trim();
  if (!typed) return '';
  const exact = options.find((option) => option.code === typed);
  if (exact) return exact.code;
  const derived = nameDerivedCode(typed);
  const named = new Set(options.filter((option) => nameDerivedCode(option.name) === derived).map((option) => option.code));
  if (named.size > 1) return '';
  if (named.size === 1) return [...named][0];
  return options.find((option) => option.code.toLowerCase() === derived)?.code ?? '';
}
