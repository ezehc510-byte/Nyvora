import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:url_launcher/url_launcher.dart';
import '../../../core/constants/number_symbols.dart';
import '../../../core/network/ws_client.dart';
import '../../../core/theme/nyvora_theme.dart';
import '../../../core/widgets/state_views.dart';
import '../../../models/card_model.dart';
import '../../../models/chat_message_model.dart';
import '../../../state/app_providers.dart';

class CardChatroomScreen extends ConsumerStatefulWidget {
  const CardChatroomScreen({super.key, required this.cardId});

  final String cardId;

  @override
  ConsumerState<CardChatroomScreen> createState() => _CardChatroomScreenState();
}

class _CardChatroomScreenState extends ConsumerState<CardChatroomScreen>
    with SingleTickerProviderStateMixin {
  final _msgCtrl = TextEditingController();
  final _scrollCtrl = ScrollController();
  final List<ChatMessageModel> _liveMessages = [];
  StreamSubscription<WsEvent>? _wsSub;
  Timer? _wsRefreshDebounce;
  Timer? _stageTicker;
  late final AnimationController _orbCtrl;

  bool _sending = false;
  bool _loadingRoom = true;
  String? _roomError;
  String? _activeDrawId;
  int _activeRoundNumber = 1;
  OpeningStateModel? _openingState;
  List<ChatMessageModel> _roomMessages = [];
  int _shuffleTick = 0;

  void _scheduleDebouncedRefresh({bool includeWinners = false}) {
    _wsRefreshDebounce?.cancel();
    _wsRefreshDebounce = Timer(const Duration(milliseconds: 1200), () {
      if (!mounted) return;
      ref.read(apiClientProvider).clearReadCache();
      ref.invalidate(cardDetailProvider(widget.cardId));
      ref.invalidate(cardsProvider);
      if (includeWinners) {
        ref.invalidate(winnersProvider);
        ref.invalidate(notificationsProvider);
      }
    });
  }

  Future<void> _loadRoom({bool clearLive = false}) async {
    try {
      final room = await ref.read(chatServiceProvider).fetchRoom(widget.cardId);
      if (!mounted) return;
      setState(() {
        _activeDrawId = room.activeDrawId.isNotEmpty ? room.activeDrawId : _activeDrawId;
        _activeRoundNumber = room.activeRoundNumber;
        _openingState = room.openingState ?? _openingState;
        _roomMessages = room.messages;
        if (clearLive) _liveMessages.clear();
        _loadingRoom = false;
        _roomError = null;
      });
      _scrollToBottom();
    } catch (e) {
      if (mounted) {
        setState(() {
          _loadingRoom = false;
          _roomError = e.toString();
        });
      }
    }
  }

  @override
  void initState() {
    super.initState();
    _orbCtrl = AnimationController(
      vsync: this,
      duration: const Duration(seconds: 2),
    )..repeat();

    _stageTicker = Timer.periodic(const Duration(milliseconds: 250), (_) {
      if (!mounted) return;
      final phase = _openingState?.phase ?? 'idle';
      if (phase == 'full_scheduled' || phase == 'ai_opening' || phase == 'revealing') {
        setState(() => _shuffleTick++);
      }
    });

    _loadRoom();

    final ws = ref.read(wsClientProvider);
    ws.connect(roomCardId: widget.cardId);
    _wsSub = ws.events.listen((event) {
      final payloadCardId = event.payload['cardId']?.toString();
      if (event.type == 'chat:message' && payloadCardId == widget.cardId) {
        final msg = ChatMessageModel.fromJson(event.payload);
        // Strict round isolation: ignore messages belonging to another drawId
        if (_activeDrawId != null &&
            msg.drawId != null &&
            msg.drawId!.isNotEmpty &&
            msg.drawId != _activeDrawId) {
          return;
        }
        if (!_liveMessages.any((m) => m.id == msg.id) &&
            !_roomMessages.any((m) => m.id == msg.id)) {
          setState(() => _liveMessages.add(msg));
          _scrollToBottom();
        }
      } else if (event.type == 'config:updated') {
        ref.read(apiClientProvider).clearReadCache();
        ref.invalidate(rawConfigProvider);
        ref.invalidate(cardsProvider);
      } else if ((event.type == 'card:full_scheduled' ||
              event.type == 'draw:opening_started' ||
              event.type == 'draw:winner_step' ||
              event.type == 'draw:revealed') &&
          payloadCardId == widget.cardId) {
        final rawOpening = event.payload['openingState'];
        if (rawOpening is Map) {
          setState(() {
            _openingState = OpeningStateModel.fromJson(
              Map<String, dynamic>.from(rawOpening),
            );
          });
        }
        _scheduleDebouncedRefresh(
          includeWinners: event.type == 'draw:revealed',
        );
      } else if (event.type == 'round:renewed' && payloadCardId == widget.cardId) {
        final nextDrawId = event.payload['newDrawId']?.toString();
        final nextRound = (event.payload['newRoundNumber'] as num?)?.toInt();
        setState(() {
          if (nextDrawId != null && nextDrawId.isNotEmpty) {
            _activeDrawId = nextDrawId;
          }
          if (nextRound != null) _activeRoundNumber = nextRound;
          _liveMessages.clear();
          _roomMessages = [];
          _openingState = null;
        });
        _loadRoom(clearLive: true);
        _scheduleDebouncedRefresh(includeWinners: true);
      } else if ((event.type == 'round:opened' || event.type == 'card:updated') &&
          payloadCardId == widget.cardId) {
        _scheduleDebouncedRefresh(includeWinners: event.type == 'round:opened');
      }
    });
  }

  void _scrollToBottom() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (_scrollCtrl.hasClients) {
        _scrollCtrl.animateTo(
          _scrollCtrl.position.maxScrollExtent,
          duration: const Duration(milliseconds: 220),
          curve: Curves.easeOut,
        );
      }
    });
  }

  @override
  void dispose() {
    _stageTicker?.cancel();
    _orbCtrl.dispose();
    _wsRefreshDebounce?.cancel();
    _wsSub?.cancel();
    _msgCtrl.dispose();
    _scrollCtrl.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    final text = _msgCtrl.text.trim();
    if (text.isEmpty || _sending) return;
    setState(() => _sending = true);
    _msgCtrl.clear();
    try {
      final created = await ref.read(chatServiceProvider).sendMessage(
            cardId: widget.cardId,
            message: text,
          );
      if (!_liveMessages.any((m) => m.id == created.id) &&
          !_roomMessages.any((m) => m.id == created.id)) {
        setState(() => _liveMessages.add(created));
      }
      _scrollToBottom();
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  Widget _buildOpeningStageContainer(NyvoraCardModel? card) {
    final stage = _openingState ?? card?.openingState;
    final phase = stage?.phase ?? 'idle';
    final totalSlots = card?.totalSlots ?? 100;
    final filledSlots = card?.filledSlots ?? 0;
    final roundNumber = stage?.roundNumber ?? card?.roundNumber ?? _activeRoundNumber;

    int countdownSec = 0;
    if (phase == 'full_scheduled' && stage?.openAt != null) {
      final dt = DateTime.tryParse(stage!.openAt!);
      if (dt != null) {
        countdownSec = dt.difference(DateTime.now().toUtc()).inSeconds.clamp(0, 3600);
      }
    }

    final previewNum1 = ((_shuffleTick * 17) % (totalSlots > 0 ? totalSlots : 100)) + 1;
    final previewNum2 = ((_shuffleTick * 43 + 7) % (totalSlots > 0 ? totalSlots : 100)) + 1;

    return Container(
      width: double.infinity,
      margin: const EdgeInsets.fromLTRB(14, 10, 14, 6),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: NyvoraColors.surface,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(
          color: phase == 'idle'
              ? NyvoraColors.border
              : NyvoraColors.accent.withValues(alpha: 0.75),
          width: phase == 'idle' ? 1 : 1.5,
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(
                phase == 'idle'
                    ? Icons.auto_awesome_outlined
                    : phase == 'full_scheduled'
                        ? Icons.notifications_active_outlined
                        : Icons.auto_awesome,
                size: 16,
                color: NyvoraColors.accent,
              ),
              const SizedBox(width: 6),
              Expanded(
                child: Text(
                  'CARD OPENING STAGE · ROUND #$roundNumber',
                  style: const TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.w800,
                    letterSpacing: 0.4,
                    color: NyvoraColors.accent,
                  ),
                ),
              ),
              Text(
                phase == 'idle'
                    ? '$filledSlots/$totalSlots filled'
                    : phase == 'full_scheduled'
                        ? 'Opens in ${countdownSec}s'
                        : phase == 'ai_opening'
                            ? 'AI Opening'
                            : phase == 'revealing'
                                ? 'Revealing'
                                : 'Revealed',
                style: const TextStyle(
                  fontSize: 11,
                  fontWeight: FontWeight.w700,
                  color: NyvoraColors.textSecondary,
                ),
              ),
            ],
          ),
          const SizedBox(height: 8),
          if (phase == 'idle')
            Text(
              card != null && card.isFull
                  ? 'Card full — preparing official Nyvora AI opening...'
                  : 'Waiting for card to fill ($filledSlots/$totalSlots). Winning number stays hidden until AI opening begins.',
              style: const TextStyle(fontSize: 12, color: NyvoraColors.textSecondary),
            )
          else if (phase == 'full_scheduled')
            Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  '🔔 This card is full! We will open it at ${stage?.openAtFormatted ?? 'momentarily'}',
                  style: const TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.w800,
                    color: NyvoraColors.textPrimary,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  'Countdown: ${countdownSec}s — Get ready, players!',
                  style: const TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w600,
                    color: NyvoraColors.accent,
                  ),
                ),
              ],
            )
          else if (phase == 'ai_opening')
            Row(
              children: [
                RotationTransition(
                  turns: _orbCtrl,
                  child: Container(
                    width: 44,
                    height: 44,
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      border: Border.all(color: NyvoraColors.accent, width: 2.5),
                      color: NyvoraColors.accent.withValues(alpha: 0.14),
                    ),
                    alignment: Alignment.center,
                    child: const Text('🤖', style: TextStyle(fontSize: 20)),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text(
                        'Nyvora AI Opener Scanning Tickets...',
                        style: TextStyle(fontSize: 13, fontWeight: FontWeight.w800),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        'Scanning #$previewNum1 ${NyvoraNumberSymbols.symbolFor(previewNum1)} · #$previewNum2 ${NyvoraNumberSymbols.symbolFor(previewNum2)}',
                        style: const TextStyle(
                          fontSize: 12,
                          color: NyvoraColors.accent,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            )
          else if (stage != null) ...[
            if (stage.revealedAwards.isEmpty)
              const Text(
                'Preparing winner podium reveal...',
                style: TextStyle(fontSize: 12, color: NyvoraColors.textSecondary),
              )
            else
              Column(
                children: stage.revealedAwards.map((a) {
                  final medal = a.rank == 1
                      ? '🥇'
                      : a.rank == 2
                          ? '🥈'
                          : a.rank == 3
                              ? '🥉'
                              : '#${a.rank}';
                  return Container(
                    margin: const EdgeInsets.only(top: 6),
                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                    decoration: BoxDecoration(
                      color: a.rank == 1
                          ? NyvoraColors.accent.withValues(alpha: 0.16)
                          : NyvoraColors.surfaceElevated,
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(
                        color: a.rank == 1 ? NyvoraColors.accent : NyvoraColors.border,
                      ),
                    ),
                    child: Row(
                      children: [
                        Text(medal, style: const TextStyle(fontSize: 16)),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Text(
                            '${a.rank}${a.rank == 1 ? 'st' : a.rank == 2 ? 'nd' : a.rank == 3 ? 'rd' : 'th'}: ${a.winnerUsername} (#${a.winningNumber} ${a.winningSymbol})',
                            style: const TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w800,
                            ),
                          ),
                        ),
                        if (a.prizeLabel.isNotEmpty)
                          Text(
                            a.prizeLabel,
                            style: const TextStyle(
                              fontSize: 11,
                              fontWeight: FontWeight.w700,
                              color: NyvoraColors.success,
                            ),
                          ),
                      ],
                    ),
                  );
                }).toList(),
              ),
          ],
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final cardAsync = ref.watch(cardDetailProvider(widget.cardId));
    final adsAsync = ref.watch(activeChatAdsProvider);
    final currentUserId = ref.watch(authStateProvider).user?.id;
    final currentCard = cardAsync.valueOrNull;

    final combined = <ChatMessageModel>[
      ..._roomMessages,
      ..._liveMessages.where(
        (live) => !_roomMessages.any((h) => h.id == live.id),
      ),
    ];

    return Scaffold(
      appBar: AppBar(
        title: cardAsync.when(
          data: (card) => Row(
            children: [
              if (card.primaryImageUrl != null && card.primaryImageUrl!.isNotEmpty)
                ClipRRect(
                  borderRadius: BorderRadius.circular(8),
                  child: Image.network(
                    card.primaryImageUrl!,
                    width: 34,
                    height: 34,
                    fit: BoxFit.cover,
                    errorBuilder: (_, __, ___) => Text(
                      card.prizeType == 'car' ? '🚗' : card.centeredLabel,
                      style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16),
                    ),
                  ),
                )
              else
                Text(
                  card.prizeType == 'car' ? '🚗' : card.centeredLabel,
                  style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16),
                ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      card.title,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(fontSize: 14),
                    ),
                    Text(
                      '${card.filledSlots}/${card.totalSlots} · Round #$_activeRoundNumber${card.prizeType != 'cash' ? ' · ${card.prizeType.toUpperCase()}' : ''}',
                      style: const TextStyle(
                        fontSize: 11,
                        color: NyvoraColors.textSecondary,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
          loading: () => const Text('Card Room'),
          error: (_, __) => const Text('Card Room'),
        ),
        actions: [
          cardAsync.maybeWhen(
            data: (card) => IconButton(
              tooltip: card.isWatching ? 'Watching' : 'Watch Card',
              onPressed: () async {
                await ref.read(gameServiceProvider).watchCard(card.id);
                ref.invalidate(cardDetailProvider(widget.cardId));
              },
              icon: Icon(
                card.isWatching ? Icons.visibility : Icons.visibility_outlined,
                color: card.isWatching ? NyvoraColors.success : null,
              ),
            ),
            orElse: () => const SizedBox.shrink(),
          ),
          TextButton(
            onPressed: () => context.push('/cards/${widget.cardId}/checkout'),
            child: const Text('Buy #'),
          ),
        ],
      ),
      body: Column(
        children: [
          cardAsync.maybeWhen(
            data: (card) => Container(
              width: double.infinity,
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
              decoration: const BoxDecoration(
                color: NyvoraColors.surface,
                border: Border(bottom: BorderSide(color: NyvoraColors.border)),
              ),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Flexible(
                    child: Text(
                      card.prizeSpec != null && card.prizeType != 'cash'
                          ? 'Prize: ${card.prizeSpec!.title.isNotEmpty ? card.prizeSpec!.title : card.title} · Pool ${card.prizePoolDisplay.formatted}'
                          : 'Pool ${card.prizePoolDisplay.formatted} · 🔒 Round #${card.roundNumber} Room',
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontSize: 12,
                        color: NyvoraColors.textSecondary,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ),
                  GestureDetector(
                    onTap: () => context.push('/cards/${widget.cardId}'),
                    child: Text(
                      '1–${card.totalSlots} Grid →',
                      style: const TextStyle(
                        fontSize: 12,
                        color: NyvoraColors.accent,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                ],
              ),
            ),
            orElse: () => const SizedBox.shrink(),
          ),
          _buildOpeningStageContainer(currentCard),
          adsAsync.maybeWhen(
            data: (ads) => ads.isNotEmpty
                ? _ChatAdBanner(ads: ads)
                : const SizedBox.shrink(),
            orElse: () => const SizedBox.shrink(),
          ),
          Expanded(
            child: _loadingRoom
                ? const Center(child: CircularProgressIndicator())
                : _roomError != null
                    ? ErrorStateView(
                        message: _roomError!,
                        onRetry: () => _loadRoom(clearLive: true),
                      )
                    : combined.isEmpty
                        ? const EmptyStateView(
                            icon: Icons.forum_outlined,
                            title: 'Fresh Round Room',
                            subtitle: 'Discuss this round, watch progress, or pick numbers!',
                          )
                        : ListView.builder(
                            controller: _scrollCtrl,
                            padding: const EdgeInsets.all(16),
                            itemCount: combined.length,
                            itemBuilder: (_, idx) {
                              final msg = combined[idx];
                              if (msg.isSystemEvent) {
                                return Container(
                                  margin: const EdgeInsets.symmetric(vertical: 6),
                                  padding: const EdgeInsets.symmetric(
                                      horizontal: 12, vertical: 8),
                                  decoration: BoxDecoration(
                                    color: NyvoraColors.accent.withValues(alpha: 0.1),
                                    borderRadius: BorderRadius.circular(12),
                                    border: Border.all(
                                      color: NyvoraColors.accent.withValues(alpha: 0.3),
                                    ),
                                  ),
                                  child: Text(
                                    msg.message,
                                    textAlign: TextAlign.center,
                                    style: const TextStyle(
                                      fontSize: 12,
                                      color: NyvoraColors.accent,
                                      fontWeight: FontWeight.w700,
                                    ),
                                  ),
                                );
                              }
                              final isMine = msg.userId == currentUserId;
                              return Align(
                                alignment: isMine
                                    ? Alignment.centerRight
                                    : Alignment.centerLeft,
                                child: Container(
                                  margin: const EdgeInsets.only(bottom: 10),
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 14,
                                    vertical: 10,
                                  ),
                                  constraints: const BoxConstraints(maxWidth: 280),
                                  decoration: BoxDecoration(
                                    color: isMine
                                        ? NyvoraColors.accent
                                        : NyvoraColors.surface,
                                    borderRadius: BorderRadius.circular(16),
                                    border: isMine
                                        ? null
                                        : Border.all(color: NyvoraColors.border),
                                  ),
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      if (!isMine)
                                        Padding(
                                          padding: const EdgeInsets.only(bottom: 4),
                                          child: Text(
                                            '${msg.avatarEmoji} ${msg.username}',
                                            style: const TextStyle(
                                              fontSize: 11,
                                              fontWeight: FontWeight.w700,
                                              color: NyvoraColors.textSecondary,
                                            ),
                                          ),
                                        ),
                                      Text(
                                        msg.message,
                                        style: TextStyle(
                                          color: isMine
                                              ? NyvoraColors.background
                                              : NyvoraColors.textPrimary,
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              );
                            },
                          ),
          ),
          Container(
            padding: const EdgeInsets.fromLTRB(12, 10, 12, 12),
            decoration: const BoxDecoration(
              color: NyvoraColors.surface,
              border: Border(top: BorderSide(color: NyvoraColors.border)),
            ),
            child: SafeArea(
              top: false,
              child: Row(
                children: [
                  Expanded(
                    child: TextField(
                      controller: _msgCtrl,
                      textInputAction: TextInputAction.send,
                      onSubmitted: (_) => _send(),
                      decoration: const InputDecoration(
                        hintText: 'Message this card room...',
                        contentPadding:
                            EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  IconButton.filled(
                    onPressed: _sending ? null : _send,
                    style: IconButton.styleFrom(
                      backgroundColor: NyvoraColors.accent,
                      foregroundColor: NyvoraColors.background,
                      minimumSize: const Size(48, 48),
                    ),
                    icon: const Icon(Icons.send_rounded),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _ChatAdBanner extends ConsumerStatefulWidget {
  const _ChatAdBanner({required this.ads});
  final List<Map<String, dynamic>> ads;

  @override
  ConsumerState<_ChatAdBanner> createState() => _ChatAdBannerState();
}

class _ChatAdBannerState extends ConsumerState<_ChatAdBanner> {
  final int _idx = 0;
  bool _impressionSent = false;

  @override
  void initState() {
    super.initState();
    _trackImpression();
  }

  void _trackImpression() {
    if (widget.ads.isNotEmpty && !_impressionSent) {
      _impressionSent = true;
      final adId = widget.ads[_idx]['id']?.toString();
      if (adId != null && adId.isNotEmpty) {
        ref.read(chatServiceProvider).recordAdImpression(adId);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    if (widget.ads.isEmpty) return const SizedBox.shrink();
    final ad = widget.ads[_idx];
    final title = (ad['title'] ?? 'Sponsored').toString();
    final dest = (ad['destinationUrl'] ?? '').toString();
    final network = (ad['networkType'] ?? 'sponsor').toString().toUpperCase();
    final mediaUrl = (ad['mediaUrl'] ?? '').toString();

    return Container(
      margin: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(
        color: NyvoraColors.surfaceElevated,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: NyvoraColors.accent.withValues(alpha: 0.3)),
      ),
      child: Row(
        children: [
          if (mediaUrl.isNotEmpty)
            ClipRRect(
              borderRadius: BorderRadius.circular(8),
              child: Image.network(
                mediaUrl,
                width: 38,
                height: 38,
                fit: BoxFit.cover,
                errorBuilder: (_, __, ___) => Container(
                  width: 38,
                  height: 38,
                  decoration: BoxDecoration(
                    color: NyvoraColors.accent.withValues(alpha: 0.15),
                    borderRadius: BorderRadius.circular(8),
                  ),
                  alignment: Alignment.center,
                  child: const Text(
                    'AD',
                    style: TextStyle(
                      color: NyvoraColors.accent,
                      fontSize: 10,
                      fontWeight: FontWeight.bold,
                    ),
                  ),
                ),
              ),
            )
          else
            Container(
              width: 38,
              height: 38,
              decoration: BoxDecoration(
                color: NyvoraColors.accent.withValues(alpha: 0.15),
                borderRadius: BorderRadius.circular(8),
              ),
              alignment: Alignment.center,
              child: const Text(
                'AD',
                style: TextStyle(
                  color: NyvoraColors.accent,
                  fontSize: 10,
                  fontWeight: FontWeight.bold,
                ),
              ),
            ),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                Row(
                  children: [
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 1.5),
                      decoration: BoxDecoration(
                        color: NyvoraColors.accent.withValues(alpha: 0.15),
                        borderRadius: BorderRadius.circular(4),
                      ),
                      child: Text(
                        network,
                        style: const TextStyle(
                          fontSize: 9,
                          fontWeight: FontWeight.w700,
                          color: NyvoraColors.accent,
                        ),
                      ),
                    ),
                    const SizedBox(width: 6),
                    Expanded(
                      child: Text(
                        title,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w700,
                          color: NyvoraColors.textPrimary,
                        ),
                      ),
                    ),
                  ],
                ),
                if (dest.isNotEmpty)
                  Text(
                    dest,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      fontSize: 10,
                      color: NyvoraColors.textSecondary,
                    ),
                  ),
              ],
            ),
          ),
          const SizedBox(width: 8),
          FilledButton(
            style: FilledButton.styleFrom(
              backgroundColor: NyvoraColors.accent,
              foregroundColor: NyvoraColors.background,
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 0),
              minimumSize: const Size(48, 28),
              textStyle: const TextStyle(fontSize: 11, fontWeight: FontWeight.w700),
            ),
            onPressed: () async {
              final adId = ad['id']?.toString();
              if (adId != null && adId.isNotEmpty) {
                ref.read(chatServiceProvider).recordAdClick(adId);
              }
              if (dest.isNotEmpty) {
                final uri = Uri.tryParse(dest);
                if (uri != null && await canLaunchUrl(uri)) {
                  await launchUrl(uri, mode: LaunchMode.externalApplication);
                }
              }
            },
            child: const Text('Visit'),
          ),
        ],
      ),
    );
  }
}
