import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { GroupSummary, Invite, Me } from '../../shared/protocol.ts';
import { api, messageOf } from './api.ts';
import { Icon } from './Icon.tsx';
import { Logo } from './Logo.tsx';
import { InviteCard } from './InviteCard.tsx';
import { Ridge } from './Ridge.tsx';

interface Props { me: Me; joinCode: string; open: (groupId: string) => void; onSignOut: () => void }

export function Home({ me, joinCode, open, onSignOut }: Props) {
  const [groups, setGroups] = useState<GroupSummary[] | null>(null);
  const [creating, setCreating] = useState(false);
  const [code, setCode] = useState(joinCode);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    api.groups().then(setGroups, (e: unknown) => { setGroups([]); setError(messageOf(e)); });
  }, []);
  useEffect(load, [load]);

  const join = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try { open((await api.join(code)).groupId); } catch (e) { setError(messageOf(e)); setBusy(false); }
  };

  if (creating) return <Create back={() => { setCreating(false); load(); }} open={open} />;
  return (
    <main className="page">
      <header className="row between">
        <span className="wordmark"><Logo size={34} pin="#2B3AF0" />GeoGang</span>
        <button className="link" onClick={onSignOut}>Sign out</button>
      </header>
      <h1>Hi {me.name.split(' ')[0]}</h1>
      {groups === null ? <div role="status" aria-label="Loading your groups" className="groups"><span className="skeleton" /><span className="skeleton" /></div> : groups.length > 0 ? (
        <ul className="groups">
          {groups.map((group) => (
            <li key={group.id}>
              <button onClick={() => open(group.id)}>
                <Ridge seed={group.id} />
                <span className="lines">
                  <strong>{group.name}</strong>
                  <small>{group.pending ? 'Waiting for approval' : `${group.members} ${group.members === 1 ? 'person' : 'people'}`}</small>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : <p>You’re not in a group yet. Create one for your next trip, or join with a code from a friend.</p>}
      <form onSubmit={join}>
        <label htmlFor="code">Have a group code?</label>
        <div className="row">
          <input id="code" className="code-input" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="K7M-4QX" autoComplete="off" autoCapitalize="characters" maxLength={9} required />
          <button className="dark" disabled={busy}>Join</button>
        </div>
      </form>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="bottom stack">
        <button className="primary" onClick={() => setCreating(true)}><Icon name="add" />Create a group</button>
        <p className="small account">Signed in as {me.email}</p>
      </div>
    </main>
  );
}

function Create({ back, open }: { back: () => void; open: (groupId: string) => void }) {
  const [name, setName] = useState('');
  const [approval, setApproval] = useState(true);
  const [invite, setInvite] = useState<Invite | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (invite) {
    return (
      <main className="page">
        <h1>Invite people to {name.trim()}</h1>
        <InviteCard invite={invite} groupName={name.trim()} />
        <p>{approval ? 'You’ll approve each person before they see the map.' : 'Anyone with this code joins straight away.'}</p>
        <button className="primary bottom" onClick={() => open(invite.groupId)}>Continue</button>
      </main>
    );
  }
  return (
    <main className="page">
      <button className="round back" aria-label="Back" onClick={back}><Icon name="back" /></button>
      <h1>Name your group</h1>
      <form className="grow" onSubmit={(event) => {
        event.preventDefault();
        setBusy(true);
        setError('');
        api.createGroup(name, approval).then(setInvite, (e: unknown) => { setError(messageOf(e)); setBusy(false); });
      }}>
        <label htmlFor="group-name">Group name</label>
        <input id="group-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="Weekend trip" required />
        <label className="switch">
          <span><strong>Approve new members</strong><small>You confirm each person before they see the map</small></span>
          <input type="checkbox" role="switch" checked={approval} onChange={(e) => setApproval(e.target.checked)} />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary bottom" disabled={busy}>Create group</button>
      </form>
    </main>
  );
}
