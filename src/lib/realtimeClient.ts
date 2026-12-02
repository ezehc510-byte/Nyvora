import { collection, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { isFirebaseBackend } from './backendConfig';
import { auth, db, handleFirestoreError, OperationType } from './firebaseClient';

export interface NyvoraRealtimeEvent {
  type: string;
  payload: Record<string, unknown>;
}

export function subscribeNyvoraRealtime(params: {
  roomKey: string;
  selectedCardId: string | null;
  onEvent: (event: NyvoraRealtimeEvent) => void;
}): () => void {
  if (!isFirebaseBackend()) {
    let ws: WebSocket | null = null;
    try {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      ws = new WebSocket(
        `${protocol}//${window.location.host}/ws?cardId=${encodeURIComponent(params.roomKey || 'global')}`
      );
      ws.onmessage = (event) => {
        try {
          const parsed = JSON.parse(event.data) as NyvoraRealtimeEvent;
          params.onEvent(parsed);
        } catch {
          // ignore malformed frames
        }
      };
    } catch {
      // ignore websocket failures
    }
    return () => {
      if (ws && ws.readyState < 2) {
        ws.close();
      }
    };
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
