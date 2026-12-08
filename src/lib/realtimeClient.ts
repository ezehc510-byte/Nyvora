import { collection, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { isFirebaseBackend } from './backendConfig';
import { auth, db, handleFirestoreError, OperationType } from './firebaseClient';

export interface NyvoraRealtimeEvent {
  type: string;
  payload: Record<string, unknown>;
}

/** Keepalive cadence; the server answers `realtime:ping` with `pong`. */
const HEARTBEAT_INTERVAL_MS = 25_000;
/** No frame for this long means the socket is dead even if it never closed. */
const HEARTBEAT_TIMEOUT_MS = 70_000;
const MAX_BACKOFF_MS = 30_000;
const POLL_INTERVAL_MS = 6_000;
/** Consecutive failed handshakes before the polling fallback takes over. */
const FAILURES_BEFORE_POLLING = 3;

export function subscribeNyvoraRealtime(params: {
  roomKey: string;
  selectedCardId: string | null;
  onEvent: (event: NyvoraRealtimeEvent) => void;
}): () => void {
  if (!isFirebaseBackend()) {
    return subscribeServerRealtime(params);
  }

  const unsubscribers: Array<() => void> = [];
  let initializedAnnouncements = false;
  let initializedCards = false;
  let initializedChat = false;

  // 1. Real-time published announcements (Pillar 8 compliant query)
  try {
    const annQ = query(
      collection(db, 'announcements'),
      where('status', '==', 'published'),
      where('audience', 'in', ['all', 'players', 'verified_players'])
    );
    const unsubAnn = onSnapshot(
      annQ,
      (snap) => {
        if (!initializedAnnouncements) {
          initializedAnnouncements = true;
          return;
        }
        for (const change of snap.docChanges()) {
          if (change.type === 'added' || change.type === 'modified') {
            const ann = change.doc.data();
            const isUrgent = ann.priority === 'urgent';
            params.onEvent({
              type: isUrgent ? 'announcement:urgent' : 'announcement:updated',
              payload: { announcement: ann, action: change.type },
            });
          }
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, 'announcements');
      }
    );
    unsubscribers.push(unsubAnn);
  } catch {
    // ignore listener setup error
  }

  // 2. Real-time public cards updates (Pillar 8 compliant query)
  try {
    const cardsQ = query(
      collection(db, 'cards'),
      where('visibility', 'in', ['public', 'compliance_limited'])
    );
    const unsubCards = onSnapshot(
      cardsQ,
      () => {
        if (!initializedCards) {
          initializedCards = true;
          return;
        }
        params.onEvent({
          type: 'card:updated',
          payload: { cardId: params.selectedCardId || '' },
        });
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, 'cards');
      }
    );
    unsubscribers.push(unsubCards);
  } catch {
    // ignore listener setup error
  }

  // 3. Real-time card chatroom listener
  if (params.selectedCardId) {
    const chatPath = `cards/${params.selectedCardId}/chat_messages`;
    try {
      const chatQ = query(collection(db, chatPath), orderBy('createdAt', 'asc'));
      const unsubChat = onSnapshot(
        chatQ,
        (snap) => {
          if (!initializedChat) {
            initializedChat = true;
            return;
          }
          for (const change of snap.docChanges()) {
            if (change.type === 'added') {
              const m = change.doc.data();
              params.onEvent({
                type: 'chat:message',
                payload: {
                  id: String(m.messageId || change.doc.id),
                  cardId: params.selectedCardId,
                  userId: String(m.userId || ''),
                  username: String(m.username || 'Player'),
                  avatarEmoji: String(m.avatarEmoji || '✨'),
                  message: String(m.body || ''),
                  messageType: 'text',
                  createdAt: new Date().toISOString(),
                },
              });
            }
          }
        },
        (error) => {
          handleFirestoreError(error, OperationType.GET, chatPath);
        }
      );
      unsubscribers.push(unsubChat);
    } catch {
      // ignore listener setup error
    }
  }

  return () => {
    for (const unsub of unsubscribers) {
      try {
        unsub();
      } catch {
        // ignore cleanup errors
      }
    }
  };
}

/**
 * Server-backed realtime transport (FD53 deployment).
 *
 * WebSocket is the primary transport: chat, notifications, gift animations,
 * presence and live game updates all arrive as frames on `/ws`. The socket is
 * kept alive with an application heartbeat and reconnects with exponential
 * backoff, so a deploy or worker restart costs a short gap rather than a dead
 * screen. Polling is a fallback only — it starts after repeated failed
 * handshakes and stops as soon as a socket is open again.
 */
function subscribeServerRealtime(params: {
  roomKey: string;
  selectedCardId: string | null;
  onEvent: (event: NyvoraRealtimeEvent) => void;
}): () => void {
  const roomKey = params.roomKey || 'global';
  let closed = false;
  let socket: WebSocket | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  let pollTimer: ReturnType<typeof setInterval> | null = null;
  let attempts = 0;
  let lastFrameAt = 0;
  let polling = false;
  const seenMessageIds = new Set<string>();
  let pollingInitialized = false;

  const emit = (event: NyvoraRealtimeEvent) => {
    if (closed) return;
    try {
      params.onEvent(event);
    } catch {
      // A consumer's handler must never break the transport.
    }
  };

  const setState = (status: 'connecting' | 'connected' | 'reconnecting' | 'polling', detail?: string) => {
    emit({ type: 'realtime:state', payload: { status, transport: polling ? 'polling' : 'websocket', detail: detail || null } });
  };

  const clearReconnect = () => {
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
  };

  const stopHeartbeat = () => {
    if (heartbeatTimer) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
  };

  const startHeartbeat = () => {
    stopHeartbeat();
    lastFrameAt = Date.now();
    heartbeatTimer = setInterval(() => {
      if (closed) return;
      if (!socket || socket.readyState !== WebSocket.OPEN) return;
      if (Date.now() - lastFrameAt > HEARTBEAT_TIMEOUT_MS) {
        // Half-open socket: force the close path so the reconnect runs.
        try {
          socket.close(4000, 'heartbeat_timeout');
        } catch {
          // ignore
        }
        return;
      }
      try {
        socket.send(JSON.stringify({ type: 'realtime:ping', payload: { at: Date.now() } }));
      } catch {
        // The close/error path schedules the reconnect.
      }
    }, HEARTBEAT_INTERVAL_MS);
  };

  const stopPolling = () => {
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
    if (polling) {
      polling = false;
      setState('connected');
    }
  };

  const pollChat = async () => {
    const cardId = params.selectedCardId || roomKey;
    if (!cardId || cardId === 'global') return;
    try {
      const response = await fetch(`/api/v1/cards/${encodeURIComponent(cardId)}/chat`, {
        headers: { 'x-nyvora-screen': 'realtime-poll' },
        credentials: 'include',
      });
      if (!response.ok) return;
      const body = (await response.json()) as {
        messages?: Array<Record<string, unknown>>;
        data?: { messages?: Array<Record<string, unknown>> };
      };
      const messages = body.messages ?? body.data?.messages ?? [];
      if (!pollingInitialized) {
        // First poll is the baseline: do not replay the backlog as new events.
        pollingInitialized = true;
        for (const message of messages) seenMessageIds.add(String(message.id ?? ''));
        return;
      }
      for (const message of messages) {
        const id = String(message.id ?? '');
        if (!id || seenMessageIds.has(id)) continue;
        seenMessageIds.add(id);
        emit({ type: 'chat:message', payload: message });
      }
    } catch {
      // Polling failures are silent: the next tick retries.
    }
  };

  const startPolling = () => {
    if (closed || polling) return;
    if (!params.selectedCardId && (!roomKey || roomKey === 'global')) {
      // Nothing to poll for a global room without a card scope.
      return;
    }
    polling = true;
    setState('polling');
    void pollChat();
    pollTimer = setInterval(() => void pollChat(), POLL_INTERVAL_MS);
  };

  const scheduleReconnect = (reason: string) => {
    if (closed) return;
    attempts += 1;
    if (attempts >= FAILURES_BEFORE_POLLING) startPolling();
    const backoff = Math.min(1000 * 2 ** (attempts - 1), MAX_BACKOFF_MS);
    const jitter = Math.floor(Math.random() * 400);
    setState('reconnecting', reason);
    clearReconnect();
    reconnectTimer = setTimeout(connect, backoff + jitter);
  };

  function connect() {
    if (closed) return;
    clearReconnect();
    stopHeartbeat();
    let next: WebSocket;
    try {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      next = new WebSocket(
        `${protocol}//${window.location.host}/ws?cardId=${encodeURIComponent(roomKey)}`
      );
    } catch (error) {
      scheduleReconnect(error instanceof Error ? error.message : 'websocket_unavailable');
      return;
    }
    socket = next;
    setState(attempts > 0 ? 'reconnecting' : 'connecting');

    next.onopen = () => {
      attempts = 0;
      lastFrameAt = Date.now();
      stopPolling();
      startHeartbeat();
      setState('connected');
    };

    next.onmessage = (event) => {
      lastFrameAt = Date.now();
      try {
        const parsed = JSON.parse(String(event.data)) as NyvoraRealtimeEvent;
        if (!parsed || typeof parsed.type !== 'string') return;
        if (parsed.type === 'pong') return;
        emit(parsed);
      } catch {
        // ignore malformed frames
      }
    };

    next.onerror = () => {
      // `onclose` follows and owns the retry.
    };

    next.onclose = (event) => {
      stopHeartbeat();
      if (socket === next) socket = null;
      if (closed) return;
      scheduleReconnect(`closed_${event.code}`);
    };
  }

  const handleOnline = () => {
    if (closed) return;
    attempts = 0;
    if (!socket || socket.readyState > WebSocket.OPEN) {
      clearReconnect();
      connect();
    }
  };
  window.addEventListener('online', handleOnline);

  connect();

  return () => {
    closed = true;
    clearReconnect();
    stopHeartbeat();
    stopPolling();
    window.removeEventListener('online', handleOnline);
    if (socket && socket.readyState < 2) {
      try {
        socket.close(1000, 'unsubscribed');
      } catch {
        // ignore
      }
    }
    socket = null;
  };
}
