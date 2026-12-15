import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Worker, AppNotification, ChatConversation, ChatMessage, RealtimeStatus } from '../types';
import { workerService, notificationService, chatService, normalizeChatMessage, mergeChatMessage, mergeChatMessages } from '../services/supabase';
import { useAuth } from '../providers/AuthProvider';

interface CommunicationsProps {
  onBack: () => void;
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

export default function Communications({ onBack }: CommunicationsProps) {
  const { businessCode, user } = useAuth();
  const [activeTab, setActiveTab] = useState<'chat' | 'individual' | 'broadcast' | 'history'>('chat');
  const [workers, setWorkers] = useState<Worker[]>([]);
  const [isLoadingWorkers, setIsLoadingWorkers] = useState(true);

  // Chat States
  const [conversations, setConversations] = useState<ChatConversation[]>([]);
  const [selectedConvo, setSelectedConvo] = useState<ChatConversation | null>(null);
  const [selectedWorker, setSelectedWorker] = useState<Worker | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [isLoadingMessages, setIsLoadingMessages] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [isSendingChat, setIsSendingChat] = useState(false);
  const [chatSearch, setChatSearch] = useState('');
  const [chatFilter, setChatFilter] = useState<'all' | 'direct' | 'team'>('all');
  const [isEmployeeTyping, setIsEmployeeTyping] = useState(false);
  const [onlineUsers, setOnlineUsers] = useState<Set<string>>(new Set());
  const [realtimeStatus, setRealtimeStatus] = useState<RealtimeStatus>('DISCONNECTED');
  const chatScrollRef = useRef<HTMLDivElement>(null);
  const typingTimeoutRef = useRef<any>(null);
  const lastMsgTimestampRef = useRef<string | null>(null);

  // Individual Form
  const [selectedWorkerId, setSelectedWorkerId] = useState<string>('');
  const [indTitle, setIndTitle] = useState('');
  const [indMessage, setIndMessage] = useState('');
  const [isSendingInd, setIsSendingInd] = useState(false);

  // Broadcast Form
  const [bcastTitle, setBcastTitle] = useState('');
  const [bcastMessage, setBcastMessage] = useState('');
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [isSendingBcast, setIsSendingBcast] = useState(false);

  // History
  const [history, setHistory] = useState<AppNotification[]>([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);

  // Toast
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const triggerToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3000);
  };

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
    scrollToBottom('auto');
  }, [chatMessages, isEmployeeTyping]);

  // Load Workers
  const loadWorkers = async () => {
    if (!businessCode) return;
    try {
      setIsLoadingWorkers(true);
      const data = await workerService.getByBusiness(businessCode);
      const active = data.filter(
        w => w.status !== 'Archived' && (w.status as string) !== 'Deactivated' && (w.status as string) !== 'Suspended'
      );
      setWorkers(active);
      if (active.length > 0 && !selectedWorkerId) {
        setSelectedWorkerId(active[0].id);
      }
    } catch (err) {
      console.error('Error loading workers for communications:', err);
    } finally {
      setIsLoadingWorkers(false);
    }
  };

  // Load History
  const loadHistory = async () => {
    if (!businessCode) return;
    try {
      setIsLoadingHistory(true);
      const data = await notificationService.getNotificationHistory(businessCode);
      setHistory(data);
    } catch (err) {
      console.error('Error loading notification history:', err);
    } finally {
      setIsLoadingHistory(false);
    }
  };

  // Load Chat Conversations
  const loadConversations = async () => {
    if (!businessCode) return;
    try {
      const convos = await chatService.getConversations(businessCode, 'admin');
      setConversations(convos);
    } catch (err) {
      console.error('Error loading conversations:', err);
    }
  };

  useEffect(() => {
    loadWorkers();
    loadHistory();
    loadConversations();
  }, [businessCode]);

  // Keep track of newest message timestamp for reconnect synchronization
  useEffect(() => {
    if (chatMessages.length > 0) {
      const newest = chatMessages[chatMessages.length - 1];
      if (newest && newest.createdAt) {
        lastMsgTimestampRef.current = newest.createdAt;
      }
    }
  }, [chatMessages]);

  // Business-wide Realtime Activity Subscription
  // Updates conversation list, previews, and badges instantly with zero delay
  useEffect(() => {
    if (!businessCode) return;

    const unsubscribeBiz = chatService.subscribeToBusinessChat(businessCode, (activity) => {
      // Business owner receives live updates for all conversations across the business
      // (Direct staff chats and employee-to-employee team chats)

      // 1. Update conversations list preview and unread counts immediately
      setConversations((prev) => {
        const index = prev.findIndex((c) => c.id === activity.conversationId);
        if (index >= 0) {
          const updated = [...prev];
          const target = updated[index];
          const isCurrentActive = selectedConvo?.id === activity.conversationId;
          const isWorkerSender = activity.senderRole === 'worker';

          updated[index] = {
            ...target,
            lastMessage: activity.message,
            lastMessageAt: activity.createdAt,
            lastMessageSenderRole: activity.senderRole,
            unreadCount: isCurrentActive || !isWorkerSender
              ? target.unreadCount || 0
              : (target.unreadCount || 0) + 1,
          };

          // Re-sort latest to top
          return updated.sort((a, b) => {
            const timeA = new Date(a.lastMessageAt || a.updatedAt).getTime();
            const timeB = new Date(b.lastMessageAt || b.updatedAt).getTime();
            return timeB - timeA;
          });
        } else {
          // If conversation is brand new, reload list
          loadConversations();
          return prev;
        }
      });

      // 2. If this conversation is currently open, ensure the message is appended or reconciled without waiting
      if (selectedConvo?.id === activity.conversationId) {
        const incoming = normalizeChatMessage({
          id: activity.messageId,
          clientMessageId: activity.clientMessageId,
          conversationId: activity.conversationId,
          businessCode: activity.businessCode,
          senderUserId: activity.senderUserId,
          senderWorkerId: activity.senderWorkerId,
          senderRole: activity.senderRole,
          senderName: activity.senderName,
          content: activity.message,
          createdAt: activity.createdAt,
          isRead: false,
          status: 'sent',
        });

        if (incoming && incoming.content?.trim()) {
          setChatMessages((prev) => mergeChatMessage(prev, incoming));
          if (activity.senderRole === 'worker') {
            chatService.markMessagesAsRead(activity.conversationId, 'admin', businessCode);
          }
        }
      }
    });

    return () => {
      unsubscribeBiz();
    };
  }, [businessCode, selectedConvo?.id]);

  // Open Chat with a specific worker
  const handleSelectWorkerChat = async (worker: Worker) => {
    if (!businessCode) return;
    setSelectedWorker(worker);
    setIsLoadingMessages(true);
    setIsEmployeeTyping(false);

    try {
      const convo = await chatService.getOrCreateConversation({
        businessCode,
        workerId: worker.id,
        workerName: worker.fullName,
        ownerName: user?.name || user?.fullName || 'Business Owner',
        workerAvatar: worker.avatarUrl,
        workerDesignation: worker.designation,
      });

      setSelectedConvo(convo);

      // Fetch messages
      const msgs = await chatService.getMessages(convo.id, businessCode);
      setChatMessages(msgs);
      if (msgs.length > 0) {
        lastMsgTimestampRef.current = msgs[msgs.length - 1].createdAt;
      }

      // Mark messages read by admin
      await chatService.markMessagesAsRead(convo.id, 'admin', businessCode);
      setConversations((prev) =>
        prev.map((c) => (c.id === convo.id ? { ...c, unreadCount: 0 } : c))
      );
    } catch (err) {
      console.error('Failed to open conversation:', err);
      triggerToast('Unable to open chat conversation. Please retry.');
    } finally {
      setIsLoadingMessages(false);
    }
  };

  // Open an Employee ↔ Employee peer conversation as business owner supervisor
  const handleSelectPeerChat = async (convo: ChatConversation) => {
    if (!businessCode) return;
    setSelectedWorker(null);
    setSelectedConvo(convo);
    setIsLoadingMessages(true);
    setIsEmployeeTyping(false);

    try {
      const msgs = await chatService.getMessages(convo.id, businessCode, undefined, 'admin', 'admin');
      setChatMessages(msgs);
      if (msgs.length > 0) {
        lastMsgTimestampRef.current = msgs[msgs.length - 1].createdAt;
      }

      await chatService.markMessagesAsRead(convo.id, 'admin', businessCode);
      setConversations((prev) =>
        prev.map((c) => (c.id === convo.id ? { ...c, unreadCount: 0 } : c))
      );
    } catch (err) {
      console.error('Failed to open peer conversation:', err);
      triggerToast('Unable to open team chat. Please retry.');
    } finally {
      setIsLoadingMessages(false);
    }
  };

  // Realtime subscription for active chat
  useEffect(() => {
    if (!selectedConvo || !businessCode) return;

    const currentAdminUser = {
      userId: user?.id || 'admin',
      userRole: 'admin' as const,
      userName: user?.name || user?.fullName || 'Business Owner',
    };

    const unsubscribe = chatService.subscribeToConversation(
      selectedConvo.id,
      businessCode,
      currentAdminUser,
      {
        onConnectionChange: (status) => {
          setRealtimeStatus(status);
          // Reconnect synchronization: fetch only messages newer than last known timestamp
          if (status === 'CONNECTED' && lastMsgTimestampRef.current && selectedConvo) {
            chatService
              .getMessages(selectedConvo.id, businessCode, lastMsgTimestampRef.current)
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

          console.log('[CHAT][OWNER][RECEIVE]', {
            conversationId: incoming.conversationId,
            messageId: incoming.id,
            clientMessageId: incoming.clientMessageId,
            senderUserId: incoming.senderUserId,
            contentLength: incoming.content.length,
          });

          setChatMessages((prev) => mergeChatMessage(prev, incoming));

          // If the message is from worker, automatically mark as read
          if (incoming.senderRole === 'worker') {
            chatService.markMessagesAsRead(selectedConvo.id, 'admin', businessCode);
          }

          // Update conversation in sidebar
          setConversations((prev) =>
            prev.map((c) =>
              c.id === selectedConvo.id
                ? {
                    ...c,
                    lastMessage: incoming.content,
                    lastMessageAt: incoming.createdAt,
                    lastMessageSenderRole: incoming.senderRole,
                    unreadCount: 0,
                  }
                : c
            )
          );
        },
        onTyping: (status) => {
          if (status.userRole === 'worker' && status.conversationId === selectedConvo.id) {
            setIsEmployeeTyping(status.isTyping);
            if (status.isTyping) {
              if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
              typingTimeoutRef.current = setTimeout(() => {
                setIsEmployeeTyping(false);
              }, 2500);
            }
          }
        },
        onMessagesRead: (payload) => {
          if (payload.conversationId === selectedConvo.id) {
            setChatMessages((prev) =>
              prev.map((m) =>
                m.senderRole === 'admin' ? { ...m, isRead: true, status: 'read' } : m
              )
            );
          }
        },
        onPresenceChange: (presenceUsers) => {
          const onlineSet = new Set<string>();
          presenceUsers.forEach((p) => {
            if (p.userRole === 'worker') {
              onlineSet.add(p.userId);
            }
          });
          setOnlineUsers(onlineSet);
        },
      }
    );

    return () => {
      unsubscribe();
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    };
  }, [selectedConvo?.id, businessCode]);

  // Fallback recovery polling only if realtime is disconnected
  useEffect(() => {
    if (!selectedConvo || !businessCode || realtimeStatus === 'CONNECTED') return;

    const pollInterval = setInterval(async () => {
      try {
        const msgs = await chatService.getMessages(selectedConvo.id, businessCode);
        setChatMessages((prev) => {
          const pending = prev.filter((m) => m.status === 'sending' || m.status === 'failed');
          const serverIds = new Set(msgs.map((m) => m.id));
          const stillPending = pending.filter((m) => !serverIds.has(m.id));
          return [...msgs, ...stillPending];
        });
      } catch (e) {}
    }, 6000);

    return () => clearInterval(pollInterval);
  }, [selectedConvo?.id, businessCode, realtimeStatus]);

  // Handle typing in input
  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setChatInput(e.target.value);
    if (!selectedConvo || !businessCode) return;

    chatService.sendTypingIndicator(
      selectedConvo.id,
      businessCode,
      user?.id || 'admin',
      'admin',
      true
    );

    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => {
      if (selectedConvo && businessCode) {
        chatService.sendTypingIndicator(
          selectedConvo.id,
          businessCode,
          user?.id || 'admin',
          'admin',
          false
        );
      }
    }, 1500);
  };

  // Send Chat Message with Optimistic 0-delay local update
  const handleSendChatMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!chatInput.trim() || !selectedConvo || !businessCode) return;

    const messageText = chatInput.trim();
    const clientMessageId = `tmp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const nowIso = new Date().toISOString();

    console.log('[CHAT][OWNER][SEND]', {
      conversationId: selectedConvo.id,
      clientMessageId,
      senderUserId: user?.id || 'admin',
      senderRole: 'admin',
      contentLength: messageText.length,
      realtimeStatus,
    });

    // 1. 0-delay Optimistic UI update
    const optimisticMsg: ChatMessage = {
      id: clientMessageId,
      clientMessageId,
      conversationId: selectedConvo.id,
      businessCode,
      senderUserId: user?.id || 'admin',
      senderRole: 'admin',
      senderName: user?.name || user?.fullName || 'Business Owner',
      message: messageText,
      content: messageText,
      text: messageText,
      messageType: 'text',
      createdAt: nowIso,
      updatedAt: nowIso,
      isRead: false,
      status: 'sending',
    };

    setChatInput('');
    setChatMessages((prev) => [...prev, optimisticMsg]);
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }

    // Immediately update sidebar conversation last message preview
    setConversations((prev) =>
      prev.map((c) =>
        c.id === selectedConvo.id
          ? {
              ...c,
              lastMessage: messageText,
              lastMessageAt: nowIso,
              lastMessageSenderRole: 'admin',
            }
          : c
      )
    );

    // Stop typing indicator
    chatService.sendTypingIndicator(
      selectedConvo.id,
      businessCode,
      user?.id || 'admin',
      'admin',
      false
    );

    // 2. Immediate server write & realtime publish
    try {
      const sent = await chatService.sendMessage({
        conversationId: selectedConvo.id,
        clientMessageId,
        businessCode,
        senderUserId: user?.id || 'admin',
        senderRole: 'admin',
        senderName: user?.name || user?.fullName || 'Business Owner',
        message: messageText,
        content: messageText,
      });

      console.log('[CHAT][OWNER][PERSIST]', {
        success: true,
        messageId: sent.id,
        createdAt: sent.createdAt,
      });

      // 3. Reconcile optimistic message with authoritative server response
      setChatMessages((prev) =>
        prev.map((m) =>
          m.clientMessageId === clientMessageId || m.id === clientMessageId
            ? { ...sent, clientMessageId, status: 'sent' }
            : m
        )
      );
    } catch (err) {
      console.error('Failed to send message:', err);
      triggerToast('Unable to send message. Click retry.');
      // Mark as failed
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
    if (!selectedConvo || !businessCode) return;

    // Set status back to sending
    setChatMessages((prev) =>
      prev.map((m) =>
        m.id === failedMsg.id ? { ...m, status: 'sending' } : m
      )
    );

    try {
      const sent = await chatService.sendMessage({
        conversationId: selectedConvo.id,
        clientMessageId: failedMsg.clientMessageId || failedMsg.id,
        businessCode,
        senderUserId: failedMsg.senderUserId,
        senderRole: 'admin',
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
    } catch (err) {
      setChatMessages((prev) =>
        prev.map((m) =>
          m.id === failedMsg.id ? { ...m, status: 'failed' } : m
        )
      );
    }
  };

  // Filtered and sorted workers list for chat roster
  // Workers with recent conversations appear first, ordered by latest message timestamp
  const filteredWorkers = [...workers]
    .filter((w) =>
      w.fullName.toLowerCase().includes(chatSearch.toLowerCase()) ||
      w.id.toLowerCase().includes(chatSearch.toLowerCase()) ||
      (w.designation && w.designation.toLowerCase().includes(chatSearch.toLowerCase()))
    )
    .sort((a, b) => {
      const convoA = conversations.find((c) => c.workerId === a.id);
      const convoB = conversations.find((c) => c.workerId === b.id);
      const timeA = convoA ? new Date(convoA.lastMessageAt || convoA.updatedAt).getTime() : 0;
      const timeB = convoB ? new Date(convoB.lastMessageAt || convoB.updatedAt).getTime() : 0;
      return timeB - timeA;
    });

  // Peer conversations between employees in the business
  const peerConversations = conversations.filter(
    (c) => c.type === 'worker_worker' || Boolean(c.participant2Id)
  );

  const filteredPeerConversations = peerConversations.filter((c) => {
    if (!chatSearch.trim()) return true;
    const q = chatSearch.toLowerCase();
    const name1 = (c.workerName || '').toLowerCase();
    const name2 = (c.participant2Name || '').toLowerCase();
    const lastMsg = (c.lastMessage || '').toLowerCase();
    return name1.includes(q) || name2.includes(q) || lastMsg.includes(q);
  });

  // Send Individual Notification (Existing feature preserved)
  const handleSendIndividual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!indTitle.trim() || !indMessage.trim() || !selectedWorkerId || !businessCode) {
      triggerToast('Please complete all notification fields.');
      return;
    }

    const worker = workers.find((w) => w.id === selectedWorkerId);
    if (!worker) return;

    setIsSendingInd(true);
    try {
      await notificationService.sendNotificationToWorker({
        businessCode,
        workerId: worker.id,
        workerName: worker.fullName,
        title: indTitle.trim(),
        message: indMessage.trim(),
        createdBy: user?.name || user?.fullName || 'Business Owner',
      });

      triggerToast('Notification sent successfully.');
      setIndTitle('');
      setIndMessage('');
      await loadHistory();
    } catch (err) {
      console.error('Failed to send notification:', err);
      triggerToast('Unable to send notification. Please try again.');
    } finally {
      setIsSendingInd(false);
    }
  };

  // Send Broadcast Notification (Existing feature preserved)
  const handleConfirmBroadcast = async () => {
    if (!bcastTitle.trim() || !bcastMessage.trim() || !businessCode) {
      triggerToast('Please complete all notification fields.');
      setShowConfirmModal(false);
      return;
    }

    if (workers.length === 0) {
      triggerToast('No employees found for this business.');
      setShowConfirmModal(false);
      return;
    }

    setIsSendingBcast(true);
    setShowConfirmModal(false);

    try {
      await notificationService.sendBroadcastNotification({
        businessCode,
        activeWorkers: workers.map((w) => ({ id: w.id, fullName: w.fullName })),
        title: bcastTitle.trim(),
        message: bcastMessage.trim(),
        createdBy: user?.name || user?.fullName || 'Business Owner',
      });

      triggerToast('Notification sent successfully.');
      setBcastTitle('');
      setBcastMessage('');
      await loadHistory();
    } catch (err) {
      console.error('Failed to send broadcast:', err);
      triggerToast('Unable to send notification. Please try again.');
    } finally {
      setIsSendingBcast(false);
    }
  };

  return (
    <motion.div
      className="bg-background text-on-background min-h-screen pb-16 select-none flex flex-col"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
    >
      {/* Top Header */}
      <header className="fixed top-0 w-full z-40 bg-surface flex justify-between items-center h-16 px-4 md:px-8 shadow-xs border-b border-outline-variant/10">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="w-10 h-10 flex items-center justify-center rounded-full hover:bg-surface-container-high transition-all active:scale-95 cursor-pointer text-on-surface"
          >
            <span className="material-symbols-outlined">arrow_back</span>
          </button>
          <div>
            <h1 className="text-base md:text-lg font-black text-primary flex items-center gap-2">
              <span>Communications</span>
              <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20">
                Live
              </span>
            </h1>
            <p className="text-[11px] text-on-surface-variant font-medium hidden sm:block">
              Two-way messaging, notifications & company broadcasts
            </p>
          </div>
        </div>

        {/* Action badge */}
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-on-surface-variant bg-surface-container px-3 py-1.5 rounded-full border border-outline-variant/10">
            {workers.length} Members
          </span>
        </div>
      </header>

      {/* Toast Notification */}
      {toastMsg && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 bg-inverse-surface text-inverse-on-surface px-5 py-3 rounded-full shadow-xl flex items-center gap-2 text-xs font-bold border border-outline-variant/20 animate-fade-in">
          <span className="material-symbols-outlined text-[18px] text-tertiary">info</span>
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Main Content Area */}
      <main className="pt-20 px-3 md:px-6 max-w-7xl mx-auto w-full flex-1 flex flex-col space-y-4">
        {/* Navigation Tabs Bar */}
        <div className="flex bg-surface-container p-1 rounded-2xl border border-outline-variant/20 overflow-x-auto no-scrollbar shadow-2xs">
          <button
            onClick={() => setActiveTab('chat')}
            className={`flex-1 min-w-[120px] py-2.5 px-3 text-xs font-extrabold rounded-xl transition-all cursor-pointer flex items-center justify-center gap-2 whitespace-nowrap ${
              activeTab === 'chat'
                ? 'bg-surface text-primary shadow-xs'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            <span className="material-symbols-outlined text-[18px]">chat</span>
            <span>Direct Chat</span>
          </button>

          <button
            onClick={() => setActiveTab('individual')}
            className={`flex-1 min-w-[120px] py-2.5 px-3 text-xs font-extrabold rounded-xl transition-all cursor-pointer flex items-center justify-center gap-2 whitespace-nowrap ${
              activeTab === 'individual'
                ? 'bg-surface text-primary shadow-xs'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            <span className="material-symbols-outlined text-[18px]">person</span>
            <span>Notify Employee</span>
          </button>

          <button
            onClick={() => setActiveTab('broadcast')}
            className={`flex-1 min-w-[120px] py-2.5 px-3 text-xs font-extrabold rounded-xl transition-all cursor-pointer flex items-center justify-center gap-2 whitespace-nowrap ${
              activeTab === 'broadcast'
                ? 'bg-surface text-primary shadow-xs'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            <span className="material-symbols-outlined text-[18px]">campaign</span>
            <span>Notify Everyone</span>
          </button>

          <button
            onClick={() => setActiveTab('history')}
            className={`flex-1 min-w-[100px] py-2.5 px-3 text-xs font-extrabold rounded-xl transition-all cursor-pointer flex items-center justify-center gap-2 whitespace-nowrap ${
              activeTab === 'history'
                ? 'bg-surface text-primary shadow-xs'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            <span className="material-symbols-outlined text-[18px]">history</span>
            <span>History</span>
          </button>
        </div>

        {/* ======================================================== */}
        {/* TAB 1: TWO-WAY REAL-TIME CHAT (WHATSAPP / MESSENGER UI) */}
        {/* ======================================================== */}
        {activeTab === 'chat' && (
          <div className="bg-surface-container-lowest rounded-3xl border border-outline-variant/20 shadow-sm overflow-hidden flex flex-col md:flex-row h-[75vh] min-h-[550px]">
            {/* LEFT COLUMN: CONVERSATION ROSTER */}
            <div
              className={`w-full md:w-80 lg:w-96 border-r border-outline-variant/20 flex flex-col bg-surface ${
                selectedConvo ? 'hidden md:flex' : 'flex'
              }`}
            >
              {/* Category Filter Tabs: Direct Staff vs Employee-to-Employee Chats */}
              <div className="p-2 border-b border-outline-variant/10 bg-surface-container-low/40">
                <div className="flex bg-surface-container p-1 rounded-xl gap-1 text-xs font-bold">
                  <button
                    type="button"
                    onClick={() => setChatFilter('all')}
                    className={`flex-1 py-1.5 px-2 rounded-lg transition-all cursor-pointer text-center text-[11px] ${
                      chatFilter === 'all'
                        ? 'bg-surface text-primary shadow-xs font-black'
                        : 'text-on-surface-variant hover:text-on-surface'
                    }`}
                  >
                    All Chats
                  </button>
                  <button
                    type="button"
                    onClick={() => setChatFilter('direct')}
                    className={`flex-1 py-1.5 px-2 rounded-lg transition-all cursor-pointer text-center text-[11px] ${
                      chatFilter === 'direct'
                        ? 'bg-surface text-primary shadow-xs font-black'
                        : 'text-on-surface-variant hover:text-on-surface'
                    }`}
                  >
                    Direct Staff ({workers.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setChatFilter('team')}
                    className={`flex-1 py-1.5 px-2 rounded-lg transition-all cursor-pointer text-center text-[11px] flex items-center justify-center gap-1 ${
                      chatFilter === 'team'
                        ? 'bg-surface text-primary shadow-xs font-black'
                        : 'text-on-surface-variant hover:text-on-surface'
                    }`}
                  >
                    <span>Team ({peerConversations.length})</span>
                  </button>
                </div>
              </div>

              {/* Search Bar */}
              <div className="p-3 border-b border-outline-variant/10">
                <div className="relative">
                  <span className="material-symbols-outlined absolute left-3 top-2.5 text-[18px] text-on-surface-variant">
                    search
                  </span>
                  <input
                    type="text"
                    placeholder="Search employees or team chats..."
                    value={chatSearch}
                    onChange={(e) => setChatSearch(e.target.value)}
                    className="w-full pl-9 pr-4 py-2 bg-surface-container rounded-xl text-xs font-semibold text-on-surface placeholder:text-on-surface-variant/60 focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                  {chatSearch && (
                    <button
                      onClick={() => setChatSearch('')}
                      className="absolute right-2.5 top-2.5 text-on-surface-variant hover:text-on-surface cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[16px]">close</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Conversations & Roster List */}
              <div className="flex-1 overflow-y-auto divide-y divide-outline-variant/10">
                {isLoadingWorkers ? (
                  <div className="py-12 text-center text-xs text-on-surface-variant space-y-2">
                    <span className="material-symbols-outlined animate-spin text-primary text-2xl">sync</span>
                    <p>Loading roster...</p>
                  </div>
                ) : (
                  <>
                    {/* SECTION 1: Peer Employee ↔ Employee Conversations (When 'all' or 'team' is selected) */}
                    {(chatFilter === 'all' || chatFilter === 'team') && (
                      <div>
                        {chatFilter === 'all' && filteredPeerConversations.length > 0 && (
                          <div className="px-3.5 py-1.5 bg-surface-container-low text-[10px] font-black uppercase tracking-wider text-on-surface-variant flex items-center justify-between">
                            <span>Employee ↔ Employee Chats</span>
                            <span className="text-primary font-bold">{filteredPeerConversations.length}</span>
                          </div>
                        )}

                        {filteredPeerConversations.map((convo) => {
                          const isSelected = selectedConvo?.id === convo.id;
                          const unread = convo.unreadCount || 0;

                          return (
                            <button
                              key={convo.id}
                              type="button"
                              onClick={() => handleSelectPeerChat(convo)}
                              className={`w-full p-3.5 flex items-center gap-3 text-left transition-all hover:bg-surface-container-high/50 cursor-pointer ${
                                isSelected ? 'bg-primary/10 border-l-4 border-primary' : ''
                              }`}
                            >
                              {/* Dual Avatar */}
                              <div className="relative flex-shrink-0 flex items-center">
                                <div className="w-8 h-8 rounded-full bg-blue-600 text-white flex items-center justify-center font-black text-xs border-2 border-surface shadow-2xs">
                                  {(convo.workerName || 'W').charAt(0).toUpperCase()}
                                </div>
                                <div className="w-8 h-8 -ml-3 rounded-full bg-emerald-600 text-white flex items-center justify-center font-black text-xs border-2 border-surface shadow-2xs">
                                  {(convo.participant2Name || 'W').charAt(0).toUpperCase()}
                                </div>
                              </div>

                              {/* Content */}
                              <div className="flex-1 min-w-0">
                                <div className="flex justify-between items-center mb-0.5">
                                  <h3 className="font-extrabold text-xs text-on-surface truncate flex items-center gap-1.5">
                                    <span className="truncate">{convo.workerName}</span>
                                    <span className="text-outline text-[10px]">↔</span>
                                    <span className="truncate">{convo.participant2Name}</span>
                                  </h3>
                                  {convo.lastMessageAt && (
                                    <span className="text-[10px] text-on-surface-variant font-medium ml-1 flex-shrink-0">
                                      {formatMessageTime(convo.lastMessageAt)}
                                    </span>
                                  )}
                                </div>

                                <div className="flex justify-between items-center">
                                  <p className="text-[11px] text-on-surface-variant truncate font-medium">
                                    {convo.lastMessage ? (
                                      <span>{convo.lastMessage}</span>
                                    ) : (
                                      <span className="italic text-on-surface-variant/60">No messages yet</span>
                                    )}
                                  </p>

                                  <div className="flex items-center gap-1 shrink-0 ml-1">
                                    <span className="px-1.5 py-0.2 bg-secondary-container text-on-secondary-container text-[9px] font-bold rounded-md">
                                      Team
                                    </span>
                                    {unread > 0 && (
                                      <span className="px-1.5 py-0.2 bg-primary text-on-primary text-[9px] font-black rounded-full">
                                        {unread}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>
                            </button>
                          );
                        })}

                        {chatFilter === 'team' && filteredPeerConversations.length === 0 && (
                          <div className="py-12 text-center text-xs text-on-surface-variant px-4 space-y-2">
                            <span className="material-symbols-outlined text-3xl text-outline">forum</span>
                            <p className="font-bold">No Employee ↔ Employee chats found.</p>
                            <p className="text-[11px] text-on-surface-variant/70">
                              When employees message each other, their conversations appear here for supervisory review.
                            </p>
                          </div>
                        )}
                      </div>
                    )}

                    {/* SECTION 2: Direct Owner ↔ Employee Staff Chats (When 'all' or 'direct' is selected) */}
                    {(chatFilter === 'all' || chatFilter === 'direct') && (
                      <div>
                        {chatFilter === 'all' && (
                          <div className="px-3.5 py-1.5 bg-surface-container-low text-[10px] font-black uppercase tracking-wider text-on-surface-variant flex items-center justify-between">
                            <span>Direct Staff Chats (Owner ↔ Employee)</span>
                            <span className="text-primary font-bold">{filteredWorkers.length}</span>
                          </div>
                        )}

                        {filteredWorkers.length === 0 ? (
                          <div className="py-8 text-center text-xs text-on-surface-variant px-4 space-y-2">
                            <span className="material-symbols-outlined text-3xl text-outline">group_off</span>
                            <p className="font-bold">No employees found.</p>
                          </div>
                        ) : (
                          filteredWorkers.map((worker) => {
                            const isSelected = selectedWorker?.id === worker.id && selectedConvo?.type !== 'worker_worker';
                            const convo = conversations.find(
                              (c) => c.workerId === worker.id && c.type !== 'worker_worker' && !c.participant2Id
                            );
                            const isOnline = onlineUsers.has(worker.id);
                            const unread = convo?.unreadCount || 0;

                            return (
                              <button
                                key={worker.id}
                                type="button"
                                onClick={() => handleSelectWorkerChat(worker)}
                                className={`w-full p-3.5 flex items-center gap-3 text-left transition-all hover:bg-surface-container-high/50 cursor-pointer ${
                                  isSelected ? 'bg-primary/10 border-l-4 border-primary' : ''
                                }`}
                              >
                                {/* Avatar */}
                                <div className="relative flex-shrink-0">
                                  <div className="w-11 h-11 rounded-full bg-primary/15 text-primary flex items-center justify-center font-black text-sm">
                                    {worker.fullName.charAt(0).toUpperCase()}
                                  </div>
                                  {/* Online Dot */}
                                  <span
                                    className={`absolute bottom-0 right-0 w-3 h-3 rounded-full border-2 border-surface ${
                                      isOnline ? 'bg-emerald-500' : 'bg-slate-300'
                                    }`}
                                  />
                                </div>

                                {/* Content */}
                                <div className="flex-1 min-w-0">
                                  <div className="flex justify-between items-center mb-0.5">
                                    <h3 className="font-extrabold text-xs text-on-surface truncate">
                                      {worker.fullName}
                                    </h3>
                                    {convo?.lastMessageAt && (
                                      <span className="text-[10px] text-on-surface-variant font-medium ml-1 flex-shrink-0">
                                        {formatMessageTime(convo.lastMessageAt)}
                                      </span>
                                    )}
                                  </div>

                                  <div className="flex justify-between items-center">
                                    <p className="text-[11px] text-on-surface-variant truncate font-medium">
                                      {convo?.lastMessage ? (
                                        <>
                                          {convo.lastMessageSenderRole === 'admin' && (
                                            <span className="font-bold text-primary">You: </span>
                                          )}
                                          {convo.lastMessage}
                                        </>
                                      ) : (
                                        <span className="italic text-on-surface-variant/60">Tap to start chat</span>
                                      )}
                                    </p>

                                    {/* Unread Pill */}
                                    {unread > 0 && (
                                      <span className="ml-1.5 px-2 py-0.5 bg-primary text-on-primary text-[10px] font-black rounded-full shadow-xs flex-shrink-0">
                                        {unread}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </button>
                            );
                          })
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>

            {/* RIGHT COLUMN: ACTIVE CHAT SCREEN */}
            <div
              className={`flex-1 flex flex-col bg-surface-container-lowest ${
                !selectedConvo ? 'hidden md:flex' : 'flex'
              }`}
            >
              {selectedConvo ? (
                <>
                  {/* Chat Top Header */}
                  <div className="p-3.5 border-b border-outline-variant/20 bg-surface flex items-center justify-between">
                    <div className="flex items-center gap-3 min-w-0">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedWorker(null);
                          setSelectedConvo(null);
                        }}
                        className="md:hidden w-8 h-8 flex items-center justify-center rounded-full hover:bg-surface-container text-on-surface cursor-pointer"
                        aria-label="Back to conversations"
                      >
                        <span className="material-symbols-outlined text-[20px]">arrow_back</span>
                      </button>

                      {/* Header Avatar: Dual for Peer Chat, Single for Direct Staff Chat */}
                      {selectedConvo.type === 'worker_worker' || selectedConvo.participant2Id ? (
                        <div className="flex items-center flex-shrink-0">
                          <div className="w-9 h-9 rounded-full bg-blue-600 text-white flex items-center justify-center font-black text-xs border-2 border-surface shadow-xs">
                            {(selectedConvo.workerName || 'W').charAt(0).toUpperCase()}
                          </div>
                          <div className="w-9 h-9 -ml-3 rounded-full bg-emerald-600 text-white flex items-center justify-center font-black text-xs border-2 border-surface shadow-xs">
                            {(selectedConvo.participant2Name || 'W').charAt(0).toUpperCase()}
                          </div>
                        </div>
                      ) : (
                        <div className="relative flex-shrink-0">
                          <div className="w-10 h-10 rounded-full bg-primary/15 text-primary flex items-center justify-center font-black text-sm">
                            {(selectedWorker?.fullName || selectedConvo.workerName || 'W').charAt(0).toUpperCase()}
                          </div>
                          {selectedWorker && (
                            <span
                              className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full border-2 border-surface ${
                                onlineUsers.has(selectedWorker.id) ? 'bg-emerald-500' : 'bg-slate-300'
                              }`}
                            />
                          )}
                        </div>
                      )}

                      <div className="min-w-0">
                        {selectedConvo.type === 'worker_worker' || selectedConvo.participant2Id ? (
                          <>
                            <h2 className="text-xs md:text-sm font-black text-on-surface flex items-center gap-1.5 truncate">
                              <span className="truncate">{selectedConvo.workerName}</span>
                              <span className="text-outline text-xs">↔</span>
                              <span className="truncate">{selectedConvo.participant2Name}</span>
                            </h2>
                            <p className="text-[10px] text-primary font-bold flex items-center gap-1">
                              <span className="material-symbols-outlined text-[13px]">visibility</span>
                              <span>Employee Team Chat • Owner Supervisory View</span>
                            </p>
                          </>
                        ) : (
                          <>
                            <h2 className="text-xs md:text-sm font-black text-on-surface flex items-center gap-1.5 truncate">
                              <span>{selectedWorker?.fullName || selectedConvo.workerName}</span>
                              {selectedWorker && (
                                <span className="text-[10px] font-bold text-on-surface-variant">
                                  ({selectedWorker.id})
                                </span>
                              )}
                            </h2>
                            <p className="text-[10px] text-on-surface-variant font-medium flex items-center gap-1">
                              {isEmployeeTyping ? (
                                <span className="text-primary font-bold animate-pulse">Typing...</span>
                              ) : selectedWorker && onlineUsers.has(selectedWorker.id) ? (
                                <span className="text-emerald-600 font-bold">🟢 Active now</span>
                              ) : (
                                <span>{selectedWorker?.designation || 'Active Employee'}</span>
                              )}
                            </p>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {/* Realtime Live Connection Indicator */}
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

                      {selectedWorker && (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedWorkerId(selectedWorker.id);
                            setActiveTab('individual');
                          }}
                          className="px-3 py-1.5 bg-surface-container text-primary font-bold text-[11px] rounded-full hover:bg-surface-container-high transition-all flex items-center gap-1 cursor-pointer"
                          title="Send formal notification"
                        >
                          <span className="material-symbols-outlined text-[15px]">campaign</span>
                          <span className="hidden sm:inline">Official Alert</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Messages Scroll Feed */}
                  <div
                    ref={chatScrollRef}
                    className="flex-1 p-4 overflow-y-auto space-y-3 bg-surface-container-low/30"
                  >
                    {isLoadingMessages ? (
                      <div className="h-full flex items-center justify-center text-xs text-on-surface-variant space-y-2">
                        <span className="material-symbols-outlined animate-spin text-primary text-2xl">sync</span>
                      </div>
                    ) : chatMessages.length === 0 ? (
                      <div className="h-full flex flex-col items-center justify-center text-center p-6 space-y-2 text-on-surface-variant">
                        <span className="material-symbols-outlined text-4xl text-outline">mark_chat_read</span>
                        <p className="font-extrabold text-xs text-on-surface">No messages yet</p>
                        <p className="text-[11px] max-w-xs text-on-surface-variant/70">
                          {selectedConvo.type === 'worker_worker' || selectedConvo.participant2Id
                            ? `This is a peer conversation between ${selectedConvo.workerName} and ${selectedConvo.participant2Name}.`
                            : `Send a message to start direct communication with ${selectedWorker?.fullName || selectedConvo.workerName}.`}
                        </p>
                      </div>
                    ) : (
                      chatMessages.map((msg, index) => {
                        const normalized = normalizeChatMessage(msg);
                        if (!normalized || !normalized.content) {
                          return null;
                        }

                        const isOwner = normalized.senderRole === 'admin';
                        const isPeerConvo = selectedConvo.type === 'worker_worker' || Boolean(selectedConvo.participant2Id);
                        const isWorker1 = isPeerConvo && (normalized.senderUserId === selectedConvo.workerId || normalized.senderName === selectedConvo.workerName);

                        const showDateDivider =
                          index === 0 ||
                          formatDateSeparator(normalized.createdAt) !==
                            formatDateSeparator(chatMessages[index - 1]?.createdAt || '');

                        return (
                          <React.Fragment key={normalized.id || normalized.clientMessageId || `msg_${index}`}>
                            {showDateDivider && (
                              <div className="flex justify-center my-3">
                                <span className="text-[10px] font-bold bg-surface-container px-3 py-1 rounded-full text-on-surface-variant shadow-2xs border border-outline-variant/10">
                                  {formatDateSeparator(normalized.createdAt)}
                                </span>
                              </div>
                            )}

                            <div className={`flex ${isOwner ? 'justify-end' : isPeerConvo && !isWorker1 ? 'justify-end' : 'justify-start'}`}>
                              <div
                                className={`max-w-[75%] sm:max-w-[65%] rounded-2xl px-4 py-2.5 shadow-2xs relative text-left ${
                                  isOwner
                                    ? 'bg-primary text-on-primary rounded-br-xs'
                                    : isPeerConvo && !isWorker1
                                    ? 'bg-emerald-50 text-emerald-950 border border-emerald-200/80 rounded-br-xs'
                                    : 'bg-surface text-on-surface border border-outline-variant/20 rounded-bl-xs'
                                }`}
                              >
                                {/* Sender Label in Peer Conversations or Admin Messages */}
                                {isPeerConvo && (
                                  <div className="flex items-center gap-1.5 pb-1 mb-1 border-b border-black/5 text-[10px] font-black">
                                    {isOwner ? (
                                      <span className="text-cyan-200 flex items-center gap-1">
                                        <span className="material-symbols-outlined text-[12px]">shield_person</span>
                                        <span>You (Business Owner)</span>
                                      </span>
                                    ) : (
                                      <span className={isWorker1 ? 'text-blue-700' : 'text-emerald-700'}>
                                        {normalized.senderName || (isWorker1 ? selectedConvo.workerName : selectedConvo.participant2Name)}
                                      </span>
                                    )}
                                  </div>
                                )}

                                <p className="text-xs leading-relaxed whitespace-pre-wrap break-words font-medium">
                                  {normalized.content}
                                </p>

                                <div
                                  className={`flex items-center justify-end gap-1.5 mt-1 text-[9px] font-bold ${
                                    isOwner ? 'text-on-primary/80' : 'text-on-surface-variant/70'
                                  }`}
                                >
                                  <span>{formatMessageTime(normalized.createdAt)}</span>
                                  {isOwner && (
                                    <span>
                                      {normalized.status === 'sending' ? (
                                        <span className="flex items-center gap-1 opacity-80" title="Sending...">
                                          <span className="material-symbols-outlined text-[12px] animate-spin">progress_activity</span>
                                        </span>
                                      ) : normalized.status === 'failed' ? (
                                        <span className="flex items-center gap-1 text-rose-200">
                                          <span className="material-symbols-outlined text-[13px] text-rose-300">error</span>
                                          <span>Failed</span>
                                        </span>
                                      ) : normalized.isRead || normalized.status === 'read' ? (
                                        <span className="material-symbols-outlined text-[14px] text-cyan-300 font-black">
                                          done_all
                                        </span>
                                      ) : (
                                        <span className="material-symbols-outlined text-[14px]">check</span>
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
                    {isEmployeeTyping && (
                      <div className="flex justify-start">
                        <div className="bg-surface border border-outline-variant/20 rounded-2xl rounded-bl-xs px-4 py-2.5 shadow-2xs flex items-center gap-1.5">
                          <span className="text-[11px] font-semibold text-on-surface-variant">
                            {selectedWorker?.fullName || selectedConvo.workerName} is typing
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

                  {/* Chat Input Bar */}
                  <form
                    onSubmit={handleSendChatMessage}
                    className="p-3 bg-surface border-t border-outline-variant/20 flex items-center gap-2 sticky bottom-0 z-10"
                  >
                    <input
                      type="text"
                      placeholder={
                        selectedConvo.type === 'worker_worker' || selectedConvo.participant2Id
                          ? `Post an administrative note to ${selectedConvo.workerName} & ${selectedConvo.participant2Name}...`
                          : `Message ${selectedWorker?.fullName || selectedConvo.workerName}...`
                      }
                      value={chatInput}
                      onChange={handleInputChange}
                      className="flex-1 min-h-[44px] h-11 bg-surface-container border border-outline-variant/20 rounded-2xl px-4 py-2 text-xs md:text-sm font-medium text-on-surface focus:outline-none focus:border-primary focus:bg-surface transition-all"
                    />

                    <button
                      type="submit"
                      disabled={!chatInput.trim()}
                      className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-2xl bg-primary text-on-primary flex items-center justify-center hover:bg-primary/90 active:scale-95 transition-all disabled:opacity-40 disabled:cursor-not-allowed shadow-xs cursor-pointer"
                      title="Send message"
                    >
                      <span className="material-symbols-outlined text-[18px]">send</span>
                    </button>
                  </form>
                </>
              ) : (
                <div className="h-full flex flex-col items-center justify-center text-center p-8 text-on-surface-variant space-y-3">
                  <div className="w-16 h-16 rounded-3xl bg-primary/10 text-primary flex items-center justify-center shadow-inner">
                    <span className="material-symbols-outlined text-3xl">chat_bubble</span>
                  </div>
                  <h3 className="font-extrabold text-sm text-on-surface">Select a Conversation</h3>
                  <p className="text-xs max-w-sm text-on-surface-variant">
                    Pick a team member or employee team conversation from the left panel to review or communicate in real time.
                  </p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ======================================================== */}
        {/* TAB 2: NOTIFY INDIVIDUAL EMPLOYEE (PRESERVED)           */}
        {/* ======================================================== */}
        {activeTab === 'individual' && (
          <div className="bg-surface-container-lowest p-6 rounded-3xl border border-outline-variant/20 space-y-5 shadow-sm">
            <div>
              <h2 className="font-title-lg text-on-surface font-extrabold text-base md:text-lg">
                Send Employee Notification
              </h2>
              <p className="text-xs text-on-surface-variant font-medium mt-0.5">
                Send a direct operational notification to an individual team member.
              </p>
            </div>

            <form onSubmit={handleSendIndividual} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-on-surface-variant mb-1.5">
                  Select Recipient Employee
                </label>
                {isLoadingWorkers ? (
                  <div className="p-3 bg-surface rounded-xl border border-outline-variant/20 text-xs text-on-surface-variant">
                    Loading employee roster...
                  </div>
                ) : workers.length === 0 ? (
                  <div className="p-3 bg-amber-50 text-amber-800 rounded-xl border border-amber-200 text-xs font-semibold">
                    No active employees found in directory.
                  </div>
                ) : (
                  <select
                    value={selectedWorkerId}
                    onChange={(e) => setSelectedWorkerId(e.target.value)}
                    className="w-full bg-surface border border-outline-variant/30 rounded-2xl p-3 text-xs font-bold text-on-surface focus:outline-none focus:border-primary"
                  >
                    {workers.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.fullName} ({w.id}) • {w.mobileNumber}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-on-surface-variant mb-1.5">
                  Notification Title
                </label>
                <input
                  type="text"
                  placeholder="e.g., Shift Time Update, Document Request"
                  value={indTitle}
                  onChange={(e) => setIndTitle(e.target.value)}
                  className="w-full bg-surface border border-outline-variant/30 rounded-2xl p-3 text-xs font-semibold text-on-surface focus:outline-none focus:border-primary"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-on-surface-variant mb-1.5">
                  Message Content
                </label>
                <textarea
                  rows={4}
                  placeholder="Write clear instructions or announcement message..."
                  value={indMessage}
                  onChange={(e) => setIndMessage(e.target.value)}
                  className="w-full bg-surface border border-outline-variant/30 rounded-2xl p-3 text-xs font-medium text-on-surface focus:outline-none focus:border-primary resize-none"
                  required
                />
              </div>

              <div className="pt-2 flex justify-end">
                <button
                  type="submit"
                  disabled={isSendingInd || workers.length === 0}
                  className="px-6 py-3 bg-primary text-on-primary font-bold text-xs rounded-full shadow-md hover:bg-primary/95 active:scale-95 transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <span className="material-symbols-outlined text-[18px]">send</span>
                  <span>{isSendingInd ? 'Sending...' : 'Send Notification'}</span>
                </button>
              </div>
            </form>
          </div>
        )}

        {/* ======================================================== */}
        {/* TAB 3: NOTIFY EVERYONE (BROADCAST PRESERVED)             */}
        {/* ======================================================== */}
        {activeTab === 'broadcast' && (
          <div className="bg-surface-container-lowest p-6 rounded-3xl border border-outline-variant/20 space-y-5 shadow-sm">
            <div className="flex justify-between items-start gap-4">
              <div>
                <h2 className="font-title-lg text-on-surface font-extrabold text-base md:text-lg">
                  Notify Everyone
                </h2>
                <p className="text-xs text-on-surface-variant font-medium mt-0.5">
                  Broadcast an announcement to all active employees in your business.
                </p>
              </div>
              <span className="bg-primary/10 text-primary text-xs font-black px-3 py-1 rounded-full border border-primary/20 flex-shrink-0">
                {workers.length} Active Employees
              </span>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-on-surface-variant mb-1.5">
                  Announcement Title
                </label>
                <input
                  type="text"
                  placeholder="e.g., Office Holiday Notice, Policy Update"
                  value={bcastTitle}
                  onChange={(e) => setBcastTitle(e.target.value)}
                  className="w-full bg-surface border border-outline-variant/30 rounded-2xl p-3 text-xs font-semibold text-on-surface focus:outline-none focus:border-primary"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-on-surface-variant mb-1.5">
                  Announcement Message
                </label>
                <textarea
                  rows={4}
                  placeholder="Type official company announcement message..."
                  value={bcastMessage}
                  onChange={(e) => setBcastMessage(e.target.value)}
                  className="w-full bg-surface border border-outline-variant/30 rounded-2xl p-3 text-xs font-medium text-on-surface focus:outline-none focus:border-primary resize-none"
                />
              </div>

              <div className="pt-2 flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    if (!bcastTitle.trim() || !bcastMessage.trim()) {
                      triggerToast('Please provide both title and message.');
                      return;
                    }
                    setShowConfirmModal(true);
                  }}
                  disabled={isSendingBcast || workers.length === 0}
                  className="px-6 py-3 bg-primary text-on-primary font-bold text-xs rounded-full shadow-md hover:bg-primary/95 active:scale-95 transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <span className="material-symbols-outlined text-[18px]">campaign</span>
                  <span>Notify Everyone</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ======================================================== */}
        {/* TAB 4: NOTIFICATION HISTORY (PRESERVED)                  */}
        {/* ======================================================== */}
        {activeTab === 'history' && (
          <div className="bg-surface-container-lowest p-6 rounded-3xl border border-outline-variant/20 space-y-4 shadow-sm">
            <div className="flex justify-between items-center">
              <div>
                <h2 className="font-title-lg text-on-surface font-extrabold text-base md:text-lg">
                  Notification History
                </h2>
                <p className="text-xs text-on-surface-variant font-medium mt-0.5">
                  Audit log of all sent notifications and delivery statuses.
                </p>
              </div>
              <button
                onClick={loadHistory}
                disabled={isLoadingHistory}
                className="p-2 rounded-full hover:bg-surface-container transition-all cursor-pointer text-primary"
                title="Refresh history"
              >
                <span
                  className={`material-symbols-outlined text-lg ${
                    isLoadingHistory ? 'animate-spin' : ''
                  }`}
                >
                  sync
                </span>
              </button>
            </div>

            <div className="divide-y divide-outline-variant/10">
              {isLoadingHistory ? (
                <div className="py-8 text-center text-xs text-on-surface-variant">
                  <span className="material-symbols-outlined animate-spin text-primary block text-2xl mb-1">
                    sync
                  </span>
                  <span>Loading history...</span>
                </div>
              ) : history.length === 0 ? (
                <div className="py-12 text-center text-xs text-on-surface-variant space-y-2">
                  <span className="material-symbols-outlined text-on-surface-variant/30 text-4xl block">
                    notifications_off
                  </span>
                  <p className="font-semibold">No notification history found.</p>
                  <p className="text-[11px] text-on-surface-variant/70">
                    Sent notifications and broadcast updates will appear here.
                  </p>
                </div>
              ) : (
                history.map((item) => {
                  const isBroadcast = item.recipientType === 'broadcast' || item.userId === 'all';
                  const recipientDisplay =
                    item.recipientName || (isBroadcast ? 'All Employees' : item.userId);
                  const employeeIdDisplay = isBroadcast ? 'All' : item.userId;
                  const statusDisplay = item.isRead || item.readAt ? 'Read' : 'Delivered';

                  return (
                    <div key={item.id} className="py-4 space-y-2 text-left">
                      <div className="flex justify-between items-start gap-2">
                        <div className="space-y-0.5">
                          <h3 className="text-xs font-black text-on-surface">{item.title}</h3>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-on-surface-variant font-medium">
                            <span>
                              Recipient:{' '}
                              <strong className="text-on-surface font-bold">
                                {recipientDisplay}
                              </strong>
                            </span>
                            <span>
                              Employee ID:{' '}
                              <strong className="text-on-surface font-bold">
                                {employeeIdDisplay}
                              </strong>
                            </span>
                          </div>
                        </div>
                        <span
                          className={`text-[10px] font-extrabold px-2.5 py-0.5 rounded-full border whitespace-nowrap ${
                            item.isRead || item.readAt
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : 'bg-blue-50 text-blue-800 border-blue-200'
                          }`}
                        >
                          {statusDisplay}
                        </span>
                      </div>

                      <p className="text-xs text-on-surface-variant font-normal leading-relaxed bg-surface-container-low/50 p-2.5 rounded-xl border border-outline-variant/10">
                        {item.message}
                      </p>

                      <div className="flex justify-between items-center text-[10px] text-on-surface-variant/70 font-semibold pt-0.5">
                        <span>Sent by: {item.createdBy || 'Business Owner'}</span>
                        <span>Sent At: {item.createdAt}</span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
      </main>

      {/* Broadcast Confirmation Dialog */}
      {showConfirmModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <motion.div
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="bg-surface p-6 rounded-3xl border border-outline-variant/30 shadow-2xl max-w-md w-full space-y-4"
          >
            <div className="flex items-center gap-3 text-primary">
              <span className="material-symbols-outlined text-2xl">campaign</span>
              <h3 className="font-title-lg font-bold text-on-surface text-base">
                Confirm Broadcast Notification
              </h3>
            </div>

            <p className="text-xs text-on-surface-variant font-medium leading-relaxed">
              Send this notification to all active employees ({workers.length} workers)?
            </p>

            <div className="bg-surface-container-low p-3 rounded-2xl border border-outline-variant/20 space-y-1 text-left">
              <p className="text-xs font-black text-on-surface">{bcastTitle}</p>
              <p className="text-xs text-on-surface-variant line-clamp-3">{bcastMessage}</p>
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                onClick={() => setShowConfirmModal(false)}
                className="px-5 py-2 border border-outline rounded-full text-xs font-bold text-on-surface hover:bg-surface-container cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmBroadcast}
                className="px-5 py-2 bg-primary text-on-primary rounded-full text-xs font-bold hover:bg-primary/90 cursor-pointer shadow-xs"
              >
                Send
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </motion.div>
  );
}
