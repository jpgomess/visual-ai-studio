export interface SendableWindow {
  isDestroyed: () => boolean;
  webContents: {
    send: (channel: string, payload: unknown) => void;
  };
}

/**
 * Sends a payload to every live window. Training is started from flow
 * windows, so events must not be restricted to the main window.
 */
export function broadcastToWindows(
  windows: Iterable<SendableWindow>,
  channel: string,
  payload: unknown,
): number {
  let sent = 0;
  for (const win of windows) {
    try {
      if (win.isDestroyed()) continue;
      win.webContents.send(channel, payload);
      sent += 1;
    } catch {
      // A window closing mid-broadcast must not break delivery to the rest.
    }
  }
  return sent;
}
