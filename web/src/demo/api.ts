import { ApiError, messageOf, type api as serverApi } from '../api.ts';
import { demo } from './store.ts';

export { ApiError, messageOf };

/** Same calls as the real API, answered inside the browser. */
export const api: typeof serverApi = {
  config: async () => ({
    googleClientId: null, devLogin: true, demo: true, mapStyleUrl: 'https://tiles.openfreemap.org/styles/liberty',
  }),
  me: async () => {
    const me = demo.me();
    if (!me) throw new ApiError(401, 'Enter a name to start.');
    return me;
  },
  signInGoogle: async () => { throw new ApiError(404, 'The demo has no Google sign-in.'); },
  signInDev: async (name) => demo.signIn(name),
  signOut: async () => demo.signOut(),
  groups: async () => demo.list().map((g) => ({ id: g.id, name: g.name, owner: g.owner, pending: false, members: g.hikers.length + 1 })),
  createGroup: async (name, approvalRequired) => demo.create(name, approvalRequired),
  join: async (code) => {
    if (code.replace(/[^0-9a-z]/gi, '').length !== 6) throw new ApiError(404, 'Codes have 6 letters and numbers. In this demo, any 6 will work.');
    return { groupId: demo.joinTrek() };
  },
  newCode: async (groupId) => demo.invite(groupId),
  approve: async (groupId, userId) => demo.approve(groupId, userId),
  remove: async (groupId, userId) => demo.remove(groupId, userId),
  startSharing: async (groupId, hours) => demo.share(groupId, hours),
  stopSharing: async (groupId) => demo.stop(groupId),
};
