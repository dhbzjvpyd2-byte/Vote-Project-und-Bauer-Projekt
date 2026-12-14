import { io, type Socket } from 'socket.io-client';
import type { ServerResponse } from '../types';

export const socket: Socket = io({
  autoConnect: true,
  reconnection: true,
  reconnectionAttempts: Infinity,
  reconnectionDelay: 600,
  reconnectionDelayMax: 4000,
  timeout: 12000,
});

/**
 * Send an event and wait for the server answer.
 * A timeout gives the user a clear message instead of a spinner that never stops.
 */
export function emitAck<T = Record<string, never>>(
  event: string,
  payload: Record<string, unknown>,
  timeoutMs = 12000,
): Promise<ServerResponse<T>> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value: ServerResponse<T>) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(value);
    };
    const timer = window.setTimeout(() => {
      finish({
        ok: false,
        error: 'Die Verbindung dauert zu lange. Prüfe dein Internet und versuche es noch einmal.',
      });
    }, timeoutMs);

    try {
      socket.timeout(10000).emit(event, payload, (error: unknown, response: ServerResponse<T>) => {
        if (error) {
          finish({
            ok: false,
            error: 'Keine Verbindung zum Server. Prüfe dein Internet.',
          });
          return;
        }
        finish(response ?? { ok: false, error: 'Unbekannte Antwort vom Server.' });
      });
    } catch {
      finish({ ok: false, error: 'Die Nachricht konnte nicht gesendet werden.' });
    }
  });
}
