import { useCallback, useEffect, useRef, useState } from 'react';
import type { GroupState, PositionMessage, ServerMessage } from '../../shared/protocol.ts';

export type GroupView =
  | { status: 'loading' }
  | { status: 'pending'; groupName: string }
  | { status: 'removed' }
  | { status: 'ready'; group: GroupState };

/** Live group state over one self-repairing WebSocket. */
export function useGroup(groupId: string) {
  const [view, setView] = useState<GroupView>({ status: 'loading' });
  const [online, setOnline] = useState(false);
  /** Server clock minus this phone's clock. */
  const [clockOffset, setClockOffset] = useState(0);
  const socketRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    let stopped = false;
    let attempt = 0;
    let retry: ReturnType<typeof setTimeout> | undefined;

    const connect = () => {
      clearTimeout(retry);
      const socket = new WebSocket(`${location.origin.replace(/^http/, 'ws')}/ws/${groupId}`);
      socketRef.current = socket;
      socket.onmessage = (event) => {
        if (socketRef.current !== socket) return;
        const message = JSON.parse(String(event.data)) as ServerMessage;
        attempt = 0;
        setOnline(true);
        switch (message.type) {
          case 'state':
            setClockOffset(message.now - Date.now());
            setView({ status: 'ready', group: message.group });
            break;
          case 'pending': setView({ status: 'pending', groupName: message.groupName }); break;
          case 'removed': stopped = true; setView({ status: 'removed' }); break;
          case 'position':
            setView((current) => current.status !== 'ready' ? current : {
              status: 'ready',
              group: {
                ...current.group,
                members: current.group.members.map((m) => m.id === message.userId ? { ...m, position: message.position, trip: message.trip ?? m.trip } : m),
              },
            });
        }
      };
      socket.onclose = () => {
        if (socketRef.current !== socket) return;
        socketRef.current = null;
        setOnline(false);
        if (stopped) return;
        retry = setTimeout(connect, Math.min(15_000, 500 * 2 ** attempt++) * (0.5 + Math.random() / 2));
      };
    };

    // Phones freeze hidden pages, so reconnect at once when the person comes back.
    const wake = () => {
      if (document.visibilityState !== 'visible' || stopped) return;
      if (!socketRef.current) { attempt = 0; connect(); }
    };
    connect();
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('online', wake);
    return () => {
      stopped = true;
      clearTimeout(retry);
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('online', wake);
      const socket = socketRef.current;
      socketRef.current = null;
      socket?.close();
    };
  }, [groupId]);

  const send = useCallback((message: PositionMessage): boolean => {
    const socket = socketRef.current;
    if (socket?.readyState !== WebSocket.OPEN) return false;
    socket.send(JSON.stringify(message));
    return true;
  }, []);

  // This server's page isn't kept on the phone, so whatever it shows came from the server.
  return { view, online, clockOffset, send, fresh: true, updatedAt: 0 };
}
