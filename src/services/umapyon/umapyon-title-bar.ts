import { umapyonBridge } from './umapyon-bridge';

/** What Umapyon shows in its title bar and settings. The session token stays in the page. */
export interface UmapyonPageState {
  theme: 'dark' | 'light';
  /** The badge is the turn of a live career. */
  tabs: { id: string; label: string; selected: boolean; badge: string | null }[];
  status: string | null;
  account:
    | { kind: 'loading' }
    | { kind: 'signed-out' }
    | { kind: 'signed-in'; trainers: { id: string; label: string; selected: boolean }[] };
  /** Null until Umapyon asks for the list. */
  pcs:
    | { kind: 'loading' }
    | { kind: 'failed'; message: string }
    | { kind: 'ready'; items: { id: string; name: string; lastUsed: string }[] }
    | null;
}

const SIMPLE_ACTIONS = [
  'sign-in',
  'toggle-theme',
  'open-appearance',
  'send-feedback',
  'refresh-pcs',
  'remove-all-pcs'
] as const;
const ID_ACTIONS = ['select-tab', 'select-trainer', 'remove-pc'] as const;

export type UmapyonCommand =
  { action: (typeof SIMPLE_ACTIONS)[number] } | { action: (typeof ID_ACTIONS)[number]; id: string };

function readCommand(event: Event): UmapyonCommand | null {
  const detail: unknown = event instanceof CustomEvent ? event.detail : null;
  if (typeof detail !== 'object' || detail === null || !('action' in detail)) return null;

  const simple = SIMPLE_ACTIONS.find((action) => action === detail.action);
  if (simple) return { action: simple };

  const withId = ID_ACTIONS.find((action) => action === detail.action);
  if (!withId || !('id' in detail) || typeof detail.id !== 'string') return null;
  return { action: withId, id: detail.id };
}

export interface UmapyonTitleBar {
  publish(state: UmapyonPageState): void;
  /** Runs what the player clicks there. The buttons go away when this stops. */
  listen(run: (command: UmapyonCommand) => void): () => void;
}

/** Null in browsers and in versions of Umapyon without their own title bar. */
export function umapyonTitleBar(): UmapyonTitleBar | null {
  const publishPageState = umapyonBridge()?.publishPageState;
  if (!publishPageState) return null;

  return {
    publish: publishPageState,
    listen(run) {
      function onCommand(event: Event) {
        const command = readCommand(event);
        if (command) run(command);
      }

      window.addEventListener('umapyon:command', onCommand);
      return () => {
        window.removeEventListener('umapyon:command', onCommand);
        publishPageState(null);
      };
    }
  };
}
