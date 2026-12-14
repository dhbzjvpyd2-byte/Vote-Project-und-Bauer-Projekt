import { onShutdown, onStart } from '@netlify/server';
import {
  closeDatabase,
  disconnectAllSockets,
  finishAllGames,
  httpServer,
  startBackground,
} from '../../server/app.js';

onStart(async () => {
  await startBackground();
});

onShutdown(async ({ drained }) => {
  await finishAllGames();
  disconnectAllSockets();
  await drained;
  await closeDatabase();
});

// Socket.IO is attached to this server; Netlify routes requests and WebSocket upgrades to it.
export default httpServer;

export const config = {
  path: ['/api/*', '/socket.io/*', '/healthz'],
};
