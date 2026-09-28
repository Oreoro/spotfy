/**
 * A tiny event bus for cross-view navigation. The app's view state lives in
 * AppShell, but row-level components (deep in the tree) need to jump to an
 * artist or a search. Threading callbacks through every view would be noisy, so
 * they emit an intent here and AppShell subscribes once.
 */
export type NavIntent =
  | { type: 'artist'; name: string }
  | { type: 'search'; query: string };

const listeners = new Set<(intent: NavIntent) => void>();

export function navigate(intent: NavIntent): void {
  for (const listener of listeners) listener(intent);
}

export function onNavigate(listener: (intent: NavIntent) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}