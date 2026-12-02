import { fd53InsertRow, fd53ListRows, fd53PatchRow, type Fd53Row } from './fd53Client.ts';
import { convertFromNgn, getFxRates, type FxRateBundle } from './currencyAndFx.ts';
import { getPaymentService } from './payments/paymentService.ts';
import { writeAuditLog } from './reservationService.ts';
import crypto from 'node:crypto';

export async function processReferralCommissionForWinner(params: {
  winnerUserId: string;
  prizeAmountNgn: number;
  cardId: string;
  roundNumber: number;
  bearerToken?: string;
  fx?: FxRateBundle;
}) {
  if (params.prizeAmountNgn <= 0) return;
  const referralsRes = await fd53ListRows('user_referrals', undefined, 2000).catch(() => ({ ok: false, items: [] as Fd53Row[] }));
  if (!referralsRes.ok) return;
  const match = referralsRes.items.find(
    (r) => String(r.inviteeuserid) === params.winnerUserId && !Boolean(r.commissionpaid)
  );
  if (!match || !match.id) return;

  const inviterUserId = String(match.inviteruserid);
  if (inviterUserId === params.winnerUserId) return;

  const commissionNgn = Number((params.prizeAmountNgn * 0.02).toFixed(2));
  if (commissionNgn <= 0) return;

  const idempKey = `ref_comm_${match.id}_${params.roundNumber}`;
  const paymentService = getPaymentService();
  const existingLedger = await paymentService.listLedgerEntries(inviterUserId).catch(() => []);
  const alreadyPaid = existingLedger.some((l) => String(l.idempotencykey) === idempKey);
  if (alreadyPaid) {
    await fd53PatchRow('user_referrals', String(match.id), { commissionpaid: true, commissionamountngn: commissionNgn });
    return;
  }

  const now = new Date().toISOString();
  const walletTx = await paymentService.insertWalletTransaction({
    userid: inviterUserId,
    type: 'referral_bonus',
    amount: commissionNgn,
    status: 'completed',
    createdat: now,
  }).catch(() => null);

  const txId = walletTx?.id || idempKey;

  const fx = params.fx || (await getFxRates());
  const converted = convertFromNgn(commissionNgn, 'NGN', fx);

  await paymentService.insertLedgerEntry({
    txid: txId,
    userid: inviterUserId,
    entrytype: 'referral_commission',
    canonicalcurrency: 'NGN',
    canonicalamount: commissionNgn,
    displaycurrency: converted.displayCurrency,
    displayamount: converted.displayAmount,
    fxrate: converted.fxRate,
    idempotencykey: idempKey,
    metadata: {
      inviteeUserId: params.winnerUserId,
      cardId: params.cardId,
      roundNumber: params.roundNumber,
      prizeAmountNgn: params.prizeAmountNgn,
      commissionPercent: 2,
    },
    createdat: now,
  });

  await fd53PatchRow('user_referrals', String(match.id), {
    commissionpaid: true,
    commissionamountngn: commissionNgn,
    updatedat: now,
  });

  await writeAuditLog({
    eventType: 'admin_action',
    actorUserId: params.winnerUserId,
    cardId: params.cardId,
    roundNumber: params.roundNumber,
    details: {
      action: 'referral_commission_paid',
      inviterUserId,
      inviteeUserId: params.winnerUserId,
      commissionNgn,
      prizeAmountNgn: params.prizeAmountNgn,
    },
  });

  await fd53InsertRow('user_notifications', {
    notificationid: `notif_${crypto.randomUUID()}`,
    userid: inviterUserId,
    title: 'Referral Bonus Earned! 🎁',
    body: `You earned a 2% referral commission of ₦${commissionNgn.toLocaleString()} because your invited friend won a prize!`,
    type: 'referral_bonus',
    isread: false,
    createdat: now,
  }).catch(() => {});
}

export async function parseAndRecordMentions(params: {
  senderUserId: string;
  senderUsername: string;
  cardId: string;
  messageId: string;
  body: string;
  bearerToken?: string;
}) {
  const matches = params.body.match(/@([a-zA-Z0-9_]+)/g);
  if (!matches || matches.length === 0) return;

  const usersRes = await fd53ListRows('users', undefined, 2000).catch(() => ({ ok: false, items: [] as Fd53Row[] }));
  if (!usersRes.ok) return;

  const usernamesMap = new Map<string, string>();
  for (const u of usersRes.items) {
    const uid = String(u.id);
    const uname = String(u.name || u.username || '').trim().toLowerCase();
    if (uname) usernamesMap.set(uname, uid);
  }

  const now = new Date().toISOString();
  const notified = new Set<string>();

  for (const rawTag of matches) {
    const uname = rawTag.slice(1).trim().toLowerCase();
    const recipientUserId = usernamesMap.get(uname);
    if (!recipientUserId || recipientUserId === params.senderUserId || notified.has(recipientUserId)) continue;
    notified.add(recipientUserId);

    await fd53InsertRow('user_mentions', {
      mentionid: `ment_${crypto.randomUUID()}`,
      senderuserid: params.senderUserId,
      senderusername: params.senderUsername,
      recipientuserid: recipientUserId,
      cardid: params.cardId,
      messageid: params.messageId,
      body: params.body,
      isread: false,
      createdat: now,
    }).catch(() => {});

    await fd53InsertRow('user_notifications', {
      notificationid: `notif_${crypto.randomUUID()}`,
      userid: recipientUserId,
      title: `@${params.senderUsername} mentioned you`,
      body: `${params.senderUsername} mentioned you in chat: "${params.body.slice(0, 80)}"`,
      type: 'mention',
      isread: false,
      createdat: now,
    }).catch(() => {});
  }
}
