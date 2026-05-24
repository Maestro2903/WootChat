const DEFAULT_INSTANCE = process.env.NEXT_PUBLIC_EVOLUTION_INSTANCE || 'Alloy HQ';

import { createClient } from '@/utils/supabase/client';

async function evoFetch<T>(path: string, options?: RequestInit): Promise<T> {
  const url = `/api/evolution/${path}`;
  
  let token = null;
  try {
    const supabase = createClient();
    const { data } = await supabase.auth.getSession();
    token = data.session?.access_token;
  } catch (err) {
    // Ignore error if client not ready or SSR
  }

  const headers: HeadersInit = {
    'Content-Type': 'application/json',
    ...options?.headers,
  };

  if (token) {
    (headers as Record<string, string>)['Authorization'] = `Bearer ${token}`;
  }

  const response = await fetch(url, { ...options, headers });
  const data = await response.json().catch(() => null);

  if (!response.ok) {
    const errorMsg = Array.isArray(data?.response?.message) ? data.response.message[0] : (data?.error || data?.message || `Evolution API Error: ${response.status}`);
    const err = new Error(errorMsg);
    (err as any).status = response.status;
    (err as any).data = data;
    throw err;
  }

  return data as T;
}

export interface CreateInstanceData {
  instanceName: string;
  token?: string;
  qrcode?: boolean;
  number?: string;
  integration?: string;
  rejectCall?: boolean;
  msgCall?: string;
  groupsIgnore?: boolean;
  alwaysOnline?: boolean;
  readMessages?: boolean;
  readStatus?: boolean;
  syncFullHistory?: boolean;
}

export const evolution = {
  instances: {
    create: (data: CreateInstanceData) => evoFetch('instance/create', { method: 'POST', body: JSON.stringify(data) }),
    fetch: () => evoFetch('instance/fetchInstances'),
    connect: (instance = DEFAULT_INSTANCE) => evoFetch(`instance/connect/${instance}`),
    restart: (instance = DEFAULT_INSTANCE) => evoFetch(`instance/restart/${instance}`, { method: 'PUT' }),
    state: (instance = DEFAULT_INSTANCE) => evoFetch(`instance/connectionState/${instance}`),
    logout: (instance = DEFAULT_INSTANCE) => evoFetch(`instance/logout/${instance}`, { method: 'DELETE' }),
    delete: (instance = DEFAULT_INSTANCE) => evoFetch(`instance/delete/${instance}`, { method: 'DELETE' }),
    setPresence: (data: any, instance = DEFAULT_INSTANCE) => evoFetch(`instance/setPresence/${instance}`, { method: 'POST', body: JSON.stringify(data) }),
  },
  
  chat: {
    archive: (data: any, instance = DEFAULT_INSTANCE) => evoFetch(`chat/archiveChat/${instance}`, { method: 'POST', body: JSON.stringify(data) }),
    checkIsWhatsapp: (data: any, instance = DEFAULT_INSTANCE) => evoFetch(`chat/checkIsWhatsapp/${instance}`, { method: 'POST', body: JSON.stringify(data) }),
    deleteForEveryone: (data: any, instance = DEFAULT_INSTANCE) => evoFetch(`chat/deleteMessageForEveryone/${instance}`, { method: 'DELETE', body: JSON.stringify(data) }),
    fetchProfilePicUrl: (data: any, instance = DEFAULT_INSTANCE) => evoFetch(`chat/fetchProfilePictureUrl/${instance}`, { method: 'POST', body: JSON.stringify(data) }),
    findChats: (data: any, instance = DEFAULT_INSTANCE) => evoFetch(`chat/findChats/${instance}`, { method: 'POST', body: JSON.stringify(data) }),
    findContacts: (data: any, instance = DEFAULT_INSTANCE) => evoFetch(`chat/findContacts/${instance}`, { method: 'POST', body: JSON.stringify(data) }),
    findMessages: (data: any, instance = DEFAULT_INSTANCE) => evoFetch(`chat/findMessages/${instance}`, { method: 'POST', body: JSON.stringify(data) }),
    getBase64: (data: any, instance = DEFAULT_INSTANCE) => evoFetch(`chat/getBase64FromMediaMessage/${instance}`, { method: 'POST', body: JSON.stringify(data) }),
    markAsRead: (data: any, instance = DEFAULT_INSTANCE) => evoFetch(`chat/markMessageAsRead/${instance}`, { method: 'POST', body: JSON.stringify(data) }),
    markAsUnread: (data: any, instance = DEFAULT_INSTANCE) => evoFetch(`chat/markMessageAsUnread/${instance}`, { method: 'POST', body: JSON.stringify(data) }),
    sendPresence: (data: any, instance = DEFAULT_INSTANCE) => evoFetch(`chat/sendPresence/${instance}`, { method: 'POST', body: JSON.stringify(data) }),
    updateMessage: (data: any, instance = DEFAULT_INSTANCE) => evoFetch(`chat/updateMessage/${instance}`, { method: 'POST', body: JSON.stringify(data) }),
  },

  message: {
    sendAudio: (data: any, instance = DEFAULT_INSTANCE) => evoFetch(`message/sendWhatsAppAudio/${instance}`, { method: 'POST', body: JSON.stringify(data) }),
    sendButtons: (data: any, instance = DEFAULT_INSTANCE) => evoFetch(`message/sendButtons/${instance}`, { method: 'POST', body: JSON.stringify(data) }),
    sendContact: (data: any, instance = DEFAULT_INSTANCE) => evoFetch(`message/sendContact/${instance}`, { method: 'POST', body: JSON.stringify(data) }),
    sendList: (data: any, instance = DEFAULT_INSTANCE) => evoFetch(`message/sendList/${instance}`, { method: 'POST', body: JSON.stringify(data) }),
    sendLocation: (data: any, instance = DEFAULT_INSTANCE) => evoFetch(`message/sendLocation/${instance}`, { method: 'POST', body: JSON.stringify(data) }),
    sendMedia: (data: any, instance = DEFAULT_INSTANCE) => evoFetch(`message/sendMedia/${instance}`, { method: 'POST', body: JSON.stringify(data) }),
    sendPoll: (data: any, instance = DEFAULT_INSTANCE) => evoFetch(`message/sendPoll/${instance}`, { method: 'POST', body: JSON.stringify(data) }),
    sendReaction: (data: any, instance = DEFAULT_INSTANCE) => evoFetch(`message/sendReaction/${instance}`, { method: 'POST', body: JSON.stringify(data) }),
    sendStatus: (data: any, instance = DEFAULT_INSTANCE) => evoFetch(`message/sendStatus/${instance}`, { method: 'POST', body: JSON.stringify(data) }),
    sendSticker: (data: any, instance = DEFAULT_INSTANCE) => evoFetch(`message/sendSticker/${instance}`, { method: 'POST', body: JSON.stringify(data) }),
    sendText: (data: any, instance = DEFAULT_INSTANCE) => evoFetch(`message/sendText/${instance}`, { method: 'POST', body: JSON.stringify(data) }),
  },

  group: {
    create: (data: any, instance = DEFAULT_INSTANCE) => evoFetch(`group/createGroup/${instance}`, { method: 'POST', body: JSON.stringify(data) }),
    updatePicture: (data: any, instance = DEFAULT_INSTANCE) => evoFetch(`group/updateGroupPicture/${instance}`, { method: 'POST', body: JSON.stringify(data) }),
    updateSubject: (data: any, instance = DEFAULT_INSTANCE) => evoFetch(`group/updateGroupSubject/${instance}`, { method: 'POST', body: JSON.stringify(data) }),
    updateDescription: (data: any, instance = DEFAULT_INSTANCE) => evoFetch(`group/updateGroupDescription/${instance}`, { method: 'POST', body: JSON.stringify(data) }),
    fetchInviteCode: (instance = DEFAULT_INSTANCE, groupJid: string) => evoFetch(`group/inviteCode/${instance}?groupJid=${groupJid}`),
    revokeInviteCode: (data: any, instance = DEFAULT_INSTANCE) => evoFetch(`group/revokeInviteCode/${instance}`, { method: 'POST', body: JSON.stringify(data) }),
    sendInvite: (data: any, instance = DEFAULT_INSTANCE) => evoFetch(`group/sendGroupInvite/${instance}`, { method: 'POST', body: JSON.stringify(data) }),
    findByInviteCode: (instance = DEFAULT_INSTANCE, inviteCode: string) => evoFetch(`group/findGroupInviteInfo/${instance}?inviteCode=${inviteCode}`),
    findByJid: (instance = DEFAULT_INSTANCE, groupJid: string) => evoFetch(`group/findGroupInfo/${instance}?groupJid=${groupJid}`),
    fetchAll: (instance = DEFAULT_INSTANCE) => evoFetch(`group/fetchAllGroups/${instance}`),
    findMembers: (instance = DEFAULT_INSTANCE, groupJid: string) => evoFetch(`group/participants/${instance}?groupJid=${groupJid}`),
    updateMembers: (data: any, instance = DEFAULT_INSTANCE) => evoFetch(`group/updateParticipants/${instance}`, { method: 'POST', body: JSON.stringify(data) }),
    updateSetting: (data: any, instance = DEFAULT_INSTANCE) => evoFetch(`group/updateGroupSetting/${instance}`, { method: 'POST', body: JSON.stringify(data) }),
    toggleEphemeral: (data: any, instance = DEFAULT_INSTANCE) => evoFetch(`group/toggleEphemeral/${instance}`, { method: 'POST', body: JSON.stringify(data) }),
    leave: (data: any, instance = DEFAULT_INSTANCE) => evoFetch(`group/leaveGroup/${instance}`, { method: 'DELETE', body: JSON.stringify(data) }),
  },

  settings: {
    find: (instance = DEFAULT_INSTANCE) => evoFetch(`settings/find/${instance}`),
    set: (data: any, instance = DEFAULT_INSTANCE) => evoFetch(`settings/set/${instance}`, { method: 'POST', body: JSON.stringify(data) }),
  },

  profile: {
    fetchBusiness: (data: any, instance = DEFAULT_INSTANCE) => evoFetch(`chat/fetchBusinessProfile/${instance}`, { method: 'POST', body: JSON.stringify(data) }),
    fetch: (data: any, instance = DEFAULT_INSTANCE) => evoFetch(`chat/fetchProfile/${instance}`, { method: 'POST', body: JSON.stringify(data) }),
    updateName: (data: any, instance = DEFAULT_INSTANCE) => evoFetch(`chat/updateProfileName/${instance}`, { method: 'POST', body: JSON.stringify(data) }),
    updateStatus: (data: any, instance = DEFAULT_INSTANCE) => evoFetch(`chat/updateProfileStatus/${instance}`, { method: 'POST', body: JSON.stringify(data) }),
    updatePicture: (data: any, instance = DEFAULT_INSTANCE) => evoFetch(`chat/updateProfilePicture/${instance}`, { method: 'POST', body: JSON.stringify(data) }),
    removePicture: (data: any, instance = DEFAULT_INSTANCE) => evoFetch(`chat/removeProfilePicture/${instance}`, { method: 'DELETE', body: JSON.stringify(data) }),
    fetchPrivacy: (instance = DEFAULT_INSTANCE) => evoFetch(`chat/fetchPrivacySettings/${instance}`),
    updatePrivacy: (data: any, instance = DEFAULT_INSTANCE) => evoFetch(`chat/updatePrivacySettings/${instance}`, { method: 'POST', body: JSON.stringify(data) }),
  },

  webhook: {
    find: (instance = DEFAULT_INSTANCE) => evoFetch(`webhook/find/${instance}`),
    set: (data: any, instance = DEFAULT_INSTANCE) => evoFetch(`webhook/set/${instance}`, { method: 'POST', body: JSON.stringify(data) }),
  }
};
