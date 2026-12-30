import type { WebSocket } from 'ws';
import { positionMessage, type Position, Trip, type ServerMessage } from '../shared/protocol.ts';
import type { Groups } from './groups.ts';

const MIN_POSITION_GAP_MS = 2_000;
const MAX_SOCKETS_PER_MEMBER = 5;

interface Client { userId: string; groupId: string; socket: WebSocket; lastPosition: number; alive: boolean }

/** Keeps each group's open phones in step with the group's state. */
export class Realtime {
  private readonly rooms = new Map<string, Set<Client>>();
  groups!: Groups;

  connect(socket: WebSocket, userId: string, groupId: string): void {
    if (!this.groups.membership(userId, groupId)) {
      this.send(socket, { type: 'removed' });
      socket.close(4404, 'Not a member');
      return;
    }
    const room = this.rooms.get(groupId) ?? new Set<Client>();
    this.rooms.set(groupId, room);
    const mine = [...room].filter((c) => c.userId === userId);
    if (mine.length >= MAX_SOCKETS_PER_MEMBER) mine[0]!.socket.close(4409, 'Opened elsewhere');

    const client: Client = { userId, groupId, socket, lastPosition: 0, alive: true };
    room.add(client);
    socket.on('pong', () => { client.alive = true; });
    socket.on('error', () => socket.terminate());
    socket.on('close', () => {
      room.delete(client);
      if (!room.size && this.rooms.get(groupId) === room) this.rooms.delete(groupId);
    });
    socket.on('message', (raw) => this.receive(client, String(raw)));
    this.sendState(client);
  }

  groupChanged(groupId: string): void {
    for (const client of this.rooms.get(groupId) ?? []) this.sendState(client);
  }

  positionChanged(groupId: string, userId: string, position: Position, trip: Trip | null): void {
    for (const client of this.rooms.get(groupId) ?? []) {
      if (this.groups.membership(client.userId, groupId)?.status === 'active') {
        this.send(client.socket, { type: 'position', userId, position, trip });
      }
    }
  }

  memberRemoved(groupId: string, userId: string): void {
    for (const client of this.rooms.get(groupId) ?? []) {
      if (client.userId !== userId) continue;
      this.send(client.socket, { type: 'removed' });
      client.socket.close(4404, 'Removed');
    }
  }

  /** Drops phones that vanished without closing the connection. */
  ping(): void {
    for (const room of this.rooms.values()) for (const client of room) {
      if (!client.alive) { client.socket.terminate(); continue; }
      client.alive = false;
      client.socket.ping();
    }
  }

  private receive(client: Client, raw: string): void {
    let json: unknown;
    try { json = JSON.parse(raw); } catch { client.socket.close(1007, 'Bad message'); return; }
    const message = positionMessage.safeParse(json);
    if (!message.success) { client.socket.close(1008, 'Bad message'); return; }
    const now = Date.now();
    if (now - client.lastPosition < MIN_POSITION_GAP_MS) return;
    client.lastPosition = now;
    this.groups.updatePosition(client.userId, client.groupId, message.data);
  }

  private sendState({ socket, userId, groupId }: Client): void {
    const membership = this.groups.membership(userId, groupId);
    if (!membership) return;
    this.send(socket, membership.status === 'pending'
      ? { type: 'pending', groupName: membership.groupName }
      : { type: 'state', now: Date.now(), group: this.groups.stateFor(userId, groupId) });
  }

  private send(socket: WebSocket, message: ServerMessage): void {
    if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(message));
  }
}
