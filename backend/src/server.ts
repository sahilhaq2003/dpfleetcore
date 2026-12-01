import { createServer } from 'node:http';
import { Server as SocketIOServer } from 'socket.io';
import { createApp } from './app.ts';
import { corsOrigins, env } from './config/env.ts';
import { registerNotificationSocket, startNotificationScheduler } from './services/notifications.ts';
import { startJobRecycleBinPurge } from './services/jobRecycleBin.ts';

const app = createApp();
const httpServer = createServer(app);

export const io = new SocketIOServer(httpServer, {
  cors: {
    origin: corsOrigins,
    credentials: true,
  },
});

registerNotificationSocket(io);
startNotificationScheduler();
startJobRecycleBinPurge();

io.on('connection', (socket) => {
  socket.emit('connected', { serverTime: new Date().toISOString() });
});

httpServer.listen(env.PORT, () => {
  console.log(`Veloce Fleet API listening on http://localhost:${env.PORT}`);
});
