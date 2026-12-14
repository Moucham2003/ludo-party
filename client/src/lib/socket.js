// Socket.IO client is loaded lazily so the home screen paints before it downloads.
let socketPromise = null;

export const SERVER_URL =
  import.meta.env.VITE_SERVER_URL ?? (import.meta.env.DEV ? `${location.protocol}//${location.hostname}:3001` : '');

export function getSocket() {
  if (!socketPromise) {
    socketPromise = import('socket.io-client').then(({ io }) =>
      io(SERVER_URL || undefined, {
        transports: ['websocket', 'polling'],
        reconnectionDelayMax: 4000,
      }),
    );
  }
  return socketPromise;
}

/** Emit with acknowledgement; resolves to the server reply or { error } on timeout. */
export async function request(event, data, timeout = 8000) {
  const socket = await getSocket();
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve({ error: socket.connected ? 'Server did not respond' : 'Cannot reach the game server' }), timeout);
    socket.emit(event, data, (res) => {
      clearTimeout(t);
      resolve(res || { error: 'No response' });
    });
  });
}
