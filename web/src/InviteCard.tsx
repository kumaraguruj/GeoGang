import { useState } from 'react';
import type { Invite } from '../../shared/protocol.ts';
import { Icon } from './Icon.tsx';
import { Ridge } from './Ridge.tsx';

export function InviteCard({ invite, groupName }: { invite: Invite; groupName: string }) {
  const [note, setNote] = useState('');
  // The code sits after #, which browsers never send to servers, so it stays out of access logs.
  const url = `${location.origin}${import.meta.env.BASE_URL}join#${invite.code}`;

  const share = async () => {
    if (navigator.share) {
      try { await navigator.share({ title: groupName, text: `Join ${groupName} on GeoGang to see where everyone is.`, url }); return; } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
      }
    }
    try { await navigator.clipboard.writeText(url); setNote('Link copied'); } catch { setNote(url); }
  };

  return (
    <div className="invite">
      <Ridge seed={invite.groupId} />
      <span>Group code</span>
      <strong>{invite.code}</strong>
      <small>Works until {new Date(invite.expiresAt).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}</small>
      <button className="dark" onClick={() => void share()}><Icon name="share" />Share invite link</button>
      <small role="status">{note}</small>
    </div>
  );
}
