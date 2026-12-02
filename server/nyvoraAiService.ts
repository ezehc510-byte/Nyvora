import { GoogleGenAI } from '@google/genai';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

export const NYVORA_AI_MODEL = 'gemini-2.5-flash';

export function getNyvoraDomainResponse(query: string): string {
  const q = query.toLowerCase();

  // 1. Winner Payouts: Money vs Physical Item
  if (q.includes('money') && (q.includes('item') || q.includes('payout') || q.includes('prize') || q.includes('choice') || q.includes('win'))) {
    return 'When you win a prize on NyvoraFD53, Nyvora AI lets you choose between two payout modes:\n1. Money: Instant credit of the cash value directly into your Nyvora NGN wallet, backed by an auditable ledger transaction.\n2. Physical Item: If your prize is a physical item (e.g., car, laptop, land, house, fridge, phone), no money is credited automatically. Instead, Nyvora AI notifies the platform owner to arrange an appointment and fulfillment for your delivery or handover.\n\nStatus updates progress through: "pending confirmation" ➔ "appointment needed" ➔ "scheduled" ➔ "delivered" ➔ "completed".';
  }

  // 2. Physical Item Fulfillment & Appointment
  if (q.includes('item') || q.includes('car') || q.includes('laptop') || q.includes('land') || q.includes('house') || q.includes('phone') || q.includes('fridge') || q.includes('delivery') || q.includes('appointment')) {
    return 'For physical prizes (such as cars, laptops, parcels of land, houses, refrigerators, or smartphones):\n- Upon winning, choose "Item" on your Winners page.\n- Provide your preferred contact details and delivery/collection notes.\n- An appointment request is automatically dispatched to the platform owner.\n- Once the owner schedules your fulfillment, you will receive real-time notifications with appointment details and handover instructions.\n- The item status remains "appointment needed" or "scheduled" until delivery is verified and marked "delivered" or "completed".';
  }

  // 3. Cash Payouts & Wallet Balance
  if (q.includes('wallet') || q.includes('balance') || q.includes('deposit') || q.includes('withdraw') || q.includes('cash payout') || q.includes('afriex')) {
    return 'Nyvora Wallet & Financial Architecture:\n- Balances are stored in Nigerian Naira (NGN) with multi-currency real-time conversion for your local country.\n- Cash prize payouts are credited instantaneously into your settled wallet with immutable ledger records.\n- Real-money external deposits and withdrawals via Afriex/card rails are safely held in pending mode until live banking webhooks and secure server-side payment Cloud Functions are activated.\n- Users can view their full auditable transaction history at any time in the Wallet tab.';
  }

  // 4. Game Cards, Numbers & Rules
  if (q.includes('card') || q.includes('number') || q.includes('rule') || q.includes('size') || q.includes('slot') || q.includes('reserve') || q.includes('mega')) {
    return 'Nyvora Card Rules & Game Architecture:\n- Cards feature flexible ticket pools: 100, 500, 1,000, 10,000, or Mega Jackpot cards up to 600,000 numbers.\n- Unique Number Reservations: You can reserve any available number. Once selected, it is temporarily locked for 5 minutes so no other player can take it while you finalize checkout.\n- Automatic Financials: Every card dynamically computes gross collection, platform commission (e.g. 15%), and the net winner prize pool.\n- Every card has its own dedicated real-time chatroom for players in the current round.';
  }

  // 5. Announcements
  if (q.includes('announcement') || q.includes('notice') || q.includes('update') || q.includes('broadcast')) {
    return 'Nyvora Announcements:\n- The platform owner broadcasts announcements with granular audience targeting (All Players, Verified Players, or Staff Only).\n- Staff-only announcements are strictly encrypted and hidden from player accounts.\n- Unread badges and real-time push events notify you immediately of new platform news and card drops.';
  }

  // 6. Staff Management & Staff Portal
  if (q.includes('staff') || q.includes('worker') || q.includes('role') || q.includes('permission') || q.includes('portal')) {
    return 'Staff & Worker Portal:\n- The platform owner creates staff accounts with role-based permissions (worker, support, moderator, admin).\n- Staff members log in via the Staff Portal with separate credentials and specific permissions (e.g., manage cards, view tickets, manage announcements).\n- Disabled staff accounts lose access instantly across all sessions with strict backend permission enforcement.';
  }

  // 7. Login, Accounts & Multi-Account Switching
  if (q.includes('login') || q.includes('account') || q.includes('switch') || q.includes('profile') || q.includes('password') || q.includes('signup')) {
    return 'Nyvora Accounts & Session Management:\n- Secure authentication supports Email & Password, Google Sign-In, and Phone Verification.\n- Multi-account switching allows you to maintain multiple accounts on the same device and switch between them instantly without re-entering credentials.\n- Player profiles let you manage unique display names, avatar emojis, and localized currency settings.';
  }

  return 'I am Nyvora AI! You can ask me about:\n• Choosing between Money vs Physical Item prize payouts (cars, laptops, land, houses, etc.)\n• Item fulfillment appointments and delivery status\n• Card rules, number reservations (100 to 600,000 slots), and live chatrooms\n• Wallet balances, transaction history, and settlement\n• Account switching, profiles, and staff management.';
}

export async function askNyvoraAiHelpCentre(params: {
  userQuery: string;
  chatHistory?: Array<{ role: 'user' | 'assistant'; content: string }>;
  contextSummary?: string;
}): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY;

  if (apiKey) {
    try {
      const systemInstruction = `You are Nyvora AI, the intelligent, helpful in-app support assistant for NyvoraFD53 (a global card game and real-time prize platform).
You answer user questions about login, wallet deposits & withdrawals, prize wins (money vs physical item payouts), item fulfillment appointments, card rules, announcements, and account switching.
Be friendly, professional, concise, and clear.
Platform context: ${params.contextSummary || 'NyvoraFD53 runs secure game card rounds with instant NGN wallet payouts or physical item fulfillment (cars, phones, laptops, land, houses, etc.).'}`;

      const contents: Array<{ role: string; parts: [{ text: string }] }> = [];
      if (Array.isArray(params.chatHistory)) {
        for (const h of params.chatHistory.slice(-8)) {
          contents.push({
            role: h.role === 'assistant' ? 'model' : 'user',
            parts: [{ text: h.content }],
          });
        }
      }
      contents.push({
        role: 'user',
        parts: [{ text: params.userQuery }],
      });

      const response = await ai.models.generateContent({
        model: NYVORA_AI_MODEL,
        contents,
        config: {
          systemInstruction,
        },
      });
      if (response.text?.trim()) {
        return response.text.trim();
      }
    } catch (err) {
      console.warn('[NyvoraAI HelpCentre Gemini Notice - Using Domain Intelligence Engine]', (err as Error)?.message || err);
    }
  }

  // Resilient, deep domain-knowledge fallback
  return getNyvoraDomainResponse(params.userQuery);
}

export async function generateDailyPostAiContent(params: {
  postType?: string;
  recentWinnerNames?: string[];
  featuredCardTitle?: string;
}): Promise<{ title: string; content: string; postType: string }> {
  const pType = params.postType || 'daily_update';
  const cardTitle = params.featuredCardTitle || 'Lexus RX350 Luxury SUV & Cash Grand Prize Card';
  const apiKey = process.env.GEMINI_API_KEY;

  if (apiKey) {
    try {
      const prompt = `Create a compelling, professional, and exciting daily post for NyvoraFD53 players.
Post type preference: ${pType}
Featured card context: ${cardTitle}
Recent winners: ${JSON.stringify(params.recentWinnerNames || [])}

Return strict JSON with keys: "title", "content", "postType" (one of daily_update, reminder, announcement, featured_card, winner_highlight, promo).`;

      const response = await ai.models.generateContent({
        model: NYVORA_AI_MODEL,
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
        },
      });
      const parsed = JSON.parse(response.text || '{}');
      if (parsed.title && parsed.content) {
        return {
          title: String(parsed.title).trim(),
          content: String(parsed.content).trim(),
          postType: String(parsed.postType || pType).trim(),
        };
      }
    } catch (err) {
      console.warn('[NyvoraAI Daily Post Gemini Notice - Using Domain Post Engine]', (err as Error)?.message || err);
    }
  }

  // Dynamic domain post templates
  const templates: Record<string, { title: string; content: string }> = {
    daily_update: {
      title: `Nyvora Daily: Active Rounds Now Open!`,
      content: `Today's featured rounds are live on NyvoraFD53, including ${cardTitle}. Reserve your lucky numbers early before the round fills up. Winners can choose instant cash credit or physical prize fulfillment!`,
    },
    featured_card: {
      title: `Featured Showcase: ${cardTitle}`,
      content: `Don't miss the high-value round for ${cardTitle}. Slots are filling fast with real-time updates in the card chatroom. Pick your numbers and watch the live countdown!`,
    },
    winner_highlight: {
      title: `Winner Spotlight on NyvoraFD53!`,
      content: `Congratulations to our recent winners! Remember: when you win, you can claim your payout in cash or request delivery/appointment fulfillment for physical items like cars, laptops, and gadgets.`,
    },
    reminder: {
      title: `Friendly Reminder: Lock Your Lucky Slots`,
      content: `Remember that reserving a slot locks your number for 5 minutes. Check your Nyvora Wallet balance to confirm your tickets before time expires!`,
    },
    promo: {
      title: `Nyvora Weekend Prize Extravaganza`,
      content: `Special high-pool cards are active today. Join the community chatroom for each card and connect with fellow players worldwide.`,
    },
  };

  const selected = templates[pType] || templates.daily_update;
  return {
    title: selected.title,
    content: selected.content,
    postType: pType,
  };
}

