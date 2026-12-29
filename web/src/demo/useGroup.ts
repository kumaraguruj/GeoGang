import { useCallback, useEffect, useState } from 'react';
import type { PositionMessage } from '../../../shared/protocol.ts';
import type { GroupView, useGroup as serverUseGroup } from '../useGroup.ts';
import { demo } from './store.ts';

/** Same shape as the real hook, fed by the simulation instead of a WebSocket. */
export const useGroup: typeof serverUseGroup = (groupId) => {
  const read = useCallback((): GroupView => {
    const group = demo.state(groupId);
    return group ? { status: 'ready', group } : { status: 'removed' };
  }, [groupId]);
  const [view, setView] = useState(read);
  useEffect(() => demo.subscribe(() => setView(read())), [read]);
  const send = useCallback(({ lat, lng, accuracy }: PositionMessage) => { demo.move({ lat, lng, accuracy }); return true; }, []);
  return { view, online: true, clockOffset: 0, send };
};
