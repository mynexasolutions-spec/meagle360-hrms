import client from './client';

/** Group chat API (text only). Live events come from utils/chatSocket.js. */
export const listGroups = () => client.get('/chat/groups');
export const getChatSummary = () => client.get('/chat/summary');
export const createGroup = (data) => client.post('/chat/groups', data);
export const getGroup = (id) => client.get(`/chat/groups/${id}`);
export const updateGroup = (id, data) => client.patch(`/chat/groups/${id}`, data);
export const deleteGroup = (id) => client.delete(`/chat/groups/${id}`);
export const leaveGroup = (id) => client.post(`/chat/groups/${id}/leave`);

export const setMemberRole = (id, employeeId, role) =>
  client.patch(`/chat/groups/${id}/members/${employeeId}`, { role });
export const removeMember = (id, employeeId) => client.delete(`/chat/groups/${id}/members/${employeeId}`);

/** Group admins / org admins: add colleagues directly (no invite step). */
export const addMembers = (id, employeeIds) =>
  client.post(`/chat/groups/${id}/members`, { employee_ids: employeeIds });

export const getMessages = (id, { before, limit = 50 } = {}) =>
  client.get(`/chat/groups/${id}/messages`, { params: { before, limit } });
/** mentions: { mention_ids: [employeeId], mention_everyone: bool } */
export const sendMessage = (id, body, mentions = {}) =>
  client.post(`/chat/groups/${id}/messages`, { body, ...mentions });
/** The sender edits their own message (time-limited). Same mentions shape as sendMessage. */
export const editMessage = (id, messageId, body, mentions = {}) =>
  client.patch(`/chat/groups/${id}/messages/${messageId}`, { body, ...mentions });
/** Delete for everyone: own message (time-limited), or any message for group/org admins. */
export const deleteMessage = (id, messageId) => client.delete(`/chat/groups/${id}/messages/${messageId}`);
export const markRead =(id) => client.post(`/chat/groups/${id}/read`);

/** Sidebar badge: unread messages, in the shape Sidebar expects. */
export const getChatBadgeCount = () =>
  getChatSummary().then((r) => ({ data: { count: r.data.unread_messages } }));

/** { can_create_group, is_moderator } for the current user. */
export const getChatRights = () => client.get('/chat/me');
/** Org admins only: people individually allowed to create groups. */
export const listGroupCreators = () => client.get('/chat/group-creators');
/** Org admins only: allow or stop one employee creating groups. */
export const setGroupCreator = (employeeId, allowed) =>
  client.put(`/chat/group-creators/${employeeId}`, { allowed });
/** Org admins only: every group in the company. */
export const listAllGroups = () => client.get('/chat/all-groups');
