import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../core/constants/number_symbols.dart';
import '../../../core/theme/nyvora_theme.dart';
import '../../../core/widgets/country_currency_sheet.dart';
import '../../../core/widgets/state_views.dart';
import '../../../models/card_model.dart';
import '../../../models/config_model.dart';
import '../../../state/app_providers.dart';

class CheckoutScreen extends ConsumerStatefulWidget {
  const CheckoutScreen({super.key, required this.cardId});

  final String cardId;

  @override
  ConsumerState<CheckoutScreen> createState() => _CheckoutScreenState();
}

class _CheckoutScreenState extends ConsumerState<CheckoutScreen> {
  static const Color _skyColor = Color(0xFF38BDF8);
  static const Color _orangeColor = Color(0xFFFB923C);

  final Set<int> _selectedSlots = {};
  final TextEditingController _searchCtrl = TextEditingController();
  final TextEditingController _jumpCtrl = TextEditingController(text: '1');
  String _selectedProvider = 'wallet';
  CheckoutQuoteModel? _lockedQuote;
  PaymentIntentModel? _pendingIntent;
  String? _idempotencyKey;
  Timer? _countdownTimer;
  int _remainingSeconds = 0;

  MegaNumberPageModel? _megaPageData;
  int _megaPage = 1;
  String _megaSearch = '';
  String _slotFilter = 'all';
  bool _loadingPage = false;
  bool _lockingQuote = false;
  bool _submitting = false;
  bool _confirmingIntent = false;
  String? _error;

  @override
  void dispose() {
    _countdownTimer?.cancel();
    _searchCtrl.dispose();
    _jumpCtrl.dispose();
    super.dispose();
  }

  String _ensureIdempotencyKey() {
    return _idempotencyKey ??=
        'chk_${widget.cardId}_${DateTime.now().microsecondsSinceEpoch}';
  }

  void _resetIdempotencyKey() {
    _idempotencyKey = null;
  }

  void _startQuoteCountdown(String expiresAtIso) {
    _countdownTimer?.cancel();
    final expiresAt = DateTime.tryParse(expiresAtIso);
    if (expiresAt == null) {
      setState(() => _remainingSeconds = 0);
      return;
    }
    void updateRemaining() {
      if (!mounted) return;
      final diff = expiresAt.difference(DateTime.now().toUtc()).inSeconds;
      if (diff <= 0) {
        _countdownTimer?.cancel();
        setState(() {
          _remainingSeconds = 0;
          _lockedQuote = null;
          _pendingIntent = null;
          _error = 'Reservation hold expired and numbers were released.';
        });
        ref.invalidate(cardDetailProvider(widget.cardId));
      } else {
        setState(() => _remainingSeconds = diff);
      }
    }

    updateRemaining();
    _countdownTimer =
        Timer.periodic(const Duration(seconds: 1), (_) => updateRemaining());
  }

  String _formatCountdown(int sec) {
    final m = (sec ~/ 60).toString().padLeft(2, '0');
    final s = (sec % 60).toString().padLeft(2, '0');
    return '$m:$s';
  }

  Future<void> _loadMegaPage({int? page, String? search, String? filter}) async {
    final targetPage = page ?? _megaPage;
    final targetSearch = search ?? _megaSearch;
    final targetFilter = filter ?? _slotFilter;
    setState(() {
      _loadingPage = true;
      _megaPage = targetPage;
      _megaSearch = targetSearch;
      _slotFilter = targetFilter;
    });
    try {
      final res = await ref.read(gameServiceProvider).fetchCardNumbers(
            cardId: widget.cardId,
            page: targetPage,
            pageSize: 100,
            search: targetSearch,
            filter: targetFilter,
          );
      if (mounted) {
        setState(() {
          _megaPageData = res;
          _megaPage = res.page;
          _jumpCtrl.text = '${res.page}';
        });
      }
    } finally {
      if (mounted) setState(() => _loadingPage = false);
    }
  }

  void _jumpToTypedPage(int totalPages) {
    final parsed = int.tryParse(_jumpCtrl.text.trim());
    if (parsed == null) return;
    final clamped = parsed.clamp(1, totalPages);
    _searchCtrl.clear();
    _loadMegaPage(page: clamped, search: '');
  }

  Widget _buildMegaPaginationBar(MegaNumberPageModel pageData) {
    return Container(
      margin: const EdgeInsets.symmetric(vertical: 8),
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
      decoration: BoxDecoration(
        color: NyvoraColors.surface,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: NyvoraColors.border),
      ),
      child: Column(
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              OutlinedButton(
                onPressed: pageData.page > 1 && !_loadingPage
                    ? () => _loadMegaPage(page: pageData.page - 1, search: '')
                    : null,
                child: const Text('Previous Page'),
              ),
              Text(
                'Page ${pageData.page} of ${pageData.totalPages}',
                style: const TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w800,
                  color: NyvoraColors.textPrimary,
                ),
              ),
              OutlinedButton(
                onPressed: pageData.page < pageData.totalPages && !_loadingPage
                    ? () => _loadMegaPage(page: pageData.page + 1, search: '')
                    : null,
                child: const Text('Next Page'),
              ),
            ],
          ),
          const SizedBox(height: 8),
          Row(
            children: [
              const Text(
                'Jump to Page:',
                style: TextStyle(fontSize: 11, color: NyvoraColors.textSecondary),
              ),
              const SizedBox(width: 8),
              SizedBox(
                width: 82,
                child: TextField(
                  controller: _jumpCtrl,
                  keyboardType: TextInputType.number,
                  onSubmitted: (_) => _jumpToTypedPage(pageData.totalPages),
                  decoration: InputDecoration(
                    hintText: '1–${pageData.totalPages}',
                    isDense: true,
                    contentPadding:
                        const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                  ),
                ),
              ),
              const SizedBox(width: 8),
              FilledButton(
                onPressed:
                    _loadingPage ? null : () => _jumpToTypedPage(pageData.totalPages),
                child: const Text('Go'),
              ),
              const Spacer(),
              const Text(
                '100 / page',
                style: TextStyle(fontSize: 11, color: NyvoraColors.textMuted),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Future<CheckoutQuoteModel?> _reserveAndLockQuote({
    String? countryOverride,
    String? currencyOverride,
  }) async {
    if (_selectedSlots.isEmpty) return null;
    setState(() {
      _lockingQuote = true;
      _error = null;
    });
    try {
      final cfg = ref.read(configProvider).valueOrNull;
      final quote = await ref.read(gameServiceProvider).reserveAndLockQuote(
            cardId: widget.cardId,
            slotNumbers: _selectedSlots.toList()..sort(),
            paymentProvider: _selectedProvider,
            countryCode: countryOverride ?? cfg?.activeCountry,
            currencyCode: currencyOverride ?? cfg?.activeCurrency,
          );
      if (mounted) {
        setState(() => _lockedQuote = quote);
        _startQuoteCountdown(quote.expiresAt);
        ref.invalidate(cardDetailProvider(widget.cardId));
      }
      return quote;
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
      return null;
    } finally {
      if (mounted) setState(() => _lockingQuote = false);
    }
  }

  Future<void> _releaseActiveHolds({String reason = 'user_cancelled'}) async {
    final quote = _lockedQuote;
    if (quote == null && _selectedSlots.isEmpty) return;
    try {
      await ref.read(gameServiceProvider).releaseReservations(
            cardId: widget.cardId,
            quoteId: quote?.quoteId,
            slotNumbers: _selectedSlots.toList()..sort(),
            reason: reason,
          );
    } catch (_) {}
    _countdownTimer?.cancel();
    _resetIdempotencyKey();
    if (mounted) {
      setState(() {
        _lockedQuote = null;
        _pendingIntent = null;
        _remainingSeconds = 0;
        _selectedSlots.clear();
      });
      ref.invalidate(cardDetailProvider(widget.cardId));
    }
  }

  Future<void> _confirmPurchase() async {
    if (_selectedSlots.isEmpty) return;
    setState(() {
      _submitting = true;
      _error = null;
    });
    try {
      var quote = _lockedQuote;
      final sortedSlots = _selectedSlots.toList()..sort();
      if (quote == null ||
          quote.paymentProvider != _selectedProvider ||
          quote.slotNumbers.join(',') != sortedSlots.join(',')) {
        quote = await _reserveAndLockQuote();
        if (quote == null) {
          if (mounted) setState(() => _submitting = false);
          return;
        }
      }

      final cfg = ref.read(configProvider).valueOrNull;
      final result = await ref.read(gameServiceProvider).purchaseSlots(
            cardId: widget.cardId,
            slotNumbers: sortedSlots,
            quoteId: quote.quoteId,
            paymentProvider: _selectedProvider,
            countryCode: cfg?.activeCountry,
            currencyCode: cfg?.activeCurrency,
            idempotencyKey: _ensureIdempotencyKey(),
          );
      if (!mounted) return;
      if (result.requiresConfirmation && result.paymentIntent != null) {
        setState(() {
          _pendingIntent = result.paymentIntent;
          _submitting = false;
        });
        return;
      }
      await _finishSuccessfulPurchase(result);
    } catch (e) {
      if (mounted) {
        setState(() {
          _error = e.toString();
          _submitting = false;
        });
      }
    }
  }

  Future<void> _handleIntentAction(String outcome) async {
    final intent = _pendingIntent;
    if (intent == null) return;
    setState(() {
      _confirmingIntent = true;
      _error = null;
    });
    try {
      final result = await ref.read(gameServiceProvider).confirmPaymentIntent(
            intentId: intent.intentId,
            outcome: outcome,
          );
      if (!mounted) return;
      if (outcome != 'confirm') {
        _countdownTimer?.cancel();
        _resetIdempotencyKey();
        setState(() {
          _pendingIntent = null;
          _lockedQuote = null;
          _remainingSeconds = 0;
          _confirmingIntent = false;
          _selectedSlots.clear();
        });
        ref.invalidate(cardDetailProvider(widget.cardId));
        return;
      }
      if (result.status == 'pending') {
        setState(() => _confirmingIntent = false);
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text(
              'Awaiting settlement from live Afriex API. Complete checkout first, then verify status.',
            ),
          ),
        );
        return;
      }
      await _finishSuccessfulPurchase(result);
    } catch (e) {
      if (mounted) {
        setState(() {
          _error = e.toString();
          _confirmingIntent = false;
        });
      }
    }
  }

  Future<void> _finishSuccessfulPurchase(dynamic result) async {
    _countdownTimer?.cancel();
    _resetIdempotencyKey();
    ref.invalidate(cardsProvider);
    ref.invalidate(cardDetailProvider(widget.cardId));
    ref.invalidate(walletProvider);
    ref.invalidate(notificationsProvider);
    ref.invalidate(winnersProvider);
    if (!mounted) return;
    if (result.roundTriggered == true) {
      final winNum = (result.winningSlot as int?) ?? 1;
      final winSym = (result.winningSymbol as String?) ??
          NyvoraNumberSymbols.symbolFor(winNum);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            (result.awards as List).isNotEmpty
                ? 'Mega Jackpot Drawn! 3 winners announced in chatroom.'
                : 'Card full! Winning #$winNum $winSym — Winner: ${result.winnerUsername ?? 'Settled'}',
          ),
        ),
      );
    }
    context.go('/cards/${widget.cardId}/chat');
  }

  void _toggleSlot(int slotNumber, int maxLimit) {
    setState(() {
      _lockedQuote = null;
      _pendingIntent = null;
      _resetIdempotencyKey();
      _error = null;
      if (_selectedSlots.contains(slotNumber)) {
        _selectedSlots.remove(slotNumber);
      } else {
        if (_selectedSlots.length >= maxLimit) {
          _error = 'Maximum $maxLimit reserved numbers per user';
          return;
        }
        _selectedSlots.add(slotNumber);
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    ref.listen<AsyncValue<PlatformConfigModel>>(configProvider, (prev, next) {
      final prevCfg = prev?.valueOrNull;
      final nextCfg = next.valueOrNull;
      if (nextCfg == null) return;
      final localeChanged = prevCfg != null &&
          (prevCfg.activeCountry != nextCfg.activeCountry ||
              prevCfg.activeCurrency != nextCfg.activeCurrency ||
              prevCfg.realMoneyAllowed != nextCfg.realMoneyAllowed);
      if (localeChanged) {
        setState(() {
          _lockedQuote = null;
          _pendingIntent = null;
          _resetIdempotencyKey();
          _error = null;
        });
        ref.invalidate(cardDetailProvider(widget.cardId));
        if (_selectedSlots.isNotEmpty) {
          if (nextCfg.realMoneyAllowed) {
            _reserveAndLockQuote(
              countryOverride: nextCfg.activeCountry,
              currencyOverride: nextCfg.activeCurrency,
            );
          } else {
            _releaseActiveHolds(reason: 'country_compliance_changed');
          }
        }
      }
    });

    final cardAsync = ref.watch(cardDetailProvider(widget.cardId));
    final walletAsync = ref.watch(walletProvider);
    final cfg = ref.watch(configProvider).valueOrNull;
    final realMoneyAllowed = cfg?.realMoneyAllowed ?? true;
    final maxReservations = cfg?.maxReservationsPerUser ?? 20;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Reserve & Checkout'),
        leading: IconButton(
          icon: const Icon(Icons.arrow_back),
          onPressed: () async {
            await _releaseActiveHolds(reason: 'checkout_abandoned');
            if (context.mounted) context.pop();
          },
        ),
        actions: [
          if (cfg != null)
            TextButton.icon(
              onPressed: () => showCountryCurrencyPicker(context, ref),
              icon: Text(cfg.activeCountryOption.flag),
              label: Text(cfg.activeCurrency),
            ),
        ],
      ),
      body: cardAsync.when(
        data: (card) {
          if (card.usesPaginatedPicker && _megaPageData == null && !_loadingPage) {
            WidgetsBinding.instance.addPostFrameCallback((_) {
              if (mounted && _megaPageData == null && !_loadingPage) {
                _loadMegaPage(page: 1, search: '', filter: _slotFilter);
              }
            });
          }

          final providers = cfg?.paymentProviders
                  .where((p) => p.supportsDirectCheckout)
                  .toList() ??
              const <PaymentProviderModel>[];
          final items = card.usesPaginatedPicker
              ? (_megaPageData?.items ?? const <CardSlotModel>[])
              : card.slots.where((slot) {
                  if (_slotFilter == 'available') return slot.isAvailable;
                  if (_slotFilter == 'mine') return slot.isMine || slot.isReservedByMe;
                  return true;
                }).toList();
          final coverUrl = card.primaryImageUrl;
          final cardLocked = card.isFull || card.isOpening;

          return Column(
            children: [
              Expanded(
                child: ListView(
                  padding: const EdgeInsets.all(16),
                  children: [
                    if (!realMoneyAllowed) ...[
                      Container(
                        padding: const EdgeInsets.all(12),
                        margin: const EdgeInsets.only(bottom: 12),
                        decoration: BoxDecoration(
                          color: NyvoraColors.danger.withValues(alpha: 0.14),
                          borderRadius: BorderRadius.circular(14),
                          border: Border.all(
                              color:
                                  NyvoraColors.danger.withValues(alpha: 0.5)),
                        ),
                        child: Text(
                          cfg?.countryRule?.complianceNote.isNotEmpty == true
                              ? cfg!.countryRule!.complianceNote
                              : (cfg?.countryRule?.normalizedComplianceStatus ==
                                      'unsupported'
                                  ? 'Unsupported country (${cfg?.activeCountryOption.countryName ?? cfg?.activeCountry}): real-money checkout is unavailable. Change country in header or browse in watch-only mode.'
                                  : 'Real-money checkout is disabled for ${cfg?.activeCountryOption.countryName ?? cfg?.activeCountry}. Switch your country in header to transact.'),
                          style: const TextStyle(
                              color: NyvoraColors.danger, fontSize: 12),
                        ),
                      ),
                    ],
                    if (cardLocked)
                      Container(
                        padding: const EdgeInsets.all(12),
                        margin: const EdgeInsets.only(bottom: 12),
                        decoration: BoxDecoration(
                          color: NyvoraColors.accent.withValues(alpha: 0.14),
                          borderRadius: BorderRadius.circular(14),
                          border: Border.all(
                              color: NyvoraColors.accent.withValues(alpha: 0.5)),
                        ),
                        child: const Text(
                          'This card is full and opening in the Card Chatroom!',
                          style: TextStyle(
                              color: NyvoraColors.accent,
                              fontSize: 12,
                              fontWeight: FontWeight.w700),
                        ),
                      ),
                    Container(
                      padding: const EdgeInsets.all(16),
                      decoration: BoxDecoration(
                        color: NyvoraColors.surface,
                        borderRadius: BorderRadius.circular(18),
                        border: Border.all(color: NyvoraColors.border),
                      ),
                      child: Row(
                        children: [
                          if (coverUrl != null && coverUrl.isNotEmpty)
                            ClipRRect(
                              borderRadius: BorderRadius.circular(12),
                              child: Image.network(
                                coverUrl,
                                width: 64,
                                height: 54,
                                fit: BoxFit.cover,
                                errorBuilder: (_, __, ___) => Text(
                                  card.centeredLabel,
                                  style: const TextStyle(
                                    fontSize: 22,
                                    fontWeight: FontWeight.w800,
                                  ),
                                ),
                              ),
                            )
                          else
                            Text(
                              card.prizeType == 'car' ? '🚗' : card.centeredLabel,
                              style: TextStyle(
                                fontSize: card.isMegaJackpot ? 22 : 30,
                                fontWeight: FontWeight.w800,
                              ),
                            ),
                          const SizedBox(width: 14),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Row(
                                  children: [
                                    if (card.prizeType != 'cash')
                                      Container(
                                        margin: const EdgeInsets.only(right: 6),
                                        padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                                        decoration: BoxDecoration(
                                          color: NyvoraColors.accent.withValues(alpha: 0.2),
                                          borderRadius: BorderRadius.circular(5),
                                        ),
                                        child: Text(
                                          card.prizeType.toUpperCase(),
                                          style: const TextStyle(
                                            color: NyvoraColors.accent,
                                            fontSize: 9,
                                            fontWeight: FontWeight.w800,
                                          ),
                                        ),
                                      ),
                                    Expanded(
                                      child: Text(
                                        card.title,
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                        style: Theme.of(context).textTheme.titleMedium,
                                      ),
                                    ),
                                  ],
                                ),
                                Text(
                                  '${card.entryPriceDisplay.formatted} each · Round #${card.roundNumber} · 1–${card.totalSlots}',
                                  style: const TextStyle(
                                    color: NyvoraColors.textSecondary,
                                    fontSize: 12,
                                  ),
                                ),
                                if (card.prizeSpec != null && card.prizeType != 'cash')
                                  Text(
                                    [
                                      card.prizeSpec!.title,
                                      if ((card.prizeSpec!.color ?? '').isNotEmpty) card.prizeSpec!.color,
                                      if ((card.prizeSpec!.condition ?? '').isNotEmpty) card.prizeSpec!.condition,
                                    ].where((s) => s != null && s.isNotEmpty).join(' · '),
                                    maxLines: 2,
                                    overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(
                                      color: NyvoraColors.accent,
                                      fontSize: 11,
                                      fontWeight: FontWeight.w600,
                                    ),
                                  ),
                              ],
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 10),
                    const Wrap(
                      spacing: 12,
                      runSpacing: 6,
                      children: [
                        _DotLabel(color: NyvoraColors.success, text: 'Available'),
                        _DotLabel(color: _skyColor, text: 'Reserved by you'),
                        _DotLabel(color: _orangeColor, text: 'Reserved'),
                        _DotLabel(
                            color: NyvoraColors.textMuted, text: 'Purchased'),
                      ],
                    ),
                    const SizedBox(height: 10),
                    Wrap(
                      spacing: 8,
                      children: [
                        ChoiceChip(
                          label: Text('All 1–${card.totalSlots}'),
                          selected: _slotFilter == 'all',
                          onSelected: (_) => card.usesPaginatedPicker
                              ? _loadMegaPage(page: 1, search: '', filter: 'all')
                              : setState(() => _slotFilter = 'all'),
                        ),
                        ChoiceChip(
                          label: const Text('Available'),
                          selected: _slotFilter == 'available',
                          onSelected: (_) => card.usesPaginatedPicker
                              ? _loadMegaPage(page: 1, search: '', filter: 'available')
                              : setState(() => _slotFilter = 'available'),
                        ),
                        ChoiceChip(
                          label: const Text('My Picks'),
                          selected: _slotFilter == 'mine',
                          onSelected: (_) => card.usesPaginatedPicker
                              ? _loadMegaPage(page: 1, search: '', filter: 'mine')
                              : setState(() => _slotFilter = 'mine'),
                        ),
                      ],
                    ),
                    if (card.usesPaginatedPicker) ...[
                      const SizedBox(height: 12),
                      Row(
                        children: [
                          Expanded(
                            child: TextField(
                              controller: _searchCtrl,
                              keyboardType: TextInputType.text,
                              onSubmitted: (_) => _loadMegaPage(
                                  page: 1, search: _searchCtrl.text),
                              decoration: InputDecoration(
                                hintText: 'Search # or range (e.g. 500 or 100-199)',
                                isDense: true,
                                suffixIcon: _megaSearch.isNotEmpty
                                    ? IconButton(
                                        icon: const Icon(Icons.clear, size: 18),
                                        onPressed: () {
                                          _searchCtrl.clear();
                                          _loadMegaPage(
                                              page: _megaPage, search: '');
                                        },
                                      )
                                    : null,
                              ),
                            ),
                          ),
                          const SizedBox(width: 8),
                          FilledButton(
                            onPressed: _loadingPage
                                ? null
                                : () => _loadMegaPage(
                                    page: 1, search: _searchCtrl.text),
                            child: const Text('Find'),
                          ),
                        ],
                      ),
                      if (_megaPageData != null)
                        _buildMegaPaginationBar(_megaPageData!),
                    ],
                    if (providers.isNotEmpty) ...[
                      const SizedBox(height: 12),
                      DropdownButtonFormField<String>(
                        value: providers.any((p) => p.id == _selectedProvider)
                            ? _selectedProvider
                            : providers.first.id,
                        decoration:
                            const InputDecoration(labelText: 'Payment Provider'),
                        items: providers
                            .map(
                              (p) => DropdownMenuItem(
                                value: p.id,
                                child: Text('${p.name} (${p.subtitle})'),
                              ),
                            )
                            .toList(),
                        onChanged: (v) {
                          setState(() {
                            _selectedProvider = v ?? 'wallet';
                            _lockedQuote = null;
                            _pendingIntent = null;
                            _resetIdempotencyKey();
                          });
                        },
                      ),
                    ],
                    if (_lockedQuote != null) ...[
                      const SizedBox(height: 12),
                      Container(
                        padding: const EdgeInsets.all(14),
                        decoration: BoxDecoration(
                          color: NyvoraColors.success.withValues(alpha: 0.12),
                          borderRadius: BorderRadius.circular(14),
                          border: Border.all(
                              color:
                                  NyvoraColors.success.withValues(alpha: 0.45)),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                              children: [
                                Text(
                                  'Hold & FX Locked: ${_lockedQuote!.formattedLockedTotal}',
                                  style: const TextStyle(
                                    fontWeight: FontWeight.w800,
                                    color: NyvoraColors.success,
                                  ),
                                ),
                                Text(
                                  'TTL ${_formatCountdown(_remainingSeconds)}',
                                  style: const TextStyle(
                                    fontWeight: FontWeight.w800,
                                    fontSize: 12,
                                    color: _skyColor,
                                  ),
                                ),
                              ],
                            ),
                            const SizedBox(height: 4),
                            Text(
                              'Canonical: ₦${_lockedQuote!.canonicalGrossNgn.toStringAsFixed(0)} · Fee: ${_lockedQuote!.commissionPercent.toStringAsFixed(1)}% · ${_lockedQuote!.fxProvider}',
                              style: const TextStyle(
                                  fontSize: 11,
                                  color: NyvoraColors.textSecondary),
                            ),
                            const SizedBox(height: 8),
                            Align(
                              alignment: Alignment.centerRight,
                              child: TextButton.icon(
                                onPressed: () =>
                                    _releaseActiveHolds(reason: 'user_cancelled'),
                                icon: const Icon(Icons.close, size: 16),
                                label: const Text('Cancel & Release Hold'),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                    if (_pendingIntent != null) ...[
                      const SizedBox(height: 12),
                      Container(
                        padding: const EdgeInsets.all(14),
                        decoration: BoxDecoration(
                          color: _skyColor.withValues(alpha: 0.12),
                          borderRadius: BorderRadius.circular(16),
                          border: Border.all(color: _skyColor),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              'Pending ${_pendingIntent!.providerName ?? _pendingIntent!.provider.toUpperCase()} Authorization',
                              style: const TextStyle(
                                fontWeight: FontWeight.w800,
                                color: _skyColor,
                              ),
                            ),
                            const SizedBox(height: 4),
                            Text(
                              'Ref: ${_pendingIntent!.reference} · ${_pendingIntent!.displayCurrency} ${_pendingIntent!.displayAmount.toStringAsFixed(2)}',
                              style: const TextStyle(
                                  fontSize: 12,
                                  color: NyvoraColors.textSecondary),
                            ),
                            if ((_pendingIntent!.instructions ?? '').isNotEmpty)
                              Padding(
                                padding: const EdgeInsets.only(top: 6),
                                child: Text(
                                  _pendingIntent!.instructions!,
                                  style: const TextStyle(fontSize: 11),
                                ),
                              ),
                            if ((_pendingIntent!.checkoutUrl ?? '').isNotEmpty)
                              Padding(
                                padding: const EdgeInsets.only(top: 6),
                                child: SelectableText(
                                  'Checkout URL: ${_pendingIntent!.checkoutUrl}',
                                  style: const TextStyle(
                                    fontSize: 11,
                                    color: _skyColor,
                                    decoration: TextDecoration.underline,
                                  ),
                                ),
                              ),
                            const SizedBox(height: 10),
                            Row(
                              children: [
                                Expanded(
                                  child: OutlinedButton(
                                    onPressed: _confirmingIntent
                                        ? null
                                        : () => _handleIntentAction('cancel'),
                                    child: const Text('Cancel & Release'),
                                  ),
                                ),
                                const SizedBox(width: 10),
                                Expanded(
                                  child: ElevatedButton(
                                    onPressed: _confirmingIntent
                                        ? null
                                        : () => _handleIntentAction('confirm'),
                                    child: _confirmingIntent
                                        ? const SizedBox(
                                            width: 18,
                                            height: 18,
                                            child: CircularProgressIndicator(
                                                strokeWidth: 2),
                                          )
                                        : Text(
                                            _pendingIntent!.provider == 'afriex'
                                                ? 'Verify Status'
                                                : 'Confirm Payment',
                                          ),
                                  ),
                                ),
                              ],
                            ),
                          ],
                        ),
                      ),
                    ],
                    if (_error != null) ...[
                      const SizedBox(height: 12),
                      Container(
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: NyvoraColors.danger.withValues(alpha: 0.14),
                          borderRadius: BorderRadius.circular(12),
                        ),
                        child: Text(_error!,
                            style: const TextStyle(color: NyvoraColors.danger)),
                      ),
                    ],
                    const SizedBox(height: 16),
                    if (_loadingPage)
                      const Padding(
                        padding: EdgeInsets.all(24),
                        child: Center(child: CircularProgressIndicator()),
                      )
                    else ...[
                      GridView.builder(
                        shrinkWrap: true,
                        physics: const NeverScrollableScrollPhysics(),
                        gridDelegate:
                            const SliverGridDelegateWithFixedCrossAxisCount(
                          crossAxisCount: 4,
                          mainAxisSpacing: 8,
                          crossAxisSpacing: 8,
                          childAspectRatio: 0.92,
                        ),
                        itemCount: items.length,
                        itemBuilder: (_, idx) {
                          final slot = items[idx];
                          final selected =
                              _selectedSlots.contains(slot.slotNumber);
                          final reservedByMe = slot.isReservedByMe ||
                              slot.status == 'reserved_by_you';
                          final reservedByOther =
                              slot.isReserved || slot.status == 'reserved';
                          final purchased =
                              slot.isTaken || slot.status == 'purchased';
                          final blocked =
                              cardLocked || !realMoneyAllowed || reservedByOther || purchased;
                          final isHighlighted = card.usesPaginatedPicker &&
                              _megaPageData?.highlightedNumber == slot.slotNumber;

                          final bg = selected
                              ? NyvoraColors.accent
                              : isHighlighted
                                  ? NyvoraColors.accent.withValues(alpha: 0.22)
                                  : reservedByMe
                                      ? _skyColor.withValues(alpha: 0.18)
                                      : reservedByOther
                                          ? _orangeColor.withValues(alpha: 0.15)
                                          : slot.isMine
                                              ? NyvoraColors.accent
                                                  .withValues(alpha: 0.14)
                                              : purchased
                                                  ? NyvoraColors.surfaceElevated
                                                  : NyvoraColors.surface;

                          final border = selected || slot.isMine || isHighlighted
                              ? NyvoraColors.accent
                              : reservedByMe
                                  ? _skyColor
                                  : reservedByOther
                                      ? _orangeColor
                                      : NyvoraColors.border;

                          final label = selected
                              ? 'Picked'
                              : reservedByMe
                                  ? 'Your Hold'
                                  : reservedByOther
                                      ? 'Reserved'
                                      : slot.isMine
                                          ? 'Yours'
                                          : purchased
                                              ? 'Purchased'
                                              : 'Open';

                          return InkWell(
                            onTap: blocked
                                ? null
                                : () =>
                                    _toggleSlot(slot.slotNumber, maxReservations),
                            borderRadius: BorderRadius.circular(14),
                            child: Container(
                              padding: const EdgeInsets.all(6),
                              decoration: BoxDecoration(
                                color: bg,
                                borderRadius: BorderRadius.circular(14),
                                border: Border.all(
                                  color: border,
                                  width: isHighlighted ? 2 : 1,
                                ),
                              ),
                              child: Column(
                                mainAxisAlignment:
                                    MainAxisAlignment.spaceBetween,
                                children: [
                                  Align(
                                    alignment: Alignment.topLeft,
                                    child: Text(
                                      '${slot.slotNumber}',
                                      style: TextStyle(
                                        fontSize: 10,
                                        fontWeight: FontWeight.w800,
                                        color: selected
                                            ? NyvoraColors.background
                                            : isHighlighted
                                                ? NyvoraColors.accent
                                                : reservedByMe
                                                    ? _skyColor
                                                    : reservedByOther
                                                        ? _orangeColor
                                                        : purchased
                                                            ? NyvoraColors.textMuted
                                                            : NyvoraColors
                                                                .textSecondary,
                                      ),
                                    ),
                                  ),
                                  Text(
                                    slot.symbol,
                                    style: const TextStyle(
                                        fontSize: 22, height: 1.0),
                                  ),
                                  Text(
                                    label,
                                    style: TextStyle(
                                      fontSize: 9,
                                      fontWeight: FontWeight.w700,
                                      color: selected
                                          ? NyvoraColors.background
                                          : reservedByMe
                                              ? _skyColor
                                              : reservedByOther
                                                  ? _orangeColor
                                                  : purchased
                                                      ? NyvoraColors.textMuted
                                                      : NyvoraColors.success,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          );
                        },
                      ),
                      if (card.usesPaginatedPicker && _megaPageData != null)
                        _buildMegaPaginationBar(_megaPageData!),
                    ],
                  ],
                ),
              ),
              Container(
                padding: const EdgeInsets.all(16),
                decoration: const BoxDecoration(
                  color: NyvoraColors.surface,
                  border: Border(top: BorderSide(color: NyvoraColors.border)),
                ),
                child: SafeArea(
                  top: false,
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Text(
                            'Wallet: ${walletAsync.valueOrNull?.formattedBalance ?? '—'}',
                            style: const TextStyle(
                                color: NyvoraColors.textSecondary,
                                fontSize: 12),
                          ),
                          Text(
                            _lockedQuote != null
                                ? 'Locked: ${_lockedQuote!.formattedLockedTotal}'
                                : '${_selectedSlots.length}/$maxReservations selected',
                            style: const TextStyle(
                              fontWeight: FontWeight.w800,
                              fontSize: 15,
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 10),
                      Row(
                        children: [
                          Expanded(
                            child: OutlinedButton(
                              onPressed: (_selectedSlots.isEmpty ||
                                      _lockingQuote ||
                                      _submitting ||
                                      cardLocked ||
                                      !realMoneyAllowed)
                                  ? null
                                  : () => _reserveAndLockQuote(),
                              style: OutlinedButton.styleFrom(
                                minimumSize: const Size(double.infinity, 48),
                                side:
                                    const BorderSide(color: NyvoraColors.border),
                              ),
                              child: _lockingQuote
                                  ? const SizedBox(
                                      width: 16,
                                      height: 16,
                                      child: CircularProgressIndicator(
                                          strokeWidth: 2),
                                    )
                                  : const Text('Reserve & Lock'),
                            ),
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            flex: 2,
                            child: ElevatedButton(
                              onPressed: (_selectedSlots.isEmpty ||
                                      _submitting ||
                                      cardLocked ||
                                      !realMoneyAllowed ||
                                      _pendingIntent != null)
                                  ? null
                                  : _confirmPurchase,
                              child: _submitting
                                  ? const SizedBox(
                                      width: 20,
                                      height: 20,
                                      child: CircularProgressIndicator(
                                          strokeWidth: 2),
                                    )
                                  : Text('Buy ${_selectedSlots.length} Number(s)'),
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
              ),
            ],
          );
        },
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (err, _) => ErrorStateView(
          message: err.toString(),
          onRetry: () => ref.invalidate(cardDetailProvider(widget.cardId)),
        ),
      ),
    );
  }
}

class _DotLabel extends StatelessWidget {
  const _DotLabel({required this.color, required this.text});
  final Color color;
  final String text;

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Container(
          width: 8,
          height: 8,
          decoration: BoxDecoration(color: color, shape: BoxShape.circle),
        ),
        const SizedBox(width: 4),
        Text(
          text,
          style: const TextStyle(
            fontSize: 11,
            color: NyvoraColors.textSecondary,
          ),
        ),
      ],
    );
  }
}
