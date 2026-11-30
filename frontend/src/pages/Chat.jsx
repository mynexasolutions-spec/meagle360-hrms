import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft, AtSign, Ban, Check, ChevronDown, Copy, Crown, Eye, Info, LogOut, Maximize2, MessagesSquare, Minimize2,
  Pencil, Plus, Search, Send, Settings, Shield, Trash2, UserMinus, UserPlus, X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { usePopup } from '../context/PopupContext';
import Modal from '../components/Modal';
import { findColleagues } from '../api/employees';
import {
  addMembers, createGroup, deleteGroup, deleteMessage, editMessage, getChatRights, getGroup, getMessages,
  leaveGroup, listAllGroups, listGroupCreators, listGroups, setGroupCreator, markRead, removeMember, sendMessage, setMemberRole, updateGroup,
} from '../api/chat';
import { CHAT_CHANGED, subscribeChat } from '../utils/chatSocket';
import './Chat.css';

const MAX_LEN = 2000;

const errText = (e, fallback = 'Something went wrong.') => {
  const d = e?.response?.data?.detail;
  if (typeof d === 'string') return d;
  if (Array.isArray(d) && d[0]?.msg) return d[0].msg;
  return fallback;
};

const initials = (name = '') => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';

function timeLabel(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) {
    return d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
  }
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

function dayLabel(iso) {
  const d = new Date(iso);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return 'Today';
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}

/** Matches the phone breakpoint in Chat.css. */
const PHONE_QUERY = '(max-width: 768px)';
function useIsPhone() {
  const [phone, setPhone] = useState(() => typeof window !== 'undefined' && window.matchMedia(PHONE_QUERY).matches);
  useEffect(() => {
    const mq = window.matchMedia(PHONE_QUERY);
    const on = () => setPhone(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return phone;
}

// ── @mentions ─────────────────────────────────────────────
const EVERYONE = { id: '__everyone__', full_name: 'everyone' };
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Did this message @mention me (by name or @everyone)? */
function mentionsMe(m, myId) {
  if (!m || m.kind !== 'text' || m.sender_id === myId) return false;
  return !!m.mentions_everyone || (m.mentions || []).some((x) => x.id === myId);
}

/** Who a draft mentions: members whose "@Full Name" appears, plus @everyone. */
function mentionsIn(body, members, myId) {
  const ids = (members || [])
    .filter((p) => p.employee_id !== myId && body.includes(`@${p.full_name}`))
    .map((p) => p.employee_id);
  return { mention_ids: ids, mention_everyone: /(^|\s)@everyone\b/i.test(body) };
}

/** Message text with its @mentions highlighted. Still plain text: no HTML is parsed. */
function MessageBody({ m, myId }) {
  const names = (m.mentions || []).map((x) => x.name).filter(Boolean);
  if (m.mentions_everyone) names.push('everyone');
  if (names.length === 0) return m.body;
  const myName = (m.mentions || []).find((x) => x.id === myId)?.name;
  const re = new RegExp(`@(${[...new Set(names)].sort((a, b) => b.length - a.length).map(escapeRe).join('|')})`, 'gi');
  const out = [];
  let last = 0;
  for (const match of m.body.matchAll(re)) {
    if (match.index > last) out.push(m.body.slice(last, match.index));
    const who = match[1];
    const isMe = who.toLowerCase() === 'everyone' ? m.sender_id !== myId : who === myName;
    out.push(<span key={match.index} className={`chat-mention${isMe ? ' me' : ''}`}>{match[0]}</span>);
    last = match.index + match[0].length;
  }
  if (last < m.body.length) out.push(m.body.slice(last));
  return out;
}

function Avatar({ name, photo, size = 40, group = false }) {
  const cls = `chat-avatar${group ? ' group' : ''}`;
  return photo
    ? <img className={cls} src={photo} alt="" style={{ width: size, height: size }} />
    : <span className={cls} style={{ width: size, height: size, fontSize: size * 0.36 }}>{initials(name)}</span>;
}

function RoleBadge({ role }) {
  if (role === 'owner') return <span className="chat-role owner"><Crown size={11} /> Owner</span>;
  if (role === 'admin') return <span className="chat-role admin"><Shield size={11} /> Admin</span>;
  return null;
}

/** Search colleagues by name/department and pick several. */
function PeoplePicker({ selected, onChange, excludeIds = [] }) {
  const { user } = useAuth();
  const [q, setQ] = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const exclude = useMemo(() => new Set([...excludeIds, user?.employee_id]), [excludeIds, user?.employee_id]);

  useEffect(() => {
    const text = q.trim();
    if (text.length < 2) { setResults([]); return undefined; }
    setSearching(true);
    const t = setTimeout(() => {
      findColleagues(text)
        .then((r) => setResults(r.data.filter((p) => !exclude.has(p.id))))
        .catch(() => setResults([]))
        .finally(() => setSearching(false));
    }, 250);
    return () => clearTimeout(t);
  }, [q, exclude]);

  const isPicked = (id) => selected.some((p) => p.id === id);
  const toggle = (p) => onChange(isPicked(p.id) ? selected.filter((s) => s.id !== p.id) : [...selected, p]);

  return (
    <div className="chat-picker">
      {selected.length > 0 && (
        <div className="chat-chips">
          {selected.map((p) => (
            <span key={p.id} className="chat-chip">
              {p.full_name}
              <button type="button" aria-label={`Remove ${p.full_name}`} onClick={() => toggle(p)}><X size={12} /></button>
            </span>
          ))}
        </div>
      )}
      <div className="chat-search">
        <Search size={16} />
        <input
          className="input-field" placeholder="Search colleagues by name or department"
          value={q} onChange={(e) => setQ(e.target.value)}
        />
      </div>
      {q.trim().length >= 2 && (
        <div className="chat-picker-results">
          {searching && results.length === 0 && <div className="chat-muted">Searching…</div>}
          {!searching && results.length === 0 && <div className="chat-muted">No one found.</div>}
          {results.map((p) => (
            <button type="button" key={p.id} className={`chat-picker-row${isPicked(p.id) ? ' picked' : ''}`} onClick={() => toggle(p)}>
              <Avatar name={p.full_name} photo={p.photo_url} size={32} />
              <span className="chat-picker-text">
                <strong>{p.full_name}</strong>
                <small>{[p.designation, p.department_name].filter(Boolean).join(' · ')}</small>
              </span>
              {isPicked(p.id) && <Check size={16} />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function NewGroupModal({ onClose, onCreated }) {
  const { showToast } = usePopup();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [people, setPeople] = useState([]);
  const [saving, setSaving] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      const r = await createGroup({
        name: name.trim(), description: description.trim() || null, member_ids: people.map((p) => p.id),
      });
      showToast({ type: 'success', message: people.length ? `Group created with ${people.length} ${people.length > 1 ? 'people' : 'person'}.` : 'Group created.' });
      onCreated(r.data);
    } catch (err) {
      showToast({ type: 'error', message: errText(err, 'Could not create the group.') });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal sheet title="New group" onClose={onClose} maxWidth={520}>
      <form onSubmit={submit} className="chat-form">
        <label className="input-group">
          <span className="input-label">Group name</span>
          <input className="input-field" maxLength={100} value={name} onChange={(e) => setName(e.target.value)} autoFocus required />
        </label>
        <label className="input-group">
          <span className="input-label">Description (optional)</span>
          <textarea className="input-field" rows={2} maxLength={500} value={description} onChange={(e) => setDescription(e.target.value)} />
        </label>
        <div className="input-group">
          <span className="input-label">Add people</span>
          <PeoplePicker selected={people} onChange={setPeople} />
          <small className="chat-muted">They're added right away and get a notification.</small>
        </div>
        <div className="chat-form-actions chat-form-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={saving || !name.trim()}>{saving ? 'Creating…' : 'Create group'}</button>
        </div>
      </form>
    </Modal>
  );
}

function GroupInfoModal({ group, isModerator, onClose, onChanged, onGone }) {
  const { user } = useAuth();
  const { showToast, showConfirm } = usePopup();
  // can_manage covers group admins and org admins (chat:moderate) alike.
  const isAdmin = group.can_manage;
  const [name, setName] = useState(group.name);
  const [description, setDescription] = useState(group.description || '');
  const [inviting, setInviting] = useState([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => { setName(group.name); setDescription(group.description || ''); }, [group.name, group.description]);

  // On phones the keyboard makes the browser scroll the page to reveal the focused
  // field; the chat screen is position: fixed under a locked body, so it stays shifted
  // after the keyboard closes. Put the page back when a field loses focus.
  const resetPageScroll = () => {
    setTimeout(() => {
      if (!document.activeElement || !document.activeElement.matches('input, textarea')) {
        window.scrollTo(0, 0);
      }
    }, 50);
  };

  const run = async (fn, okMsg) => {
    setBusy(true);
    try {
      await fn();
      if (okMsg) showToast({ type: 'success', message: okMsg });
      await onChanged();
    } catch (err) {
      showToast({ type: 'error', message: errText(err) });
    } finally {
      setBusy(false);
    }
  };

  const excludeIds = useMemo(
    () => group.members.map((m) => m.employee_id),
    [group.members],
  );
  const dirty = name.trim() !== group.name || (description.trim() || '') !== (group.description || '');

  const leave = async () => {
    const ok = await showConfirm({
      title: 'Leave group?', confirmText: 'Leave',
      message: group.my_role === 'owner' ? 'Ownership will pass to another admin or member.' : 'A group admin can add you back later.',
    });
    if (!ok) return;
    try { await leaveGroup(group.id); onGone('You left the group.'); } catch (err) { showToast({ type: 'error', message: errText(err) }); }
  };

  const remove = async () => {
    const ok = await showConfirm({ title: 'Delete group?', confirmText: 'Delete', message: 'All messages are deleted for everyone. This cannot be undone.' });
    if (!ok) return;
    try { await deleteGroup(group.id); onGone('Group deleted.'); } catch (err) { showToast({ type: 'error', message: errText(err) }); }
  };

  const kick = async (m) => {
    const ok = await showConfirm({ title: `Remove ${m.full_name}?`, confirmText: 'Remove', message: 'They will no longer see this group.' });
    if (ok) run(() => removeMember(group.id, m.employee_id), `${m.full_name} removed.`);
  };

  return (
    <Modal sheet title="Group info" onClose={onClose} maxWidth={isAdmin ? 920 : 560}>
      <div className={`chat-info${isAdmin ? ' two-col' : ''}`}>
        <div className="chat-info-main">
        {isAdmin ? (
          <form className="chat-form" onSubmit={(e) => { e.preventDefault(); run(() => updateGroup(group.id, { name: name.trim(), description: description.trim() }), 'Group updated.'); }}>
            <label className="input-group">
              <span className="input-label">Group name</span>
              <input className="input-field" maxLength={100} value={name} onChange={(e) => setName(e.target.value)} onBlur={resetPageScroll} required />
            </label>
            <label className="input-group">
              <span className="input-label">Description</span>
              <textarea className="input-field" rows={2} maxLength={500} value={description} onChange={(e) => setDescription(e.target.value)} onBlur={resetPageScroll} />
            </label>
            {/* Always rendered (just disabled) so the sheet doesn't change height while the keyboard is opening. */}
            <div className="chat-form-actions"><button className="btn btn-primary btn-sm" disabled={!dirty || busy || !name.trim()}>Save</button></div>
          </form>
        ) : (
          <div className="chat-info-head">
            <h3>{group.name}</h3>
            {group.description && <p>{group.description}</p>}
          </div>
        )}

        {isAdmin && (
          <section>
            <h4><UserPlus size={15} /> Add people</h4>
            <PeoplePicker selected={inviting} onChange={setInviting} excludeIds={excludeIds} />
            {inviting.length > 0 && (
              <div className="chat-form-actions">
                <button type="button" className="btn btn-primary btn-sm" disabled={busy}
                  onClick={() => run(async () => { await addMembers(group.id, inviting.map((p) => p.id)); setInviting([]); }, 'Added to the group.')}>
                  Add {inviting.length} {inviting.length > 1 ? 'people' : 'person'}
                </button>
              </div>
            )}
          </section>
        )}
        </div>

        <section className="chat-info-members">
          <h4>{group.members.length} member{group.members.length === 1 ? '' : 's'}</h4>
          {group.members.map((m) => {
            const me = m.employee_id === user?.employee_id;
            const canChangeRole = isAdmin && !me && m.role !== 'owner';
            // Org admins may also remove the owner; ownership then passes on.
            const canRemove = isAdmin && !me && (m.role !== 'owner' || isModerator);
            return (
              <div key={m.employee_id} className="chat-member-row">
                <Avatar name={m.full_name} photo={m.photo_url} size={32} />
                <span className="chat-member-name">
                  {m.full_name}{me && ' (you)'}
                  {m.designation && <small>{m.designation}</small>}
                </span>
                <RoleBadge role={m.role} />
                {(canChangeRole || canRemove) && (
                  <span className="chat-member-actions">
                    {!canChangeRole ? null : m.role === 'member' ? (
                      <button type="button" className="btn btn-ghost btn-sm" disabled={busy} title="Make admin"
                        onClick={() => run(() => setMemberRole(group.id, m.employee_id, 'admin'), `${m.full_name} is now an admin.`)}>
                        <Shield size={14} /> Make admin
                      </button>
                    ) : (
                      <button type="button" className="btn btn-ghost btn-sm" disabled={busy} title="Remove as admin"
                        onClick={() => run(() => setMemberRole(group.id, m.employee_id, 'member'), `${m.full_name} is no longer an admin.`)}>
                        Dismiss admin
                      </button>
                    )}
                    {canRemove && (
                      <button type="button" className="btn-icon btn-ghost chat-danger" disabled={busy} title="Remove from group" aria-label={`Remove ${m.full_name}`} onClick={() => kick(m)}>
                        <UserMinus size={15} />
                      </button>
                    )}
                  </span>
                )}
              </div>
            );
          })}
        </section>

        <div className="chat-info-footer">
          {group.is_member
            ? <button type="button" className="btn btn-secondary" onClick={leave}><LogOut size={15} /> Leave group</button>
            : <span className="chat-muted"><Eye size={14} /> You are viewing this group as an org admin.</span>}
          {group.can_delete && (
            <button type="button" className="btn btn-danger" onClick={remove}><Trash2 size={15} /> Delete group</button>
          )}
        </div>
      </div>
    </Modal>
  );
}

/** Org admins: who besides Admins may create groups. */
function ChatSettingsModal({ onClose }) {
  const { showToast, showConfirm } = usePopup();
  const [creators, setCreators] = useState(null);
  const [adding, setAdding] = useState([]);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => listGroupCreators()
    .then((r) => setCreators(r.data))
    .catch((err) => { setCreators([]); showToast({ type: 'error', message: errText(err, 'Could not load the list.') }); }), [showToast]);
  useEffect(() => { load(); }, [load]);

  const excludeIds = useMemo(() => (creators || []).map((p) => p.id), [creators]);

  const allow = async () => {
    setBusy(true);
    try {
      await Promise.all(adding.map((p) => setGroupCreator(p.id, true)));
      showToast({ type: 'success', message: `${adding.length} ${adding.length > 1 ? 'people' : 'person'} can now create groups.` });
      setAdding([]);
      await load();
    } catch (err) {
      showToast({ type: 'error', message: errText(err) });
      load();
    } finally {
      setBusy(false);
    }
  };

  const revoke = async (p) => {
    const ok = await showConfirm({
      title: `Stop ${p.full_name} creating groups?`, confirmText: 'Remove',
      message: 'Groups they already created keep working.',
    });
    if (!ok) return;
    setBusy(true);
    try {
      await setGroupCreator(p.id, false);
      setCreators((list) => list.filter((x) => x.id !== p.id));
    } catch (err) {
      showToast({ type: 'error', message: errText(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal sheet title="Chat settings" onClose={onClose} maxWidth={560}>
      <div className="chat-info">
        <section>
          <h4><Plus size={15} /> Who can create groups</h4>
          <p className="chat-muted" style={{ margin: '0 0 10px' }}>
            Admins can always create groups. Add anyone else who should be able to, such as team leads.
          </p>
          <PeoplePicker selected={adding} onChange={setAdding} excludeIds={excludeIds} />
          {adding.length > 0 && (
            <div className="chat-form-actions">
              <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={allow}>
                Allow {adding.length} {adding.length > 1 ? 'people' : 'person'}
              </button>
            </div>
          )}
        </section>

        <section>
          <h4>Allowed ({creators ? creators.length : '…'})</h4>
          {!creators && <div className="chat-muted">Loading…</div>}
          {creators && creators.length === 0 && <div className="chat-muted">Nobody yet. Only Admins can create groups.</div>}
          {creators && creators.map((p) => (
            <div key={p.id} className="chat-member-row">
              <Avatar name={p.full_name} photo={p.photo_url} size={32} />
              <span className="chat-member-name">
                {p.full_name}
                {(p.designation || p.department_name) && <small>{[p.designation, p.department_name].filter(Boolean).join(' · ')}</small>}
              </span>
              <button type="button" className="btn btn-ghost btn-sm chat-danger" disabled={busy} onClick={() => revoke(p)}>Remove</button>
            </div>
          ))}
        </section>
      </div>
    </Modal>
  );
}

export default function Chat() {
  const { user } = useAuth();
  const { showToast, showConfirm } = usePopup();
  const myId = user?.employee_id;

  // Message actions: open menu ({ id, top, left|right }) and the message being edited.
  const [msgMenu, setMsgMenu] = useState(null);
  const [editing, setEditing] = useState(null);

  const [groups, setGroups] = useState(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [filter, setFilter] = useState('');
  const [activeId, setActiveId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [messages, setMessages] = useState([]);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [draft, setDraft] = useState('');
  // Open @mention picker: { query, start } where start is the index of the "@".
  const [mention, setMention] = useState(null);
  const [mentionIndex, setMentionIndex] = useState(0);
  const composerRef = useRef(null);
  const [sending, setSending] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showInfo, setShowInfo] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [rights, setRights] = useState({
    can_create_group: false, is_moderator: false, edit_window_s: 900, delete_window_s: 3600,
  });
  const [view, setView] = useState('mine'); // 'mine' | 'all' (org admins)
  const [allGroups, setAllGroups] = useState(null);
  const isPhone = useIsPhone();
  // Desktop: chat can take over the whole window (phones always do once a group is open).
  const [maximized, setMaximized] = useState(() => localStorage.getItem('chat.maximized') === '1');
  const toggleMax = () => setMaximized((v) => { localStorage.setItem('chat.maximized', v ? '0' : '1'); return !v; });

  const listRef = useRef(null);
  const stickToBottom = useRef(true);
  const activeRef = useRef(null);
  activeRef.current = activeId;
  const groupsRef = useRef(null);
  groupsRef.current = groups;
  const moderatorRef = useRef(false);
  moderatorRef.current = rights.is_moderator;

  const loadAllGroups = useCallback(() => {
    if (!moderatorRef.current) return Promise.resolve();
    return listAllGroups().then((r) => setAllGroups(r.data)).catch(() => {});
  }, []);

  const loadGroups = useCallback(() => {
    setLoadFailed(false);
    loadAllGroups();
    return listGroups()
      .then((r) => setGroups(r.data))
      .catch(() => setLoadFailed(true));
  }, [loadAllGroups]);

  useEffect(() => {
    getChatRights().then((r) => {
      moderatorRef.current = r.data.is_moderator;
      setRights(r.data);
      if (r.data.is_moderator) loadAllGroups();
    }).catch(() => {});
  }, [loadAllGroups]);

  const loadDetail = useCallback((id) => getGroup(id).then((r) => {
    if (activeRef.current === id) setDetail(r.data);
  }), []);

  const read = useCallback((id) => {
    // Org admins looking at a group they're not in have nothing to mark.
    if (!groupsRef.current?.some((g) => g.id === id)) return;
    markRead(id).then(() => window.dispatchEvent(new CustomEvent(CHAT_CHANGED, { detail: { type: 'read' } }))).catch(() => {});
    setGroups((gs) => gs && gs.map((g) => (g.id === id ? { ...g, unread_count: 0, unread_mentions: 0 } : g)));
  }, []);

  /** An edited or deleted message: swap it in wherever it shows. */
  const applyUpdated = useCallback((m) => {
    setMessages((ms) => ms.map((x) => (x.id === m.id ? m : x)));
    const patch = (gs) => gs && gs.map((g) => (g.last_message?.id === m.id ? { ...g, last_message: m } : g));
    setGroups(patch);
    setAllGroups(patch);
  }, []);

  const openGroup = useCallback((id) => {
    setActiveId(id);
    setDetail(null);
    setMessages([]);
    setHasMore(false);
    setDraft('');
    setEditing(null);
    setMsgMenu(null);
    if (!id) return;
    stickToBottom.current = true;
    setLoadingMsgs(true);
    loadDetail(id).catch(() => {});
    getMessages(id)
      .then((r) => {
        if (activeRef.current !== id) return;
        setMessages(r.data.messages);
        setHasMore(r.data.has_more);
      })
      .catch((err) => showToast({ type: 'error', message: errText(err, 'Could not load messages.') }))
      .finally(() => setLoadingMsgs(false));
    read(id);
  }, [loadDetail, read, showToast]);

  useEffect(() => { loadGroups(); }, [loadGroups]);

  // Live events.
  useEffect(() => subscribeChat((ev) => {
    const active = activeRef.current;
    switch (ev.type) {
      case 'ready':
        // Fresh connection (or reconnect): catch up on anything missed.
        loadGroups();
        if (active) {
          getMessages(active).then((r) => {
            if (activeRef.current === active) { setMessages(r.data.messages); setHasMore(r.data.has_more); }
          }).catch(() => {});
        }
        break;
      case 'message': {
        const m = ev.message;
        if (m.group_id === active) {
          setMessages((ms) => (ms.some((x) => x.id === m.id) ? ms : [...ms, m]));
          if (m.sender_id !== myId) read(active);
          if (m.kind === 'system') loadDetail(active).catch(() => {});
        }
        if (moderatorRef.current) {
          setAllGroups((gs) => {
            if (!gs) return gs;
            const g = gs.find((x) => x.id === m.group_id);
            if (!g) { loadAllGroups(); return gs; }
            return [{ ...g, last_message: m, last_activity_at: m.created_at }, ...gs.filter((x) => x.id !== m.group_id)];
          });
        }
        setGroups((gs) => {
          if (!gs) return gs;
          const g = gs.find((x) => x.id === m.group_id);
          // Moderators get every group's messages; only refetch for my own new groups.
          if (!g) { if (!moderatorRef.current) loadGroups(); return gs; }
          const unread = m.group_id !== active && m.sender_id !== myId && m.kind === 'text'
            ? g.unread_count + 1 : g.unread_count;
          const mentioned = m.group_id !== active && mentionsMe(m, myId);
          const updated = {
            ...g, last_message: m, last_activity_at: m.created_at, unread_count: unread,
            unread_mentions: (g.unread_mentions || 0) + (mentioned ? 1 : 0),
          };
          return [updated, ...gs.filter((x) => x.id !== m.group_id)];
        });
        break;
      }
      case 'message_updated':
        applyUpdated(ev.message);
        if (ev.message.deleted) setEditing((e) => (e?.id === ev.message.id ? null : e));
        break;
      case 'rights_changed':
        getChatRights().then((r) => { moderatorRef.current = r.data.is_moderator; setRights(r.data); }).catch(() => {});
        break;
      case 'group_added':
        // Someone added me to a group: it shows up in my list right away.
        loadGroups();
        break;
      case 'group_updated':
        loadGroups();
        if (ev.group_id === active) loadDetail(active).catch(() => {});
        break;
      case 'group_removed':
        setGroups((gs) => gs && gs.filter((g) => g.id !== ev.group_id));
        if (ev.reason === 'deleted') setAllGroups((gs) => gs && gs.filter((g) => g.id !== ev.group_id));
        else loadAllGroups();
        // An org admin who leaves or is removed can keep viewing; a deleted group is gone for everyone.
        if (ev.group_id === active && !(moderatorRef.current && ev.reason !== 'deleted')) {
          setActiveId(null);
          setShowInfo(false);
          if (ev.reason !== 'left') {
            showToast({ type: 'info', message: ev.reason === 'deleted' ? 'This group was deleted.' : 'You were removed from this group.' });
          }
        }
        break;
      default:
    }
  }), [loadGroups, loadAllGroups, loadDetail, read, applyUpdated, myId, showToast]);

  // Keep the view pinned to the newest message unless the user scrolled up.
  useEffect(() => {
    const el = listRef.current;
    if (el && stickToBottom.current) el.scrollTop = el.scrollHeight;
  }, [messages]);

  const loadOlder = async () => {
    const el = listRef.current;
    if (!activeId || !hasMore || loadingMsgs || messages.length === 0) return;
    const id = activeId;
    const prevHeight = el?.scrollHeight || 0;
    setLoadingMsgs(true);
    try {
      const r = await getMessages(id, { before: messages[0].created_at });
      if (activeRef.current !== id) return;
      stickToBottom.current = false;
      setMessages((ms) => [...r.data.messages.filter((m) => !ms.some((x) => x.id === m.id)), ...ms]);
      setHasMore(r.data.has_more);
      requestAnimationFrame(() => { if (el) el.scrollTop = el.scrollHeight - prevHeight; });
    } catch (err) {
      showToast({ type: 'error', message: errText(err, 'Could not load older messages.') });
    } finally {
      setLoadingMsgs(false);
    }
  };

  const onScroll = (e) => {
    const el = e.currentTarget;
    stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    if (el.scrollTop < 60) loadOlder();
  };

  const send = async (e) => {
    e?.preventDefault();
    const body = draft.trim();
    if (!body || sending || !activeId) return;
    const id = activeId;
    setSending(true);
    if (editing) {
      try {
        if (body !== editing.body) {
          const r = await editMessage(id, editing.id, body, mentionsIn(body, detail?.members, myId));
          applyUpdated(r.data);
        }
        setEditing(null);
        setDraft('');
        setMention(null);
      } catch (err) {
        showToast({ type: 'error', message: errText(err, 'Message not edited.') });
      } finally {
        setSending(false);
      }
      return;
    }
    stickToBottom.current = true;
    try {
      const r = await sendMessage(id, body, mentionsIn(body, detail?.members, myId));
      setDraft('');
      setMention(null);
      if (activeRef.current === id) setMessages((ms) => (ms.some((x) => x.id === r.data.id) ? ms : [...ms, r.data]));
      setGroups((gs) => {
        if (!gs) return gs;
        const g = gs.find((x) => x.id === id);
        return g ? [{ ...g, last_message: r.data, last_activity_at: r.data.created_at }, ...gs.filter((x) => x.id !== id)] : gs;
      });
    } catch (err) {
      showToast({ type: 'error', message: errText(err, 'Message not sent.') });
    } finally {
      setSending(false);
    }
  };

  // ── Message actions: copy, edit, delete for everyone ──
  // The server enforces the same rules; these only decide what the menu offers.
  const ageS = (m) => (Date.now() - new Date(m.created_at).getTime()) / 1000;
  const canEdit = (m) => m.kind === 'text' && !m.deleted && m.sender_id === myId && !!detail?.is_member
    && ageS(m) < rights.edit_window_s;
  const canDelete = (m) => m.kind === 'text' && !m.deleted && (
    !!detail?.can_manage || (m.sender_id === myId && !!detail?.is_member && ageS(m) < rights.delete_window_s));

  const openMsgMenu = (m, el) => {
    const r = el.getBoundingClientRect();
    const mine = m.sender_id === myId;
    const MENU_H = 140;
    const below = r.bottom + 6 + MENU_H < window.innerHeight;
    setMsgMenu({
      id: m.id,
      top: below ? r.bottom + 6 : Math.max(8, r.top - 6 - MENU_H),
      ...(mine ? { right: Math.max(8, window.innerWidth - r.right) } : { left: Math.max(8, r.left) }),
    });
  };

  // Phones: long-press a bubble to open its menu.
  const pressTimer = useRef(null);
  const pressProps = (m) => ({
    onContextMenu: (e) => { e.preventDefault(); openMsgMenu(m, e.currentTarget); },
    onPointerDown: (e) => {
      if (e.pointerType !== 'touch') return;
      const el = e.currentTarget;
      clearTimeout(pressTimer.current);
      pressTimer.current = setTimeout(() => openMsgMenu(m, el), 450);
    },
    onPointerUp: () => clearTimeout(pressTimer.current),
    onPointerMove: () => clearTimeout(pressTimer.current),
    onPointerCancel: () => clearTimeout(pressTimer.current),
  });

  // Close the menu on any outside tap, scroll, resize or Esc.
  useEffect(() => {
    if (!msgMenu) return undefined;
    const close = (e) => { if (!e.target?.closest?.('.chat-msg-menu')) setMsgMenu(null); };
    const onKey = (e) => { if (e.key === 'Escape') setMsgMenu(null); };
    const shut = () => setMsgMenu(null);
    const list = listRef.current;
    document.addEventListener('pointerdown', close, true);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', shut);
    list?.addEventListener('scroll', shut, { passive: true });
    return () => {
      document.removeEventListener('pointerdown', close, true);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', shut);
      list?.removeEventListener('scroll', shut);
    };
  }, [msgMenu]);

  const copyMessage = async (m) => {
    setMsgMenu(null);
    try {
      await navigator.clipboard.writeText(m.body);
      showToast({ type: 'success', message: 'Copied.' });
    } catch {
      showToast({ type: 'error', message: 'Could not copy.' });
    }
  };

  const startEdit = (m) => {
    setMsgMenu(null);
    setEditing(m);
    setDraft(m.body);
    setMention(null);
    requestAnimationFrame(() => {
      const el = composerRef.current;
      if (el) { el.focus(); el.setSelectionRange(m.body.length, m.body.length); }
    });
  };

  const cancelEdit = () => {
    setEditing(null);
    setDraft('');
    setMention(null);
  };

  const removeMessage = async (m) => {
    setMsgMenu(null);
    const someoneElse = m.sender_id !== myId;
    const ok = await showConfirm({
      title: someoneElse ? `Remove ${m.sender_name || 'this'}'s message?` : 'Delete message?',
      message: someoneElse
        ? 'It is removed for everyone in the group and marked as removed by an admin.'
        : 'It is deleted for everyone in the group.',
      confirmText: someoneElse ? 'Remove' : 'Delete',
    });
    if (!ok) return;
    try {
      const r = await deleteMessage(activeId, m.id);
      applyUpdated(r.data);
      if (editing?.id === m.id) cancelEdit();
    } catch (err) {
      showToast({ type: 'error', message: errText(err, 'Message not deleted.') });
    }
  };

  // ── @mention picker ──
  const trackMention = (el) => {
    const pos = el.selectionStart ?? el.value.length;
    const match = el.value.slice(0, pos).match(/(?:^|\s)@([^\s@]{0,30})$/);
    if (match) {
      setMention((cur) => {
        if (!cur || cur.query !== match[1]) setMentionIndex(0);
        return { query: match[1], start: pos - match[1].length - 1 };
      });
    } else {
      setMention(null);
    }
  };

  const mentionOptions = useMemo(() => {
    if (!mention || !detail) return [];
    const q = mention.query.toLowerCase();
    const people = detail.members
      .filter((p) => p.employee_id !== myId)
      .map((p) => ({ id: p.employee_id, full_name: p.full_name, photo_url: p.photo_url, designation: p.designation }));
    const starts = (n) => n.toLowerCase().split(/\s+/).some((w) => w.startsWith(q));
    const hits = people.filter((p) => !q || starts(p.full_name) || p.full_name.toLowerCase().includes(q));
    const showAll = people.length > 0 && 'everyone'.startsWith(q);
    return [...(showAll ? [EVERYONE] : []), ...hits].slice(0, 7);
  }, [mention, detail, myId]);

  const chooseMention = (opt) => {
    if (!mention || !opt) return;
    const end = mention.start + 1 + mention.query.length;
    const insert = `@${opt.full_name} `;
    const next = draft.slice(0, mention.start) + insert + draft.slice(end);
    const caret = mention.start + insert.length;
    setDraft(next.slice(0, MAX_LEN));
    setMention(null);
    requestAnimationFrame(() => {
      const el = composerRef.current;
      if (el) { el.focus(); el.setSelectionRange(caret, caret); }
    });
  };

  // Esc leaves full screen, unless a dialog, message menu or edit is open (it closes that instead).
  const dialogOpen = showInfo || showNew || showSettings || !!msgMenu || !!editing;
  useEffect(() => {
    if (!maximized || isPhone || dialogOpen) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') { localStorage.setItem('chat.maximized', '0'); setMaximized(false); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [maximized, isPhone, dialogOpen]);

  const maxButton = !isPhone && (
    <button type="button" className="btn-icon btn-ghost chat-max-btn" onClick={toggleMax}
      title={maximized ? 'Exit full screen (Esc)' : 'Full screen'} aria-label={maximized ? 'Exit full screen' : 'Full screen'}>
      {maximized ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
    </button>
  );

  const listSource = view === 'all' ? allGroups : groups;
  const shownGroups = useMemo(() => {
    const f = filter.trim().toLowerCase();
    return (listSource || []).filter((g) => !f || g.name.toLowerCase().includes(f));
  }, [listSource, filter]);

  const activeGroup = groups?.find((g) => g.id === activeId) || allGroups?.find((g) => g.id === activeId);
  const readOnly = detail && !detail.is_member;
  const headerName = detail?.name || activeGroup?.name || '';

  return (
    <div className={`animate-fade-in chat-page${activeId ? ' chat-focus' : ''}${maximized && !isPhone ? ' chat-max' : ''}`}>
      {/* No visible page title: the sidebar already marks Group Chat, and every pixel goes to the chat. */}
      <h1 className="sr-only">Group Chat</h1>

      <div className={`glass-card chat-shell${activeId ? ' has-active' : ''}`}>
        {/* ── Left: groups ───────────────────────── */}
        <aside className="chat-sidebar">
          {rights.is_moderator && (
            <div className="chat-tabs" role="tablist">
              <button type="button" role="tab" aria-selected={view === 'mine'} className={view === 'mine' ? 'active' : ''} onClick={() => setView('mine')}>My groups</button>
              <button type="button" role="tab" aria-selected={view === 'all'} className={view === 'all' ? 'active' : ''} onClick={() => { setView('all'); loadAllGroups(); }}>
                All groups{allGroups ? ` (${allGroups.length})` : ''}
              </button>
            </div>
          )}
          <div className="chat-sidebar-tools">
            <div className="chat-search chat-sidebar-search">
              <Search size={16} />
              <input className="input-field" placeholder="Search groups" value={filter} onChange={(e) => setFilter(e.target.value)} />
            </div>
            {rights.is_moderator && (
              <button type="button" className="btn-icon chat-tool-btn" title="Chat settings" aria-label="Chat settings" onClick={() => setShowSettings(true)}>
                <Settings size={17} />
              </button>
            )}
            {rights.can_create_group && (
              <button type="button" className="btn-icon chat-tool-btn primary" title="New group" aria-label="New group" onClick={() => setShowNew(true)}>
                <Plus size={18} />
              </button>
            )}
          </div>

          <div className="chat-list">
            {loadFailed && (
              <div className="chat-empty-small">
                Could not load your groups.
                <button type="button" className="btn btn-secondary btn-sm" onClick={loadGroups}>Try again</button>
              </div>
            )}
            {!listSource && !loadFailed && <div className="chat-empty-small">Loading…</div>}
            {listSource && listSource.length === 0 && (
              <div className="chat-empty-small">
                {view === 'all' ? 'No groups in the company yet.'
                  : rights.can_create_group ? 'No groups yet. Create one to get started.'
                    : 'No groups yet. When an admin adds you to a group, it shows up here.'}
              </div>
            )}
            {listSource && listSource.length > 0 && shownGroups.length === 0 && <div className="chat-empty-small">No group matches “{filter}”.</div>}
            {shownGroups.map((g) => {
              const last = g.last_message;
              const who = last && (last.sender_id === myId ? 'You' : (last.sender_name || 'Someone'));
              const preview = !last ? 'No messages yet'
                : last.kind === 'system' ? last.body
                  : last.deleted ? `${who}: message deleted`
                    : `${who}: ${last.body}`;
              return (
                <button type="button" key={g.id} className={`chat-list-item${g.id === activeId ? ' active' : ''}`} onClick={() => openGroup(g.id)}>
                  <Avatar group name={g.name} size={42} />
                  <span className="chat-list-text">
                    <span className="chat-list-top">
                      <strong>{g.name}</strong>
                      {view === 'all' && !g.is_member && <Eye size={13} className="chat-viewonly-icon" aria-label="Not a member" />}
                      <small>{timeLabel(g.last_activity_at)}</small>
                    </span>
                    <span className="chat-list-bottom">
                      <span className="chat-preview">{preview}</span>
                      {g.unread_mentions > 0 && <span className="chat-mention-badge" title="You were mentioned" aria-label="You were mentioned"><AtSign size={12} strokeWidth={3} /></span>}
                      {g.unread_count > 0 && <span className="chat-unread">{g.unread_count > 99 ? '99+' : g.unread_count}</span>}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </aside>

        {/* ── Right: conversation ─────────────────── */}
        <section className="chat-main">
          {!activeId ? (
            <div className="chat-placeholder">
              {maxButton && <span className="chat-placeholder-max">{maxButton}</span>}
              <span className="chat-placeholder-icon"><MessagesSquare size={30} /></span>
              <h3>Your group chats</h3>
              <p>Pick a group on the left to start chatting.</p>
            </div>
          ) : (
            <>
              <header className="chat-header">
                <button type="button" className="btn-icon btn-ghost chat-back" aria-label="Back to groups" onClick={() => openGroup(null)}>
                  <ArrowLeft size={18} />
                </button>
                <button type="button" className="chat-header-main" onClick={() => detail && setShowInfo(true)}>
                  <Avatar group name={headerName} size={38} />
                  <span>
                    <strong>{headerName}</strong>
                    <small>{detail ? detail.members.map((m) => (m.employee_id === myId ? 'You' : m.full_name.split(' ')[0])).join(', ') : ' '}</small>
                  </span>
                </button>
                {maxButton}
                <button type="button" className="btn-icon btn-ghost" title="Group info" aria-label="Group info" disabled={!detail} onClick={() => setShowInfo(true)}>
                  <Info size={18} />
                </button>
              </header>

              <div className="chat-messages" ref={listRef} onScroll={onScroll}>
                {hasMore && (
                  <div className="chat-older">
                    <button type="button" className="btn btn-ghost btn-sm" disabled={loadingMsgs} onClick={loadOlder}>
                      {loadingMsgs ? 'Loading…' : 'Load older messages'}
                    </button>
                  </div>
                )}
                {loadingMsgs && messages.length === 0 && <div className="chat-muted chat-center">Loading messages…</div>}
                {messages.map((m, i) => {
                  const prev = messages[i - 1];
                  const newDay = !prev || new Date(prev.created_at).toDateString() !== new Date(m.created_at).toDateString();
                  const mine = m.sender_id === myId && m.kind === 'text';
                  const grouped = prev && prev.kind === 'text' && m.kind === 'text' && prev.sender_id === m.sender_id && !newDay
                    && new Date(m.created_at) - new Date(prev.created_at) < 5 * 60 * 1000;
                  return (
                    <div key={m.id}>
                      {newDay && <div className="chat-day"><span>{dayLabel(m.created_at)}</span></div>}
                      {m.kind === 'system' ? (
                        <div className="chat-system"><span>{m.body}</span></div>
                      ) : (
                        <div className={`chat-bubble-row${mine ? ' mine' : ''}${grouped ? ' grouped' : ''}${mentionsMe(m, myId) ? ' mentions-me' : ''}${m.deleted ? ' deleted' : ''}${editing?.id === m.id ? ' editing' : ''}`}>
                          {!mine && <span className="chat-bubble-avatar">{!grouped && <Avatar name={m.sender_name} photo={m.sender_photo_url} size={30} />}</span>}
                          <div className="chat-bubble" {...(m.deleted ? {} : pressProps(m))}>
                            {!mine && !grouped && <div className="chat-sender">{m.sender_name || 'Former member'}</div>}
                            {m.deleted ? (
                              <div className="chat-body chat-deleted-text">
                                <Ban size={13} />
                                {m.deleted_by_admin ? 'Removed by an admin' : mine ? 'You deleted this message' : 'This message was deleted'}
                              </div>
                            ) : (
                              /* Plain text only: React escapes it, so nothing in a message renders as HTML. */
                              <div className="chat-body"><MessageBody m={m} myId={myId} /></div>
                            )}
                            <div className="chat-time">
                              {m.edited_at && <span className="chat-edited">edited</span>}
                              {new Date(m.created_at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}
                            </div>
                            {!m.deleted && (
                              <button type="button" className="chat-msg-menu-btn" aria-label="Message options" aria-haspopup="menu"
                                onClick={(e) => { e.stopPropagation(); openMsgMenu(m, e.currentTarget.closest('.chat-bubble')); }}>
                                <ChevronDown size={16} />
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {msgMenu && (() => {
                const m = messages.find((x) => x.id === msgMenu.id);
                if (!m || m.deleted) return null;
                return (
                  <div className="chat-msg-menu" role="menu" style={{ top: msgMenu.top, left: msgMenu.left, right: msgMenu.right }}>
                    <button type="button" role="menuitem" onClick={() => copyMessage(m)}><Copy size={15} /> Copy</button>
                    {canEdit(m) && <button type="button" role="menuitem" onClick={() => startEdit(m)}><Pencil size={15} /> Edit</button>}
                    {canDelete(m) && (
                      <button type="button" role="menuitem" className="danger" onClick={() => removeMessage(m)}>
                        <Trash2 size={15} /> {m.sender_id === myId ? 'Delete for everyone' : 'Remove message'}
                      </button>
                    )}
                  </div>
                );
              })()}

              {readOnly ? (
                <div className="chat-readonly"><Eye size={15} /> You're viewing as an org admin. Only members can send messages.</div>
              ) : (
              <>
              {editing && (
                <div className="chat-editing-bar">
                  <Pencil size={15} />
                  <span className="chat-editing-text"><strong>Editing message</strong><small>{editing.body}</small></span>
                  <button type="button" className="btn-icon btn-ghost" aria-label="Cancel editing" title="Cancel (Esc)" onClick={cancelEdit}><X size={16} /></button>
                </div>
              )}
              <form className="chat-composer" onSubmit={send}>
                {mention && mentionOptions.length > 0 && (
                  <div className="chat-mention-menu" role="listbox" aria-label="Mention someone">
                    {mentionOptions.map((o, i) => (
                      <button
                        type="button" key={o.id} role="option" aria-selected={i === mentionIndex}
                        className={`chat-mention-option${i === mentionIndex ? ' active' : ''}`}
                        onMouseDown={(e) => { e.preventDefault(); chooseMention(o); }}
                        onMouseEnter={() => setMentionIndex(i)}
                      >
                        {o.id === EVERYONE.id
                          ? <span className="chat-avatar group chat-mention-all" style={{ width: 30, height: 30 }}><AtSign size={15} /></span>
                          : <Avatar name={o.full_name} photo={o.photo_url} size={30} />}
                        <span className="chat-picker-text">
                          <strong>{o.id === EVERYONE.id ? '@everyone' : o.full_name}</strong>
                          <small>{o.id === EVERYONE.id ? 'Notify everyone in this group' : (o.designation || '')}</small>
                        </span>
                      </button>
                    ))}
                  </div>
                )}
                <textarea
                  ref={composerRef}
                  className="input-field"
                  rows={1}
                  placeholder={isPhone ? 'Message' : 'Type a message — @ to mention'}
                  maxLength={MAX_LEN}
                  value={draft}
                  onChange={(e) => { setDraft(e.target.value); trackMention(e.target); }}
                  onClick={(e) => trackMention(e.target)}
                  onBlur={() => setMention(null)}
                  onKeyDown={(e) => {
                    if (mention && mentionOptions.length > 0) {
                      if (e.key === 'ArrowDown') { e.preventDefault(); setMentionIndex((i) => (i + 1) % mentionOptions.length); return; }
                      if (e.key === 'ArrowUp') { e.preventDefault(); setMentionIndex((i) => (i - 1 + mentionOptions.length) % mentionOptions.length); return; }
                      if ((e.key === 'Enter' || e.key === 'Tab') && !e.nativeEvent.isComposing) { e.preventDefault(); chooseMention(mentionOptions[mentionIndex]); return; }
                      if (e.key === 'Escape') { e.preventDefault(); setMention(null); return; }
                    }
                    if (e.key === 'Escape' && editing) { e.preventDefault(); cancelEdit(); return; }
                    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); }
                  }}
                />
                {draft.length > MAX_LEN - 200 && <span className="chat-count">{MAX_LEN - draft.length}</span>}
                <button type="submit" className="btn btn-primary chat-send" disabled={!draft.trim() || sending} aria-label={editing ? 'Save edit' : 'Send'}>
                  {editing ? <Check size={18} /> : <Send size={17} />}
                </button>
              </form>
              </>
              )}
            </>
          )}
        </section>
      </div>

      {showSettings && <ChatSettingsModal onClose={() => setShowSettings(false)} />}
      {showNew && (
        <NewGroupModal
          onClose={() => setShowNew(false)}
          onCreated={async (g) => { setShowNew(false); await loadGroups(); openGroup(g.id); }}
        />
      )}
      {showInfo && detail && (
        <GroupInfoModal
          group={detail}
          isModerator={rights.is_moderator}
          onClose={() => setShowInfo(false)}
          onChanged={() => Promise.all([loadDetail(detail.id), loadGroups()])}
          onGone={(msg) => {
            setShowInfo(false);
            setGroups((gs) => gs && gs.filter((g) => g.id !== detail.id));
            loadAllGroups();
            setActiveId(null);
            showToast({ type: 'success', message: msg });
          }}
        />
      )}
    </div>
  );
}
