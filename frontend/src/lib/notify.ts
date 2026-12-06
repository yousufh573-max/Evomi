// A tiny notification store: anything can post a message; ui/Toaster renders them and they clear themselves.
export type NoteTone = 'error' | 'success' | 'info';

export interface Note {
  id: string;
  tone: NoteTone;
  message: string;
}

const DEFAULT_MS = 5_500;
let notes: Note[] = [];
const listeners = new Set<() => void>();
const timers = new Map<string, ReturnType<typeof setTimeout>>();
let counter = 0;

function publish(next: Note[]) {
  notes = next;
  for (const listener of listeners) listener();
}

export function dismiss(id: string) {
  clearTimeout(timers.get(id));
  timers.delete(id);
  if (notes.some((note) => note.id === id)) publish(notes.filter((note) => note.id !== id));
}

/** Shows a message. Reusing an id replaces that message instead of stacking another. */
export function notify(message: string, options: { tone?: NoteTone; id?: string; durationMs?: number } = {}) {
  const id = options.id ?? `note-${++counter}`;
  const note: Note = { id, tone: options.tone ?? 'info', message };
  publish([...notes.filter((item) => item.id !== id), note].slice(-4));
  clearTimeout(timers.get(id));
  timers.set(id, setTimeout(() => dismiss(id), options.durationMs ?? DEFAULT_MS));
  return id;
}

export const notifyError = (message: string, id?: string) => notify(message, { tone: 'error', id });
export const notifySuccess = (message: string, id?: string) => notify(message, { tone: 'success', id, durationMs: 3_500 });

export function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const currentNotes = () => notes;
const empty: Note[] = [];
export const serverNotes = () => empty;
