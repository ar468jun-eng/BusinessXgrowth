import { supabase, isSupabaseConfigured } from './supabaseClient';
import {
  ChatConversation,
  ChatMessage,
  ChatTypingStatus,
  ChatPresenceUser,
  RealtimeStatus,
  ChatActivityEvent,
} from '../types';

/**
 * Canonical ChatMessage normalizer.
 * Single normalization boundary for all incoming & outgoing messages:
 * - A. Flat payload: { id: "123", message: "Hello", conversationId: "conv1" }
 * - B. Flat payload: { id: "123", content: "Hello", conversationId: "conv1" }
 * - C. Nested payload: { message: { id: "123", content: "Hello", conversationId: "conv1" } } or { payload: { ... } }
 * - D. Database row: { id: "123", message: "Hello", conversation_id: "conv1" }
 * Never treats a primitive string as a ChatMessage object.
 * Maps message/text -> content.
 * Rejects null, undefined, empty, or whitespace-only messages.
 */
export function normalizeChatMessage(raw: any): ChatMessage | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }

  // Handle Nested payload C: { message: { ... } } or { payload: { ... } }
  let target = raw;
  if (target.message && typeof target.message === 'object' && !Array.isArray(target.message)) {
    target = target.message;
  } else if (target.payload && typeof target.payload === 'object' && !Array.isArray(target.payload)) {
    target = target.payload;
  }

  // Extract content safely:
  // If target.content is a string, use it.
  // If target.message is a string, use it.
  // If target.text is a string, use it as fallback.
  // If target.body is a string, use it as fallback.
  let textCandidate = '';
  if (typeof target.content === 'string') {
    textCandidate = target.content;
  } else if (typeof target.message === 'string') {
    textCandidate = target.message;
  } else if (typeof target.text === 'string') {
    textCandidate = target.text;
  } else if (typeof target.body === 'string') {
    textCandidate = target.body;
  }

  const content = textCandidate.trim();

  // If there is no valid text content and not an image/system message, reject!
  // Reject: null, undefined, empty string, whitespace-only string
  if (!content && target.messageType !== 'image' && target.message_type !== 'image') {
    return null;
  }

  // Database snake_case vs camelCase mapping:
  const id = String(
    target.id ||
    target.messageId ||
    target.message_id ||
    target.clientMessageId ||
    target.client_message_id ||
    `msg_${Date.now()}`
  );
  const clientMessageId = target.clientMessageId || target.client_message_id
    ? String(target.clientMessageId || target.client_message_id)
    : undefined;
  const conversationId = String(
    target.conversationId ||
    target.conversation_id ||
    ''
  );
  const businessCode = String(
    target.businessCode ||
    target.business_code ||
    ''
  );
  const senderUserId = String(
    target.senderUserId ||
    target.sender_user_id ||
    target.userId ||
    target.user_id ||
    ''
  );
  const senderWorkerId = target.senderWorkerId || target.sender_worker_id
    ? String(target.senderWorkerId || target.sender_worker_id)
    : undefined;
  const senderRole: 'admin' | 'worker' =
    target.senderRole === 'worker' || target.sender_role === 'worker'
      ? 'worker'
      : 'admin';
  const senderName = target.senderName || target.sender_name
    ? String(target.senderName || target.sender_name)
    : undefined;
  const createdAt = target.createdAt || target.created_at
    ? String(target.createdAt || target.created_at)
    : new Date().toISOString();
  const updatedAt = target.updatedAt || target.updated_at
    ? String(target.updatedAt || target.updated_at)
    : createdAt;
  const isDeleted = Boolean(target.isDeleted || target.is_deleted);
  const isRead = Boolean(
    target.isRead ||
    target.is_read ||
    target.status === 'read' ||
    target.readAt ||
    target.read_at
  );
  const readAt = target.readAt || target.read_at
    ? String(target.readAt || target.read_at)
    : undefined;
  const status =
    target.status ||
    (isRead ? 'read' : 'sent');

  return {
    id,
    conversationId,
    clientMessageId,
    businessCode: businessCode || undefined,
    senderUserId,
    senderWorkerId,
    senderRole,
    senderName,
    content,
    message: content, // Backward compatibility
    text: content,    // Backward compatibility
    messageType: target.messageType || target.message_type || 'text',
    createdAt,
    updatedAt,
    isDeleted,
    isRead,
    readAt,
    status,
  };
}

/**
 * Canonical ChatMessage merge helper.
 * Deduplicates using:
 * 1. Authoritative message ID (m.id === incoming.id)
 * 2. clientMessageId (m.clientMessageId === incoming.clientMessageId || m.id === incoming.clientMessageId)
 * Does NOT discard a valid message simply because one temporary identifier is missing.
 * Reconciles status to 'sent' or keeps authoritative status.
 */
export function mergeChatMessage(
  current: ChatMessage[],
  incoming: ChatMessage | null
): ChatMessage[] {
  if (!incoming || !incoming.content?.trim()) {
    return current;
  }

  const existingIdx = current.findIndex((m) => {
    // 1. Authoritative message ID match
    if (incoming.id && m.id === incoming.id) {
      return true;
    }
    // 2. clientMessageId match
    if (incoming.clientMessageId) {
      if (m.clientMessageId && m.clientMessageId === incoming.clientMessageId) {
        return true;
      }
      if (m.id === incoming.clientMessageId) {
        return true;
      }
    }
    // Reverse check: if current message has clientMessageId matching incoming id
    if (m.clientMessageId && incoming.id && m.clientMessageId === incoming.id) {
      return true;
    }
    return false;
  });

  const roleTag = incoming.senderRole === 'worker' ? 'EMPLOYEE' : 'OWNER';

  if (existingIdx >= 0) {
    console.log(`[CHAT][${roleTag}][MERGE]`, {
      conversationId: incoming.conversationId,
      messageId: incoming.id,
      clientMessageId: incoming.clientMessageId,
      action: 'reconciled_existing',
    });
    const updated = [...current];
    updated[existingIdx] = {
      ...updated[existingIdx],
      ...incoming,
      status: incoming.status || 'sent',
    };
    return updated;
  }

  console.log(`[CHAT][${roleTag}][MERGE]`, {
    conversationId: incoming.conversationId,
    messageId: incoming.id,
    clientMessageId: incoming.clientMessageId,
    action: 'appended_new',
  });
  return [...current, incoming];
}

/**
 * Merge an array of incoming messages (e.g. from reconnect recovery or delta sync)
 * preserving FIFO order and eliminating duplicates.
 */
export function mergeChatMessages(
  current: ChatMessage[],
  incomingList: ChatMessage[]
): ChatMessage[] {
  let result = current;
  for (const msg of incomingList) {
    result = mergeChatMessage(result, msg);
  }
  return result;
}

class ChatService {
  private activeConversationChannels = new Map<string, any>();
  private activeBusinessChannels = new Map<string, any>();

  /**
   * Fetch conversations for a business code.
   * If userRole is 'worker', only returns conversations involving that workerId.
   */
  async getConversations(
    businessCode: string,
    userRole: 'admin' | 'worker' = 'admin',
    workerId?: string
  ): Promise<ChatConversation[]> {
    if (!businessCode) return [];

    try {
      const queryParams = new URLSearchParams({
        businessCode,
        userRole,
        ...(workerId ? { workerId } : {}),
      });
      const res = await fetch(`/api/chat/conversations?${queryParams.toString()}`);
      if (res.ok) {
        const json = await res.json();
        return json.conversations || [];
      }
    } catch (err) {
      console.warn('[ChatService] Error fetching conversations from API:', err);
    }

    return [];
  }

  /**
   * Get or create a 1-to-1 conversation between the business owner and an employee.
   * Strictly enforces idempotency — never creates duplicate rooms for the same employee.
   */
  async getOrCreateConversation(params: {
    businessCode: string;
    workerId: string;
    workerName: string;
    ownerName?: string;
    workerAvatar?: string;
    workerDesignation?: string;
  }): Promise<ChatConversation> {
    const { businessCode, workerId, workerName, ownerName, workerAvatar, workerDesignation } = params;

    const res = await fetch('/api/chat/conversation', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        businessCode,
        type: 'owner_worker',
        workerId,
        workerName,
        ownerName: ownerName || 'Business Owner',
        workerAvatar,
        workerDesignation,
      }),
    });

    if (!res.ok) {
      throw new Error(`Failed to create conversation: HTTP ${res.status}`);
    }

    const data = await res.json();
    return data.conversation;
  }

  /**
   * Get or create a 1-to-1 direct peer conversation between two employees in the same organization.
   * Strictly verifies same-business membership and enforces deterministic conversation retrieval (no duplicates).
   */
  async getOrCreatePeerConversation(params: {
    businessCode: string;
    participant1: {
      id: string;
      name: string;
      avatar?: string;
      designation?: string;
    };
    participant2: {
      id: string;
      name: string;
      avatar?: string;
      designation?: string;
    };
  }): Promise<ChatConversation> {
    const { businessCode, participant1, participant2 } = params;

    const res = await fetch('/api/chat/conversation', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        businessCode,
        type: 'worker_worker',
        participant1Id: participant1.id,
        participant1Name: participant1.name,
        participant1Avatar: participant1.avatar,
        participant1Designation: participant1.designation,
        participant2Id: participant2.id,
        participant2Name: participant2.name,
        participant2Avatar: participant2.avatar,
        participant2Designation: participant2.designation,
      }),
    });

    if (!res.ok) {
      throw new Error(`Failed to create peer conversation: HTTP ${res.status}`);
    }

    const data = await res.json();
    return data.conversation;
  }

  /**
   * Fetch chat messages for a specific conversation ordered chronologically.
   * Optional 'since' timestamp allows high-speed reconnect delta synchronization.
   */
  async getMessages(
    conversationId: string,
    businessCode: string,
    since?: string,
    requestingUserId?: string,
    userRole?: 'admin' | 'worker'
  ): Promise<ChatMessage[]> {
    if (!conversationId || !businessCode) return [];

    try {
      const queryParams = new URLSearchParams({
        conversationId,
        businessCode,
        ...(since ? { since } : {}),
        ...(requestingUserId ? { requestingUserId } : {}),
        ...(userRole ? { userRole } : {}),
      });
      const res = await fetch(`/api/chat/messages?${queryParams.toString()}`);
      if (res.ok) {
        const json = await res.json();
        const rawMessages = json.messages || [];
        return rawMessages
          .map((m: any) => normalizeChatMessage(m))
          .filter((m: any): m is ChatMessage => m !== null);
      }
    } catch (err) {
      console.warn('[ChatService] Error fetching messages:', err);
    }

    return [];
  }

  /**
   * Send a chat message with validation, optimistic client ID, instant persistence, and 0-delay realtime delivery.
   */
  async sendMessage(params: {
    conversationId: string;
    clientMessageId: string;
    businessCode: string;
    senderUserId: string;
    senderWorkerId?: string;
    senderRole: 'admin' | 'worker';
    senderName?: string;
    message?: string;
    content?: string;
    messageType?: 'text' | 'image' | 'system';
  }): Promise<ChatMessage> {
    const {
      conversationId,
      clientMessageId,
      businessCode,
      senderUserId,
      senderWorkerId,
      senderRole,
      senderName,
      message,
      content,
      messageType = 'text',
    } = params;

    const rawText = content ?? message ?? '';
    const trimmed = (rawText || '').trim();
    if (!trimmed) {
      throw new Error('Message cannot be empty');
    }

    const nowIso = new Date().toISOString();
    const roleTag = senderRole === 'admin' ? 'OWNER' : 'EMPLOYEE';

    console.log(`[CHAT][${roleTag}][BROADCAST]`, {
      event: 'chat:new_message',
      conversationId,
      messageId: clientMessageId,
      clientMessageId,
    });

    // 1. Immediately emit optimistic broadcast over Supabase Realtime channel
    this.broadcastToConversation(conversationId, {
      type: 'chat:new_message',
      id: clientMessageId,
      messageId: clientMessageId,
      clientMessageId,
      conversationId,
      businessCode,
      senderUserId,
      senderWorkerId,
      senderRole,
      senderName,
      message: trimmed,
      content: trimmed,
      messageType,
      createdAt: nowIso,
      isRead: false,
    });

    // Also broadcast activity to business-level channel for out-of-chat notifications
    this.broadcastToBusiness(businessCode, {
      type: 'chat:activity',
      id: clientMessageId,
      messageId: clientMessageId,
      clientMessageId,
      conversationId,
      businessCode,
      senderUserId,
      senderWorkerId,
      senderRole,
      senderName,
      message: trimmed,
      content: trimmed,
      createdAt: nowIso,
    });

    // 2. Persist to server API authoritative store
    const res = await fetch('/api/chat/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        conversationId,
        clientMessageId,
        businessCode,
        senderUserId,
        senderWorkerId,
        senderRole,
        senderName,
        message: trimmed,
        content: trimmed,
        messageType,
      }),
    });

    if (!res.ok) {
      const errJson = await res.json().catch(() => ({}));
      throw new Error(errJson.error || `Failed to send message: HTTP ${res.status}`);
    }

    const json = await res.json();
    const savedMessage = normalizeChatMessage({
      ...json.message,
      clientMessageId,
    });

    if (!savedMessage) {
      throw new Error('Failed to normalize saved message response');
    }

    // 3. Broadcast authoritative message confirmation with real server ID
    this.broadcastToConversation(conversationId, {
      type: 'chat:new_message',
      id: savedMessage.id,
      messageId: savedMessage.id,
      clientMessageId,
      conversationId,
      businessCode,
      senderUserId,
      senderWorkerId,
      senderRole,
      senderName,
      message: trimmed,
      content: trimmed,
      messageType,
      createdAt: savedMessage.createdAt,
      isRead: false,
    });

    return savedMessage;
  }

  /**
   * Broadcast payload directly to the conversation channel: chat:conversation:{conversationId}
   */
  private broadcastToConversation(conversationId: string, payload: any) {
    if (!supabase) return;

    try {
      const channelName = `chat:conversation:${conversationId}`;
      const channel = this.activeConversationChannels.get(channelName) ||
        supabase.channel(channelName, {
          config: { broadcast: { self: false } },
        });

      channel.send({
        type: 'broadcast',
        event: 'chat:new_message',
        payload,
      }).catch((e: any) => console.warn('[ChatService] broadcastToConversation catch:', e));
    } catch (err) {
      console.warn('[ChatService] broadcastToConversation error:', err);
    }
  }

  /**
   * Broadcast lightweight activity payload to business channel: chat:business:{businessCode}
   */
  private broadcastToBusiness(businessCode: string, payload: any) {
    if (!supabase) return;

    try {
      const channelName = `chat:business:${businessCode}`;
      const channel = this.activeBusinessChannels.get(channelName) ||
        supabase.channel(channelName, {
          config: { broadcast: { self: false } },
        });

      channel.send({
        type: 'broadcast',
        event: 'chat:activity',
        payload,
      }).catch((e: any) => console.warn('[ChatService] broadcastToBusiness catch:', e));
    } catch (err) {
      console.warn('[ChatService] broadcastToBusiness error:', err);
    }
  }

  /**
   * Mark messages as read by reader's role in a conversation.
   * readerUserId allows precise identification in employee-to-employee chats.
   */
  async markMessagesAsRead(
    conversationId: string,
    readerRole: 'admin' | 'worker',
    businessCode: string,
    readerUserId?: string
  ): Promise<void> {
    if (!conversationId || !businessCode) return;

    const nowIso = new Date().toISOString();

    // 1. Immediately broadcast read event to counterpart
    try {
      if (supabase) {
        const channelName = `chat:conversation:${conversationId}`;
        const channel = this.activeConversationChannels.get(channelName) ||
          supabase.channel(channelName, {
            config: { broadcast: { self: false } },
          });

        channel.send({
          type: 'broadcast',
          event: 'chat:messages_read',
          payload: { conversationId, readerRole, readerUserId, readAt: nowIso },
        }).catch((e: any) => console.warn('[ChatService] read broadcast catch:', e));
      }
    } catch (e) {
      // Ignore broadcast errors
    }

    // 2. Persist read receipt to server API
    try {
      await fetch('/api/chat/mark-read', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          conversationId,
          businessCode,
          readerRole,
          readerUserId,
        }),
      });
    } catch (err) {
      console.warn('[ChatService] Error marking messages read via API:', err);
    }
  }

  /**
   * Broadcast typing indicator with debounce.
   */
  sendTypingIndicator(
    conversationId: string,
    businessCode: string,
    userId: string,
    userRole: 'admin' | 'worker',
    isTyping: boolean
  ): void {
    if (!supabase) return;

    try {
      const channelName = `chat:conversation:${conversationId}`;
      const channel = this.activeConversationChannels.get(channelName) ||
        supabase.channel(channelName, {
          config: { broadcast: { self: false } },
        });

      channel.send({
        type: 'broadcast',
        event: 'chat:typing',
        payload: {
          conversationId,
          userId,
          userRole,
          isTyping,
          timestamp: Date.now(),
        },
      }).catch((e: any) => console.warn('[ChatService] typing send catch:', e));
    } catch (err) {
      console.warn('[ChatService] Error sending typing indicator:', err);
    }
  }

  /**
   * Subscribe to business-wide chat activity.
   * Enables instant conversation list updates, unread badges, and latest message previews
   * without waiting for periodic polling.
   */
  subscribeToBusinessChat(
    businessCode: string,
    onActivity: (event: ChatActivityEvent) => void
  ): () => void {
    if (!businessCode || !supabase) return () => {};

    const channelName = `chat:business:${businessCode}`;

    // Clean up any stale business channel
    const existing = this.activeBusinessChannels.get(channelName);
    if (existing) {
      try {
        supabase.removeChannel(existing);
      } catch (e) {}
      this.activeBusinessChannels.delete(channelName);
    }

    const channel = supabase.channel(channelName, {
      config: { broadcast: { self: false } },
    });

    channel.on('broadcast', { event: 'chat:activity' }, (evt: any) => {
      if (evt && evt.payload) {
        onActivity(evt.payload);
      }
    });

    channel.subscribe();
    this.activeBusinessChannels.set(channelName, channel);

    return () => {
      try {
        supabase.removeChannel(channel);
      } catch (e) {}
      this.activeBusinessChannels.delete(channelName);
    };
  }

  /**
   * Subscribe to real-time conversation updates:
   * - Channel: chat:conversation:{conversationId}
   * - Explicit connection tracking (CONNECTING, CONNECTED, DISCONNECTED, RECONNECTING)
   * - Instant delivery via Broadcast
   * - Instant typing indicators
   * - Instant read receipts
   * - User presence (online/offline status)
   */
  subscribeToConversation(
    conversationId: string,
    businessCode: string,
    currentUser: { userId: string; userRole: 'admin' | 'worker'; userName: string },
    callbacks: {
      onMessage?: (message: any) => void;
      onTyping?: (typing: ChatTypingStatus) => void;
      onMessagesRead?: (payload: { conversationId: string; readerRole: string; readAt: string }) => void;
      onPresenceChange?: (onlineUsers: ChatPresenceUser[]) => void;
      onConnectionChange?: (status: RealtimeStatus) => void;
    }
  ): () => void {
    if (!conversationId || !businessCode || !supabase) {
      callbacks.onConnectionChange?.('DISCONNECTED');
      return () => {};
    }

    const channelName = `chat:conversation:${conversationId}`;

    // Clean up any existing channel for this conversation first to avoid duplicate listeners
    const existing = this.activeConversationChannels.get(channelName);
    if (existing) {
      try {
        supabase.removeChannel(existing);
      } catch (e) {}
      this.activeConversationChannels.delete(channelName);
    }

    callbacks.onConnectionChange?.('CONNECTING');

    const channel = supabase.channel(channelName, {
      config: {
        broadcast: { self: false },
        presence: { key: currentUser.userId },
      },
    });

    // 1. Broadcast: New Message
    channel.on('broadcast', { event: 'chat:new_message' }, (evt: any) => {
      if (!evt) return;
      const raw = evt.payload ?? evt;
      const normalized = normalizeChatMessage(raw);
      if (!normalized) {
        console.warn('[CHAT] Invalid realtime message ignored', evt);
        return;
      }

      const receiverRoleTag = currentUser.userRole === 'admin' ? 'OWNER' : 'EMPLOYEE';
      console.log(`[CHAT][${receiverRoleTag}][RECEIVE]`, {
        conversationId: normalized.conversationId,
        messageId: normalized.id,
        clientMessageId: normalized.clientMessageId,
        senderUserId: normalized.senderUserId,
        senderRole: normalized.senderRole,
        contentLength: normalized.content.length,
      });

      if (callbacks.onMessage) {
        callbacks.onMessage(normalized);
      }
    });

    // 2. Broadcast: Typing Status
    channel.on('broadcast', { event: 'chat:typing' }, (evt: any) => {
      if (evt && evt.payload && callbacks.onTyping) {
        callbacks.onTyping(evt.payload);
      }
    });

    // 3. Broadcast: Messages Read
    channel.on('broadcast', { event: 'chat:messages_read' }, (evt: any) => {
      if (evt && evt.payload && callbacks.onMessagesRead) {
        callbacks.onMessagesRead(evt.payload);
      }
    });

    // 4. Presence: Track active participants
    channel.on('presence', { event: 'sync' }, () => {
      const state = channel.presenceState();
      const onlineUsers: ChatPresenceUser[] = [];
      Object.keys(state).forEach((key) => {
        const presences = state[key] as any[];
        presences.forEach((p) => {
          if (p && p.userId) {
            onlineUsers.push({
              userId: p.userId,
              userRole: p.userRole,
              userName: p.userName || 'User',
              onlineAt: p.onlineAt || new Date().toISOString(),
            });
          }
        });
      });
      if (callbacks.onPresenceChange) {
        callbacks.onPresenceChange(onlineUsers);
      }
    });

    // Track subscription status
    channel.subscribe((status: string) => {
      if (status === 'SUBSCRIBED') {
        callbacks.onConnectionChange?.('CONNECTED');
        channel.track({
          userId: currentUser.userId,
          userRole: currentUser.userRole,
          userName: currentUser.userName,
          onlineAt: new Date().toISOString(),
        });
      } else if (status === 'TIMED_OUT' || status === 'CHANNEL_ERROR') {
        callbacks.onConnectionChange?.('DISCONNECTED');
      } else if (status === 'CLOSED') {
        callbacks.onConnectionChange?.('RECONNECTING');
      }
    });

    this.activeConversationChannels.set(channelName, channel);

    // Return cleanup function
    return () => {
      try {
        channel.untrack();
        supabase.removeChannel(channel);
      } catch (e) {}
      this.activeConversationChannels.delete(channelName);
    };
  }
}

export const chatService = new ChatService();
