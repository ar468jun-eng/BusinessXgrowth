import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useAuth } from '../providers/AuthProvider';
import { notificationService, chatService, employeeService, supabase, normalizeChatMessage, mergeChatMessage, mergeChatMessages } from '../services/supabase';
import { AppNotification, ChatMessage, ChatConversation, RealtimeStatus, Worker } from '../types';

interface WorkerMessagesPageProps {
  onBack?: () => void;
}

function parseNotificationDate(dateStr: string): Date {
  if (!dateStr) return new Date();
  const parsed = new Date(dateStr);
  if (!isNaN(parsed.getTime())) return parsed;
  try {
    const cleaned = dateStr.replace(/,/g, '');
    const d = new Date(cleaned);
    if (!isNaN(d.getTime())) return d;
  } catch (e) {
    // ignore
  }
  return new Date();
}

function formatTimeAgo(dateStr: string): string {
  if (!dateStr) return '';
  const date = parseNotificationDate(dateStr);
  const now = new Date();
  const diffInMs = now.getTime() - date.getTime();
  const diffInSec = Math.floor(diffInMs / 1000);

  if (diffInSec < 60) return 'Just now';
  if (diffInSec < 3600) {
    const mins = Math.max(1, Math.floor(diffInSec / 60));
    return `${mins}m ago`;
  }
  if (diffInSec < 86400) {
    const hours = Math.floor(diffInSec / 3600);
    return `${hours}h ago`;
  }
  const days = Math.floor(diffInSec / 86400);
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days}d ago`;

  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function formatMessageTime(dateStr: string): string {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatDateSeparator(dateStr: string): string {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return '';
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);

  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return d.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
}

export default function WorkerMessagesPage({ onBack }: WorkerMessagesPageProps) {
  const { user, businessCode } = useAuth();
  const workerId = user?.workerId || user?.id || 'user';
  const workerName = user?.name || user?.fullName || 'Employee';

  // Master Mode: 'chat' (Two-Way Live Conversation) vs 'notifications' (Announcements & Alerts)
  const [viewMode, setViewMode] = useState<'chat' | 'notifications'>('chat');

  // Chat Target: 'owner' | { type: 'colleague', worker: Worker }
  const [chatTarget, setChatTarget] = useState<'owner' | Worker>('owner');
  const [mobileChatView, setMobileChatView] = useState<'list' | 'chat'>('list');
  const [colleagues, setColleagues] = useState<Worker[]>([]);
  const [isLoadingColleagues, setIsLoadingColleagues] = useState(false);
  const [colleagueSearch, setColleagueSearch] = useState('');
  const [showColleagueSearch, setShowColleagueSearch] = useState(false);

  // Conversations Map & Unread stats
  const [allConversations, setAllConversations] = useState<ChatConversation[]>([]);
  const [conversation, setConversation] = useState<ChatConversation | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [isLoadingChat, setIsLoadingChat] = useState(true);
  const [chatInput, setChatInput] = useState('');
  const [isCounterpartTyping, setIsCounterpartTyping] = useState(false);
  const [isCounterpartOnline, setIsCounterpartOnline] = useState(false);
  const [realtimeStatus, setRealtimeStatus] = useState<RealtimeStatus>('DISCONNECTED');
  const chatScrollRef = useRef<HTMLDivElement>(null);
  const typingTimeoutRef = useRef<any>(null);
  const lastMsgTimestampRef = useRef<string | null>(null);

  // ================= NOTIFICATIONS STATES =================
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [isLoadingNotifs, setIsLoadingNotifs] = useState(true);
  const [activeTab, setActiveTab] = useState<'all' | 'personal' | 'broadcast'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [selectedMessage, setSelectedMessage] = useState<AppNotification | null>(null);

  // Load colleagues from the same business ONLY
  const loadColleagues = async () => {
    if (!businessCode) return;
    try {
      setIsLoadingColleagues(true);
      const list = await employeeService.getByBusiness(businessCode);
      // Filter out self and inactive/archived workers
      const filtered = list.filter(
        (w) =>
          w.id !== workerId &&
          w.status !== 'Archived' &&
          (w.status as string) !== 'Deactivated' &&
          (w.status as string) !== 'Suspended'
      );
      setColleagues(filtered);
    } catch (err) {
      console.warn('Error loading colleagues:', err);
    } finally {
      setIsLoadingColleagues(false);
    }
  };

  // Load all user's conversations (Owner + peers) to render conversation previews & unread badges
  const loadConversations = async () => {
    if (!businessCode || !workerId) return;
    try {
      const convos = await chatService.getConversations(businessCode, 'worker', workerId);
      setAllConversations(convos);
    } catch (err) {
      console.warn('Error loading worker conversations:', err);
    }
  };

  // Setup current active conversation (Owner or Colleague)
  const setupActiveConversation = async (target: 'owner' | Worker) => {
    if (!businessCode || !workerId) return;
    try {
      setIsLoadingChat(true);
      setIsCounterpartOnline(false);
      setIsCounterpartTyping(false);
      let activeConvo: ChatConversation;

      if (target === 'owner') {
        activeConvo = await chatService.getOrCreateConversation({
          businessCode,
          workerId,
          workerName,
          ownerName: 'Business Owner',
          workerAvatar: user?.profilePhoto || user?.avatarUrl,
          workerDesignation: user?.designation,
        });
      } else {
        activeConvo = await chatService.getOrCreatePeerConversation({
          businessCode,
          participant1: {
            id: workerId,
            name: workerName,
            avatar: user?.profilePhoto || user?.avatarUrl,
            designation: user?.designation,
          },
          participant2: {
            id: target.id,
            name: target.fullName,
            avatar: target.profilePhoto || target.avatarUrl,
            designation: target.designation,
          },
        });
      }

      setConversation(activeConvo);
      const msgs = await chatService.getMessages(activeConvo.id, businessCode, undefined, workerId);
      setChatMessages(msgs);
      if (msgs.length > 0) {
        lastMsgTimestampRef.current = msgs[msgs.length - 1].createdAt;
      }

      // Mark unread messages in this conversation as read
      await chatService.markMessagesAsRead(activeConvo.id, 'worker', businessCode, workerId);
      loadConversations();
    } catch (err) {
      console.error('Error setting up active conversation:', err);
    } finally {
      setIsLoadingChat(false);
    }
  };

  useEffect(() => {
    loadColleagues();
    loadConversations();
  }, [businessCode, workerId]);

  useEffect(() => {
    setupActiveConversation(chatTarget);
  }, [chatTarget, businessCode, workerId]);

  // Keep track of newest message timestamp for reconnect synchronization
  useEffect(() => {
    if (chatMessages.length > 0) {
      const newest = chatMessages[chatMessages.length - 1];
      if (newest && newest.createdAt) {
        lastMsgTimestampRef.current = newest.createdAt;
      }
    }
  }, [chatMessages]);

  // Scroll to bottom of chat
  const scrollToBottom = (behavior: ScrollBehavior = 'smooth') => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTo({
        top: chatScrollRef.current.scrollHeight,
        behavior,
      });
    }
  };

  useEffect(() => {
    if (viewMode === 'chat') {
      scrollToBottom('auto');
    }
  }, [chatMessages, isCounterpartTyping, viewMode]);

  // Real-time Chat Subscription for Active Conversation
  useEffect(() => {
    if (!conversation || !businessCode) return;

    const currentWorkerUser = {
      userId: workerId,
      userRole: 'worker' as const,
      userName: workerName,
    };

    const unsubscribe = chatService.subscribeToConversation(
      conversation.id,
      businessCode,
      currentWorkerUser,
      {
        onConnectionChange: (status) => {
          setRealtimeStatus(status);
          if (status === 'CONNECTED' && lastMsgTimestampRef.current && conversation) {
            chatService
              .getMessages(conversation.id, businessCode, lastMsgTimestampRef.current, workerId)
              .then((missed) => {
                if (missed && missed.length > 0) {
                  setChatMessages((prev) => mergeChatMessages(prev, missed));
                }
              })
              .catch(() => {});
          }
        },
        onMessage: (newMsg: any) => {
          const incoming = normalizeChatMessage(newMsg);
          if (!incoming || !incoming.content?.trim()) {
            return;
          }

          console.log('[CHAT][EMPLOYEE][RECEIVE]', {
            conversationId: incoming.conversationId,
            messageId: incoming.id,
            clientMessageId: incoming.clientMessageId,
            senderUserId: incoming.senderUserId,
            contentLength: incoming.content.length,
          });

          setChatMessages((prev) => mergeChatMessage(prev, incoming));

          // If incoming message is from the counterpart and we are viewing chat, mark read
          const isFromSelf = incoming.senderUserId === workerId || incoming.senderWorkerId === workerId;
          if (!isFromSelf && viewMode === 'chat') {
            chatService.markMessagesAsRead(conversation.id, 'worker', businessCode, workerId);
          }

          loadConversations();
        },
        onTyping: (status) => {
          if (status.conversationId === conversation.id && status.userId !== workerId) {
            setIsCounterpartTyping(status.isTyping);
            if (status.isTyping) {
              if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
              typingTimeoutRef.current = setTimeout(() => {
                setIsCounterpartTyping(false);
              }, 2500);
            }
          }
        },
        onMessagesRead: (payload) => {
          if (payload.conversationId === conversation.id) {
            // Counterpart marked our messages read
            setChatMessages((prev) =>
              prev.map((m) => {
                const isSentBySelf = m.senderUserId === workerId || m.senderWorkerId === workerId;
                return isSentBySelf ? { ...m, isRead: true, status: 'read' } : m;
              })
            );
            loadConversations();
          }
        },
        onPresenceChange: (presenceUsers) => {
          if (chatTarget === 'owner') {
            const hasAdmin = presenceUsers.some((p) => p.userRole === 'admin');
            setIsCounterpartOnline(hasAdmin);
          } else {
            const targetColleagueOnline = presenceUsers.some(
              (p) => p.userId === chatTarget.id
            );
            setIsCounterpartOnline(targetColleagueOnline);
          }
        },
      }
    );

    return () => {
      unsubscribe();
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    };
  }, [conversation?.id, businessCode, viewMode, chatTarget, workerId]);

  // Handle typing debounce
  const handleChatInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setChatInput(val);

    if (!conversation || !businessCode) return;
    chatService.sendTypingIndicator(
      conversation.id,
      businessCode,
      workerId,
      'worker',
      val.length > 0
    );
  };

  // Send Chat Message
  const handleSendChatMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = chatInput.trim();
    if (!text || !conversation || !businessCode) return;

    const clientMessageId = `tmp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const nowIso = new Date().toISOString();

    console.log('[CHAT][EMPLOYEE][SEND]', {
      conversationId: conversation.id,
      clientMessageId,
      senderUserId: workerId,
      senderRole: 'worker',
      contentLength: text.length,
      realtimeStatus,
    });

    // 1. Optimistic message append
    const optimisticMsg: ChatMessage = {
      id: clientMessageId,
      clientMessageId,
      conversationId: conversation.id,
      businessCode,
      senderUserId: workerId,
      senderWorkerId: workerId,
      senderRole: 'worker',
      senderName: workerName,
      message: text,
      content: text,
      text,
      messageType: 'text',
      createdAt: nowIso,
      updatedAt: nowIso,
      isRead: false,
      status: 'sending',
    };

    setChatInput('');
    setChatMessages((prev) => [...prev, optimisticMsg]);
    scrollToBottom('smooth');

    chatService.sendTypingIndicator(
      conversation.id,
      businessCode,
      workerId,
      'worker',
      false
    );

    // 2. Authoritative server write & instant broadcast
    try {
      const sent = await chatService.sendMessage({
        conversationId: conversation.id,
        clientMessageId,
        businessCode,
        senderUserId: workerId,
        senderWorkerId: workerId,
        senderRole: 'worker',
        senderName: workerName,
        message: text,
        content: text,
      });

      console.log('[CHAT][EMPLOYEE][PERSIST]', {
        success: true,
        messageId: sent.id,
        createdAt: sent.createdAt,
      });

      // 3. Reconcile optimistic message
      setChatMessages((prev) =>
        prev.map((m) =>
          m.clientMessageId === clientMessageId || m.id === clientMessageId
            ? { ...sent, clientMessageId, status: 'sent' }
            : m
        )
      );
      loadConversations();
    } catch (err) {
      console.error('Failed to send message:', err);
      setChatMessages((prev) =>
        prev.map((m) =>
          m.clientMessageId === clientMessageId || m.id === clientMessageId
            ? { ...m, status: 'failed' }
            : m
        )
      );
    }
  };

  // Retry sending a failed message
  const handleRetryMessage = async (failedMsg: ChatMessage) => {
    if (!conversation || !businessCode) return;

    setChatMessages((prev) =>
      prev.map((m) =>
        m.id === failedMsg.id ? { ...m, status: 'sending' } : m
      )
    );

    try {
      const sent = await chatService.sendMessage({
        conversationId: conversation.id,
        clientMessageId: failedMsg.clientMessageId || failedMsg.id,
        businessCode,
        senderUserId: failedMsg.senderUserId,
        senderWorkerId: failedMsg.senderWorkerId,
        senderRole: 'worker',
        senderName: failedMsg.senderName,
        message: failedMsg.message || failedMsg.content,
        content: failedMsg.content || failedMsg.message,
      });

      setChatMessages((prev) =>
        prev.map((m) =>
          m.id === failedMsg.id
            ? { ...sent, clientMessageId: failedMsg.clientMessageId, status: 'sent' }
            : m
        )
      );
      loadConversations();
    } catch (err) {
      setChatMessages((prev) =>
        prev.map((m) =>
          m.id === failedMsg.id ? { ...m, status: 'failed' } : m
        )
      );
    }
  };

  // Fetch Notifications
  const fetchNotifications = async () => {
    if (!businessCode) return;
    try {
      const activeId = user?.workerId || user?.id || workerId;
      const data = await notificationService.getNotifications(activeId, 'worker', businessCode);
      setNotifications(data);
    } catch (err) {
      console.error('Error fetching employee messages:', err);
    } finally {
      setIsLoadingNotifs(false);
    }
  };

  useEffect(() => {
    fetchNotifications();

    const unsubscribeNotifs = notificationService.subscribe(fetchNotifications);
    const intervalNotifs = setInterval(fetchNotifications, 5000);

    return () => {
      unsubscribeNotifs();
      clearInterval(intervalNotifs);
    };
  }, [workerId, businessCode]);

  const isBroadcast = (n: AppNotification) => {
    return (
      n.recipientType === 'broadcast' ||
      n.recipientType === 'everyone' ||
      n.userId === 'all' ||
      n.title.toLowerCase().includes('broadcast') ||
      n.title.toLowerCase().includes('announcement')
    );
  };

  const handleMarkAsRead = async (id: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    try {
      await notificationService.markAsRead(id);
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, isRead: true } : n))
      );
      if (selectedMessage && selectedMessage.id === id) {
        setSelectedMessage((prev) => (prev ? { ...prev, isRead: true } : null));
      }
    } catch (err) {
      console.error('Error marking message as read:', err);
    }
  };

  const handleMarkAllRead = async () => {
    if (!businessCode) return;
    try {
      await notificationService.markAllAsRead(workerId, 'worker', businessCode);
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    } catch (err) {
      console.error('Error marking all messages as read:', err);
    }
  };

  const handleOpenMessage = (msg: AppNotification) => {
    setSelectedMessage(msg);
    if (!msg.isRead) {
      handleMarkAsRead(msg.id);
    }
  };

  const filteredNotifications = notifications.filter((n) => {
    if (activeTab === 'personal' && isBroadcast(n)) return false;
    if (activeTab === 'broadcast' && !isBroadcast(n)) return false;
    if (unreadOnly && n.isRead) return false;

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchTitle = n.title.toLowerCase().includes(q);
      const matchMsg = n.message.toLowerCase().includes(q);
      const matchSender = (n.createdBy || '').toLowerCase().includes(q);
      if (!matchTitle && !matchMsg && !matchSender) return false;
    }

    return true;
  });

  const totalNotifsUnread = notifications.filter((n) => !n.isRead).length;
  const personalUnread = notifications.filter((n) => !isBroadcast(n) && !n.isRead).length;
  const broadcastUnread = notifications.filter((n) => isBroadcast(n) && !n.isRead).length;

  // Filter colleagues in search (scoped strictly to current business)
  const filteredColleagues = colleagues.filter((colleague) => {
    if (!colleagueSearch.trim()) return true;
    const q = colleagueSearch.toLowerCase();
    const nameMatch = (colleague.fullName || '').toLowerCase().includes(q);
    const idMatch = (colleague.id || '').toLowerCase().includes(q);
    const desigMatch = (colleague.designation || '').toLowerCase().includes(q);
    const deptMatch = (colleague.department || '').toLowerCase().includes(q);
    return nameMatch || idMatch || desigMatch || deptMatch;
  });

  // Calculate unread count for Owner conversation
  const ownerConvo = allConversations.find(
    (c) => c.type !== 'worker_worker' && !c.participant2Id && c.workerId === workerId
  );
  const ownerUnread = ownerConvo?.unreadCount || 0;

  // Helper: get unread count for a colleague
  const getColleagueUnread = (cId: string) => {
    const sorted = [workerId, cId].sort();
    const convo = allConversations.find((c) => {
      if (c.type === 'worker_worker' || c.participant2Id) {
        const parts = (c.participantIds || [c.workerId, c.participant2Id || '']).sort();
        return parts[0] === sorted[0] && parts[1] === sorted[1];
      }
      return false;
    });
    return convo?.unreadCount || 0;
  };

  // Helper: get last message preview for colleague
  const getColleagueLastMsg = (cId: string) => {
    const sorted = [workerId, cId].sort();
    const convo = allConversations.find((c) => {
      if (c.type === 'worker_worker' || c.participant2Id) {
        const parts = (c.participantIds || [c.workerId, c.participant2Id || '']).sort();
        return parts[0] === sorted[0] && parts[1] === sorted[1];
      }
      return false;
    });
    return convo?.lastMessage;
  };

  // Total unread messages across all chats (Owner + Peer)
  const totalChatUnread = allConversations.reduce((acc, curr) => acc + (curr.unreadCount || 0), 0);

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -10 }}
      className="min-h-screen bg-background text-on-background pb-20 select-none flex flex-col"
    >
      {/* Top Header */}
      <header className="sticky top-0 z-40 bg-surface/95 backdrop-blur-md border-b border-outline-variant/10 px-4 h-16 flex items-center justify-between shadow-xs">
        <div className="flex items-center gap-3">
          {onBack && (
            <button
              onClick={onBack}
              className="w-10 h-10 rounded-full flex items-center justify-center hover:bg-surface-container transition-colors cursor-pointer text-on-surface"
              title="Go back"
            >
              <span className="material-symbols-outlined text-xl">arrow_back</span>
            </button>
          )}
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-primary text-2xl">
              {viewMode === 'chat' ? 'forum' : 'notifications'}
            </span>
            <div>
              <h1 className="font-title-lg font-black text-on-surface text-base sm:text-lg">
                Messages
              </h1>
              <p className="text-[10px] text-on-surface-variant font-medium">
                {viewMode === 'chat'
                  ? chatTarget === 'owner'
                    ? 'Owner ↔ Employee Live Channel'
                    : `Colleague Chat • ${(chatTarget as Worker).fullName}`
                  : 'Company announcements & updates'}
              </p>
            </div>
          </div>
        </div>

        {viewMode === 'notifications' && (
          <button
            onClick={handleMarkAllRead}
            className="text-primary text-xs font-extrabold hover:underline cursor-pointer flex items-center gap-1 bg-primary/10 px-3 py-1.5 rounded-full transition-all hover:bg-primary/20"
          >
            <span className="material-symbols-outlined text-sm">done_all</span>
            <span className="hidden sm:inline">Mark all read</span>
          </button>
        )}
      </header>

      {/* Main Container */}
      <main className="max-w-4xl mx-auto px-3 sm:px-4 pt-3 flex-1 flex flex-col w-full space-y-3">
        {/* Top-Level Mode Selector */}
        <div className="bg-surface-container p-1 rounded-2xl flex items-center gap-1 border border-outline-variant/15 shadow-2xs">
          <button
            onClick={() => {
              setViewMode('chat');
              if (conversation) {
                chatService.markMessagesAsRead(conversation.id, 'worker', businessCode || '', workerId);
              }
            }}
            className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-extrabold transition-all flex items-center justify-center gap-2 cursor-pointer ${
              viewMode === 'chat'
                ? 'bg-surface text-primary shadow-xs border border-outline-variant/10'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            <span className="material-symbols-outlined text-base">chat</span>
            <span>Live Chat</span>
            {totalChatUnread > 0 && (
              <span className="bg-primary text-on-primary font-black text-[10px] px-1.5 py-0.2 rounded-full">
                {totalChatUnread}
              </span>
            )}
          </button>

          <button
            onClick={() => setViewMode('notifications')}
            className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-extrabold transition-all flex items-center justify-center gap-2 cursor-pointer ${
              viewMode === 'notifications'
                ? 'bg-surface text-primary shadow-xs border border-outline-variant/10'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            <span className="material-symbols-outlined text-base">campaign</span>
            <span>Announcements &amp; Alerts</span>
            {totalNotifsUnread > 0 && (
              <span className="bg-amber-100 text-amber-900 font-black text-[10px] px-1.5 py-0.2 rounded-full">
                {totalNotifsUnread}
              </span>
            )}
          </button>
        </div>

        {/* ======================================================== */}
        {/* VIEW MODE 1: LIVE CHAT (OWNER & COLLEAGUES)              */}
        {/* ======================================================== */}
        {viewMode === 'chat' && (
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 flex-1 min-h-[550px] md:h-[72vh]">
            {/* Left Sidebar: People / Contacts List (Owner & Same-business Colleagues) */}
            <div
              className={`md:col-span-4 bg-surface rounded-3xl border border-outline-variant/20 shadow-sm flex flex-col overflow-hidden ${
                mobileChatView === 'chat' ? 'hidden md:flex' : 'flex'
              } min-h-[500px] md:min-h-0 md:h-full`}
            >
              <div className="p-3 border-b border-outline-variant/15 bg-surface-container-lowest flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-primary text-lg">group</span>
                  <span className="text-xs font-black text-on-surface tracking-wide uppercase">People</span>
                </div>
                <span className="text-[10px] font-bold text-on-surface-variant bg-surface-container px-2 py-0.5 rounded-full">
                  {colleagues.length + 1}
                </span>
              </div>

              {/* Colleague Search Input (restricted to authenticated business) */}
              <div className="p-2 border-b border-outline-variant/10 bg-surface">
                <div className="relative">
                  <span className="material-symbols-outlined absolute left-2.5 top-1/2 -translate-y-1/2 text-sm text-on-surface-variant">
                    search
                  </span>
                  <input
                    type="text"
                    placeholder="Search colleagues..."
                    value={colleagueSearch}
                    onChange={(e) => setColleagueSearch(e.target.value)}
                    className="w-full bg-surface-container-low pl-8 pr-3 py-1.5 text-xs rounded-xl border border-outline-variant/15 text-on-surface placeholder:text-on-surface-variant/60 focus:outline-none focus:border-primary"
                  />
                  {colleagueSearch && (
                    <button
                      onClick={() => setColleagueSearch('')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-on-surface-variant hover:text-on-surface"
                    >
                      <span className="material-symbols-outlined text-sm">close</span>
                    </button>
                  )}
                </div>
              </div>

              {/* People List */}
              <div className="flex-1 overflow-y-auto divide-y divide-outline-variant/10 p-1">
                {/* 1. BUSINESS OWNER */}
                <button
                  type="button"
                  onClick={() => {
                    setChatTarget('owner');
                    setMobileChatView('chat');
                  }}
                  className={`w-full text-left p-2.5 rounded-2xl transition-all flex items-center gap-3 cursor-pointer ${
                    chatTarget === 'owner'
                      ? 'bg-primary/10 border border-primary/20 text-primary'
                      : 'hover:bg-surface-container text-on-surface'
                  }`}
                >
                  <div className="relative flex-shrink-0">
                    <div className="w-10 h-10 rounded-full bg-amber-500/15 text-amber-600 flex items-center justify-center font-black text-sm border border-amber-500/30">
                      👑
                    </div>
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-extrabold truncate">Business Owner</p>
                      {ownerUnread > 0 && (
                        <span className="bg-primary text-on-primary text-[10px] font-black px-1.5 py-0.2 rounded-full">
                          {ownerUnread}
                        </span>
                      )}
                    </div>
                    <p className="text-[10px] text-on-surface-variant truncate">
                      {ownerConvo?.lastMessage || 'Direct management channel'}
                    </p>
                  </div>
                </button>

                {/* Section Header: Colleagues */}
                <div className="px-3 py-1.5 text-[9px] font-black text-on-surface-variant/70 uppercase tracking-wider bg-surface-container-lowest/50 mt-1 rounded-lg">
                  Colleagues ({filteredColleagues.length})
                </div>

                {/* 2. SAME-BUSINESS COLLEAGUES */}
                {isLoadingColleagues ? (
                  <div className="py-6 text-center text-xs text-on-surface-variant">
                    <span className="material-symbols-outlined animate-spin text-primary text-base">sync</span>
                  </div>
                ) : filteredColleagues.length === 0 ? (
                  <div className="py-6 text-center text-xs text-on-surface-variant px-2">
                    <p className="font-bold text-[11px]">No colleagues found</p>
                    <p className="text-[10px] text-on-surface-variant/70">
                      {colleagueSearch ? 'No match for search' : 'Only you in this organization'}
                    </p>
                  </div>
                ) : (
                  filteredColleagues.map((colleague) => {
                    const isSelected =
                      chatTarget !== 'owner' && (chatTarget as Worker).id === colleague.id;
                    const unread = getColleagueUnread(colleague.id);
                    const lastMsg = getColleagueLastMsg(colleague.id);

                    return (
                      <button
                        key={colleague.id}
                        type="button"
                        onClick={() => {
                          setChatTarget(colleague);
                          setMobileChatView('chat');
                        }}
                        className={`w-full text-left p-2.5 rounded-2xl transition-all flex items-center gap-3 cursor-pointer ${
                          isSelected
                            ? 'bg-primary/10 border border-primary/20 text-primary'
                            : 'hover:bg-surface-container text-on-surface'
                        }`}
                      >
                        <div className="relative flex-shrink-0">
                          {colleague.profilePhoto || colleague.avatarUrl ? (
                            <img
                              src={colleague.profilePhoto || colleague.avatarUrl}
                              alt={colleague.fullName}
                              className="w-10 h-10 rounded-full object-cover border border-outline-variant/30"
                            />
                          ) : (
                            <div className="w-10 h-10 rounded-full bg-surface-container text-on-surface font-extrabold text-xs flex items-center justify-center border border-outline-variant/20">
                              {colleague.fullName.charAt(0).toUpperCase()}
                            </div>
                          )}
                        </div>

                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between">
                            <p className="text-xs font-extrabold truncate text-on-surface">
                              {colleague.fullName}
                            </p>
                            {unread > 0 && (
                              <span className="bg-primary text-on-primary text-[10px] font-black px-1.5 py-0.2 rounded-full">
                                {unread}
                              </span>
                            )}
                          </div>
                          <p className="text-[10px] text-on-surface-variant truncate">
                            {lastMsg || colleague.designation || colleague.department || 'Colleague'}
                          </p>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            {/* Right Pane: Live Chat Stream */}
            <div
              className={`md:col-span-8 bg-surface rounded-3xl border border-outline-variant/20 shadow-sm flex flex-col overflow-hidden ${
                mobileChatView === 'list' ? 'hidden md:flex' : 'flex'
              } min-h-[500px] md:min-h-0 md:h-full`}
            >
              {/* Chat Room Subheader */}
              <div className="p-3.5 border-b border-outline-variant/15 bg-surface-container-lowest flex items-center justify-between">
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => setMobileChatView('list')}
                    className="md:hidden w-8 h-8 flex items-center justify-center rounded-full hover:bg-surface-container text-on-surface"
                    title="Back to People"
                    aria-label="Back to People"
                  >
                    <span className="material-symbols-outlined text-[20px]">arrow_back</span>
                  </button>

                  <div className="relative flex-shrink-0">
                    {chatTarget === 'owner' ? (
                      <div className="w-10 h-10 rounded-full bg-primary/15 text-primary flex items-center justify-center font-black text-sm">
                        👑
                      </div>
                    ) : (chatTarget as Worker).profilePhoto || (chatTarget as Worker).avatarUrl ? (
                      <img
                        src={(chatTarget as Worker).profilePhoto || (chatTarget as Worker).avatarUrl}
                        alt={(chatTarget as Worker).fullName}
                        className="w-10 h-10 rounded-full object-cover border border-outline-variant/30"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-full bg-primary/10 text-primary flex items-center justify-center font-black text-sm">
                        {(chatTarget as Worker).fullName.charAt(0).toUpperCase()}
                      </div>
                    )}
                    <span
                      className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full border-2 border-surface ${
                        isCounterpartOnline ? 'bg-emerald-500' : 'bg-slate-300'
                      }`}
                    />
                  </div>

                  <div className="min-w-0">
                    <h2 className="text-xs md:text-sm font-black text-on-surface truncate">
                      {chatTarget === 'owner' ? 'Business Owner / Admin' : (chatTarget as Worker).fullName}
                    </h2>
                    <p className="text-[10px] text-on-surface-variant font-medium truncate">
                      {isCounterpartTyping ? (
                        <span className="text-primary font-bold animate-pulse">
                          {chatTarget === 'owner' ? 'Owner' : (chatTarget as Worker).fullName} is typing...
                        </span>
                      ) : isCounterpartOnline ? (
                        <span className="text-emerald-600 font-bold">🟢 Active now</span>
                      ) : (
                        <span>
                          {chatTarget === 'owner'
                            ? 'Direct private channel'
                            : (chatTarget as Worker).designation || 'Colleague'}
                        </span>
                      )}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-shrink-0">
                  {realtimeStatus === 'CONNECTED' ? (
                    <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-600 flex items-center gap-1.5 border border-emerald-500/20 shadow-2xs">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                      <span>Live</span>
                    </span>
                  ) : realtimeStatus === 'RECONNECTING' || realtimeStatus === 'CONNECTING' ? (
                    <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-amber-500/10 text-amber-600 flex items-center gap-1.5 border border-amber-500/20 shadow-2xs">
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-ping" />
                      <span>Syncing...</span>
                    </span>
                  ) : (
                    <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-rose-500/10 text-rose-600 flex items-center gap-1.5 border border-rose-500/20 shadow-2xs">
                      <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                      <span>Offline</span>
                    </span>
                  )}
                </div>
              </div>

              {/* Chat Messages Stream */}
              <div
                ref={chatScrollRef}
                className="flex-1 p-4 overflow-y-auto space-y-3 bg-surface-container-low/30"
              >
                {isLoadingChat ? (
                  <div className="h-full flex items-center justify-center text-xs text-on-surface-variant space-y-2">
                    <span className="material-symbols-outlined animate-spin text-primary text-2xl">sync</span>
                  </div>
                ) : chatMessages.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center p-6 space-y-2 text-on-surface-variant">
                    <span className="material-symbols-outlined text-4xl text-outline">chat</span>
                    <p className="font-extrabold text-xs text-on-surface">No messages yet</p>
                    <p className="text-[11px] max-w-xs text-on-surface-variant/70">
                      {chatTarget === 'owner'
                        ? 'Send a message to your business owner. Your conversation will appear here in real-time.'
                        : `Start a direct conversation with ${(chatTarget as Worker).fullName}. Only employees in your organization can chat.`}
                    </p>
                  </div>
                ) : (
                  chatMessages.map((msg, index) => {
                    const normalized = normalizeChatMessage(msg);
                    if (!normalized || !normalized.content) {
                      return null; // Never render empty bubble
                    }

                    const isSelf =
                      normalized.senderUserId === workerId ||
                      normalized.senderWorkerId === workerId ||
                      (chatTarget === 'owner' && normalized.senderRole === 'worker');
                    const showDateDivider =
                      index === 0 ||
                      formatDateSeparator(normalized.createdAt) !==
                        formatDateSeparator(chatMessages[index - 1]?.createdAt || '');

                    return (
                      <React.Fragment key={normalized.id || normalized.clientMessageId || `wmsg_${index}`}>
                        {showDateDivider && (
                          <div className="flex justify-center my-3">
                            <span className="text-[10px] font-bold bg-surface-container px-3 py-1 rounded-full text-on-surface-variant shadow-2xs border border-outline-variant/10">
                              {formatDateSeparator(normalized.createdAt)}
                            </span>
                          </div>
                        )}

                        <div className={`flex ${isSelf ? 'justify-end' : 'justify-start'}`}>
                          <div
                            className={`max-w-[80%] sm:max-w-[70%] rounded-2xl px-4 py-2.5 shadow-2xs relative text-left ${
                              isSelf
                                ? 'bg-primary text-on-primary rounded-br-xs'
                                : 'bg-surface text-on-surface border border-outline-variant/20 rounded-bl-xs'
                            }`}
                          >
                            <p className="text-xs leading-relaxed whitespace-pre-wrap break-words font-medium">
                              {normalized.content}
                            </p>
                            <div
                              className={`flex items-center justify-end gap-1.5 mt-1 text-[9px] font-bold ${
                                isSelf ? 'text-on-primary/80' : 'text-on-surface-variant/70'
                              }`}
                            >
                              <span>{formatMessageTime(normalized.createdAt)}</span>
                              {isSelf && (
                                <span>
                                  {normalized.status === 'sending' ? (
                                    <span className="flex items-center gap-1 opacity-80" title="Sending...">
                                      <span className="material-symbols-outlined text-[12px] animate-spin">
                                        progress_activity
                                      </span>
                                      <span className="text-[8px]">Sending...</span>
                                    </span>
                                  ) : normalized.status === 'failed' ? (
                                    <span className="flex items-center gap-1 text-rose-200">
                                      <span className="material-symbols-outlined text-[13px] text-rose-300">
                                        error
                                      </span>
                                      <span>Failed</span>
                                      <button
                                        type="button"
                                        onClick={() => handleRetryMessage(normalized)}
                                        className="underline text-white font-bold ml-0.5 hover:text-cyan-200 cursor-pointer"
                                      >
                                        Retry
                                      </button>
                                    </span>
                                  ) : normalized.isRead || normalized.status === 'read' ? (
                                    <span
                                      className="material-symbols-outlined text-[14px] text-cyan-300 font-black"
                                      title="Read"
                                    >
                                      done_all
                                    </span>
                                  ) : (
                                    <span
                                      className="material-symbols-outlined text-[14px]"
                                      title="Sent"
                                    >
                                      check
                                    </span>
                                  )}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </React.Fragment>
                    );
                  })
                )}

                {/* Typing indicator bubble */}
                {isCounterpartTyping && (
                  <div className="flex justify-start">
                    <div className="bg-surface border border-outline-variant/20 rounded-2xl rounded-bl-xs px-4 py-2.5 shadow-2xs flex items-center gap-1.5">
                      <span className="text-[11px] font-semibold text-on-surface-variant">
                        {chatTarget === 'owner' ? 'Owner is typing' : `${(chatTarget as Worker).fullName} is typing`}
                      </span>
                      <span className="flex gap-1 items-center">
                        <span className="w-1.5 h-1.5 bg-primary rounded-full animate-bounce" />
                        <span className="w-1.5 h-1.5 bg-primary rounded-full animate-bounce [animation-delay:0.2s]" />
                        <span className="w-1.5 h-1.5 bg-primary rounded-full animate-bounce [animation-delay:0.4s]" />
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Chat Composer Bar */}
              <form
                onSubmit={handleSendChatMessage}
                className="p-3 bg-surface border-t border-outline-variant/20 flex items-center gap-2 sticky bottom-0 z-10"
              >
                <input
                  type="text"
                  placeholder={
                    chatTarget === 'owner'
                      ? 'Type a message to Owner...'
                      : `Message ${(chatTarget as Worker).fullName}...`
                  }
                  value={chatInput}
                  onChange={handleChatInputChange}
                  className="flex-1 min-h-[44px] h-11 bg-surface-container border border-outline-variant/20 rounded-2xl px-4 py-2 text-xs md:text-sm font-medium text-on-surface focus:outline-none focus:border-primary focus:bg-surface transition-all"
                />

                <button
                  type="submit"
                  disabled={!chatInput.trim()}
                  className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-2xl bg-primary text-on-primary flex items-center justify-center hover:bg-primary/90 active:scale-95 transition-all disabled:opacity-40 disabled:cursor-not-allowed shadow-xs cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[18px]">send</span>
                </button>
              </form>
            </div>
          </div>
        )}

        {/* ======================================================== */}
        {/* VIEW MODE 2: ANNOUNCEMENTS & NOTIFICATIONS (PRESERVED)   */}
        {/* ======================================================== */}
        {viewMode === 'notifications' && (
          <div className="space-y-3">
            {/* Tab Navigation */}
            <div className="bg-surface-container p-1 rounded-2xl flex items-center gap-1 border border-outline-variant/10 shadow-xs">
              <button
                onClick={() => setActiveTab('all')}
                className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                  activeTab === 'all'
                    ? 'bg-surface text-primary shadow-xs border border-outline-variant/10'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                <span className="material-symbols-outlined text-base">inbox</span>
                <span>All</span>
                {totalNotifsUnread > 0 && (
                  <span className="w-2 h-2 rounded-full bg-primary inline-block"></span>
                )}
              </button>

              <button
                onClick={() => setActiveTab('personal')}
                className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                  activeTab === 'personal'
                    ? 'bg-surface text-primary shadow-xs border border-outline-variant/10'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                <span className="material-symbols-outlined text-base">person</span>
                <span>Personal</span>
                {personalUnread > 0 && (
                  <span className="bg-primary/10 text-primary font-black text-[10px] px-1.5 py-0.2 rounded-full">
                    {personalUnread}
                  </span>
                )}
              </button>

              <button
                onClick={() => setActiveTab('broadcast')}
                className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                  activeTab === 'broadcast'
                    ? 'bg-surface text-amber-800 shadow-xs border border-outline-variant/10'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                <span className="material-symbols-outlined text-base">campaign</span>
                <span>Broadcasts</span>
                {broadcastUnread > 0 && (
                  <span className="bg-amber-100 text-amber-900 font-black text-[10px] px-1.5 py-0.2 rounded-full">
                    {broadcastUnread}
                  </span>
                )}
              </button>
            </div>

            {/* Filter Bar */}
            <div className="flex gap-2">
              <div className="relative flex-1">
                <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant text-base">
                  search
                </span>
                <input
                  type="text"
                  placeholder="Search announcements..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full bg-surface border border-outline-variant/20 rounded-2xl pl-9 pr-4 py-2 text-xs text-on-surface placeholder:text-on-surface-variant/50 focus:outline-none focus:border-primary"
                />
              </div>

              <button
                onClick={() => setUnreadOnly(!unreadOnly)}
                className={`px-3 py-2 rounded-2xl text-xs font-bold flex items-center gap-1.5 border transition-all cursor-pointer ${
                  unreadOnly
                    ? 'bg-primary text-on-primary border-primary'
                    : 'bg-surface text-on-surface-variant border-outline-variant/20 hover:bg-surface-container'
                }`}
              >
                <span className="material-symbols-outlined text-sm">filter_alt</span>
                <span>Unread</span>
              </button>
            </div>

            {/* Notifications Feed */}
            {isLoadingNotifs ? (
              <div className="py-12 text-center text-xs text-on-surface-variant space-y-2">
                <span className="material-symbols-outlined animate-spin text-primary text-2xl">sync</span>
                <p>Loading notifications...</p>
              </div>
            ) : filteredNotifications.length === 0 ? (
              <div className="py-16 text-center text-xs text-on-surface-variant space-y-3">
                <span className="material-symbols-outlined text-4xl text-outline">notifications_off</span>
                <p className="font-extrabold text-xs text-on-surface">No notifications found</p>
                <p className="text-[11px] text-on-surface-variant/70">
                  {unreadOnly ? 'No unread messages.' : 'Announcements from management will appear here.'}
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredNotifications.map((notif) => {
                  const broadcast = isBroadcast(notif);

                  return (
                    <div
                      key={notif.id}
                      onClick={() => handleOpenMessage(notif)}
                      className={`p-3.5 rounded-2xl border transition-all cursor-pointer text-left ${
                        notif.isRead
                          ? 'bg-surface border-outline-variant/15 opacity-80 hover:opacity-100 hover:border-outline-variant/40'
                          : 'bg-surface-container-lowest border-primary/30 shadow-2xs hover:border-primary'
                      }`}
                    >
                      <div className="flex justify-between items-start gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            className={`material-symbols-outlined text-lg ${
                              broadcast ? 'text-amber-600' : 'text-primary'
                            }`}
                          >
                            {broadcast ? 'campaign' : 'mail'}
                          </span>
                          <h3
                            className={`text-xs ${
                              notif.isRead ? 'font-semibold text-on-surface' : 'font-black text-on-surface'
                            }`}
                          >
                            {notif.title}
                          </h3>
                        </div>

                        <div className="flex items-center gap-1.5 flex-shrink-0">
                          <span className="text-[10px] text-on-surface-variant font-medium">
                            {formatTimeAgo(notif.createdAt)}
                          </span>
                          {!notif.isRead && (
                            <span className="w-2 h-2 rounded-full bg-primary" />
                          )}
                        </div>
                      </div>

                      <p className="text-xs text-on-surface-variant font-normal mt-1.5 line-clamp-2 leading-relaxed">
                        {notif.message}
                      </p>

                      <div className="mt-2 flex items-center justify-between text-[10px] text-on-surface-variant/70 font-semibold pt-1 border-t border-outline-variant/10">
                        <span>From: {notif.createdBy || 'Business Owner'}</span>
                        <span className="text-primary font-bold hover:underline">Tap to read</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </main>

      {/* Notification Reader Modal (Preserved) */}
      <AnimatePresence>
        {selectedMessage && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-surface p-6 rounded-3xl border border-outline-variant/30 shadow-2xl max-w-md w-full space-y-4 text-left"
            >
              <div className="flex justify-between items-start">
                <div className="flex items-center gap-2">
                  <span
                    className={`material-symbols-outlined text-2xl ${
                      isBroadcast(selectedMessage) ? 'text-amber-600' : 'text-primary'
                    }`}
                  >
                    {isBroadcast(selectedMessage) ? 'campaign' : 'mail'}
                  </span>
                  <div>
                    <h3 className="font-extrabold text-sm text-on-surface">
                      {selectedMessage.title}
                    </h3>
                    <p className="text-[10px] text-on-surface-variant">
                      {isBroadcast(selectedMessage) ? 'Company Announcement' : 'Direct Notification'}
                    </p>
                  </div>
                </div>

                <button
                  onClick={() => setSelectedMessage(null)}
                  className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-surface-container text-on-surface-variant hover:text-on-surface"
                >
                  <span className="material-symbols-outlined text-lg">close</span>
                </button>
              </div>

              <div className="bg-surface-container-low p-4 rounded-2xl border border-outline-variant/15 text-xs text-on-surface font-normal leading-relaxed whitespace-pre-wrap max-h-60 overflow-y-auto">
                {selectedMessage.message}
              </div>

              <div className="flex justify-between items-center text-[10px] text-on-surface-variant/80 font-bold pt-2 border-t border-outline-variant/10">
                <span>Sender: {selectedMessage.createdBy || 'Business Owner'}</span>
                <span>{selectedMessage.createdAt}</span>
              </div>

              <div className="flex justify-end pt-1">
                <button
                  onClick={() => setSelectedMessage(null)}
                  className="px-5 py-2 bg-primary text-on-primary rounded-full text-xs font-bold hover:bg-primary/90 cursor-pointer shadow-xs"
                >
                  Close
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
