import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../core/theme/nyvora_theme.dart';
import '../../../core/widgets/country_currency_sheet.dart';
import '../../../core/widgets/state_views.dart';
import '../../../models/card_model.dart';
import '../../../models/config_model.dart';
import '../../../state/app_providers.dart';

class GameDetailScreen extends ConsumerStatefulWidget {
  const GameDetailScreen({super.key, required this.cardId});

  final String cardId;

  @override
  ConsumerState<GameDetailScreen> createState() => _GameDetailScreenState();
}

class _GameDetailScreenState extends ConsumerState<GameDetailScreen> {
  static const Color _skyColor = Color(0xFF38BDF8);
  static const Color _orangeColor = Color(0xFFFB923C);

  bool _showInterior = false;
  int _photoIndex = 0;
  int _megaPage = 1;
  String _megaSearch = '';
  String _slotFilter = 'all';
  final _searchCtrl = TextEditingController();
  final _jumpCtrl = TextEditingController(text: '1');
  MegaNumberPageModel? _megaNumberPage;
  bool _loadingPage = false;

  @override
  void dispose() {
    _searchCtrl.dispose();
    _jumpCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadMegaNumbers({int? page, String? search, String? filter}) async {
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
          _megaNumberPage = res;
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
    _loadMegaNumbers(page: clamped, search: '');
  }

  Widget _buildPaginationBar(MegaNumberPageModel pageData) {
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
                    ? () => _loadMegaNumbers(page: pageData.page - 1, search: '')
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
                    ? () => _loadMegaNumbers(page: pageData.page + 1, search: '')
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

  Widget _buildPhotoCarousel(NyvoraCardModel card) {
    final images = card.galleryImages;
    if (images.isEmpty) return const SizedBox.shrink();
    final safeIdx = _photoIndex.clamp(0, images.length - 1);
    final activeImg = images[safeIdx];

    return Container(
      margin: const EdgeInsets.only(bottom: 14),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: NyvoraColors.surface,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: NyvoraColors.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Stack(
            children: [
              ClipRRect(
                borderRadius: BorderRadius.circular(14),
                child: SizedBox(
                  height: 200,
                  width: double.infinity,
                  child: Image.network(
                    activeImg.imageUrl,
                    fit: BoxFit.cover,
                    errorBuilder: (_, __, ___) => Container(
                      color: NyvoraColors.surfaceElevated,
                      alignment: Alignment.center,
                      child: const Icon(Icons.broken_image_outlined, size: 36),
                    ),
                  ),
                ),
              ),
              Positioned(
                right: 8,
                top: 8,
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                  decoration: BoxDecoration(
                    color: Colors.black.withValues(alpha: 0.7),
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: Text(
                    '${safeIdx + 1} / ${images.length}',
                    style: const TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.w700,
                      color: Colors.white,
                    ),
                  ),
                ),
              ),
              if (images.length > 1) ...[
                Positioned(
                  left: 8,
                  top: 78,
                  child: IconButton.filled(
                    style: IconButton.styleFrom(
                      backgroundColor: Colors.black.withValues(alpha: 0.65),
                      foregroundColor: Colors.white,
                    ),
                    onPressed: () => setState(() {
                      _photoIndex = (safeIdx - 1 + images.length) % images.length;
                    }),
                    icon: const Icon(Icons.chevron_left),
                  ),
                ),
                Positioned(
                  right: 8,
                  top: 78,
                  child: IconButton.filled(
                    style: IconButton.styleFrom(
                      backgroundColor: Colors.black.withValues(alpha: 0.65),
                      foregroundColor: Colors.white,
                    ),
                    onPressed: () => setState(() {
                      _photoIndex = (safeIdx + 1) % images.length;
                    }),
                    icon: const Icon(Icons.chevron_right),
                  ),
                ),
              ],
            ],
          ),
          if (images.length > 1) ...[
            const SizedBox(height: 10),
            SizedBox(
              height: 54,
              child: ListView.separated(
                scrollDirection: Axis.horizontal,
                itemCount: images.length,
                separatorBuilder: (_, __) => const SizedBox(width: 8),
                itemBuilder: (_, idx) {
                  final img = images[idx];
                  final selected = idx == safeIdx;
                  return GestureDetector(
                    onTap: () => setState(() => _photoIndex = idx),
                    child: Container(
                      width: 64,
                      decoration: BoxDecoration(
                        borderRadius: BorderRadius.circular(10),
                        border: Border.all(
                          color: selected ? NyvoraColors.accent : NyvoraColors.border,
                          width: selected ? 2 : 1,
                        ),
                      ),
                      clipBehavior: Clip.antiAlias,
                      child: Image.network(
                        img.imageUrl,
                        fit: BoxFit.cover,
                        errorBuilder: (_, __, ___) =>
                            const Icon(Icons.image_not_supported, size: 18),
                      ),
                    ),
                  );
                },
              ),
            ),
          ],
        ],
      ),
    );
  }

  Widget _buildPrizeSpecCard(NyvoraCardModel card) {
    final spec = card.prizeSpec;
    if (spec == null || (card.prizeType == 'cash' && spec.description.isEmpty && spec.title.isEmpty)) {
      return const SizedBox.shrink();
    }
    final resolvedType = spec.prizeType.isNotEmpty ? spec.prizeType : card.prizeType;
    return Container(
      margin: const EdgeInsets.only(bottom: 14),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: NyvoraColors.surface,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: NyvoraColors.accent.withValues(alpha: 0.35)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                decoration: BoxDecoration(
                  color: NyvoraColors.accent.withValues(alpha: 0.16),
                  borderRadius: BorderRadius.circular(6),
                ),
                child: Text(
                  resolvedType.toUpperCase(),
                  style: const TextStyle(
                    fontSize: 10,
                    fontWeight: FontWeight.w800,
                    color: NyvoraColors.accent,
                  ),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  spec.title.isNotEmpty ? spec.title : card.title,
                  style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w800),
                ),
              ),
              Text(
                card.prizePoolDisplay.formatted,
                style: const TextStyle(
                  fontSize: 13,
                  fontWeight: FontWeight.w800,
                  color: NyvoraColors.success,
                ),
              ),
            ],
          ),
          if ((spec.brand ?? '').isNotEmpty || (spec.model ?? '').isNotEmpty || spec.year != null) ...[
            const SizedBox(height: 6),
            Text(
              'Vehicle / Model: ${[if (spec.year != null) '${spec.year}', spec.brand, spec.model, spec.trim].where((e) => e != null && e.isNotEmpty).join(' ')}',
              style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: NyvoraColors.textPrimary),
            ),
          ],
          if ((spec.color ?? '').isNotEmpty) ...[
            const SizedBox(height: 4),
            Text('Color: ${spec.color}',
                style: const TextStyle(fontSize: 12, color: NyvoraColors.textSecondary)),
          ],
          if ((spec.condition ?? '').isNotEmpty) ...[
            const SizedBox(height: 4),
            Text('Condition: ${spec.condition}',
                style: const TextStyle(fontSize: 12, color: NyvoraColors.textSecondary)),
          ],
          if ((spec.specs ?? '').isNotEmpty) ...[
            const SizedBox(height: 4),
            Text('Specs: ${spec.specs}',
                style: const TextStyle(fontSize: 12, color: NyvoraColors.textSecondary)),
          ],
          if ((spec.mileage ?? '').isNotEmpty) ...[
            const SizedBox(height: 4),
            Text('Mileage: ${spec.mileage}',
                style: const TextStyle(fontSize: 12, color: NyvoraColors.textSecondary)),
          ],
          if ((spec.inspectionStatus ?? '').isNotEmpty) ...[
            const SizedBox(height: 4),
            Text('Inspection: ${spec.inspectionStatus}',
                style: const TextStyle(fontSize: 12, color: NyvoraColors.textSecondary)),
          ],
          if ((spec.vin ?? '').isNotEmpty) ...[
            const SizedBox(height: 4),
            Text('VIN: ${spec.vin}',
                style: const TextStyle(fontSize: 11, color: NyvoraColors.textMuted)),
          ],
          if (spec.estimatedValueNgn > 0) ...[
            const SizedBox(height: 4),
            Text(
              'Est. Value: ₦${spec.estimatedValueNgn.toStringAsFixed(0)}',
              style: const TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w700,
                color: NyvoraColors.accent,
              ),
            ),
          ],
          if (spec.description.isNotEmpty) ...[
            const SizedBox(height: 6),
            Text(spec.description,
                style: const TextStyle(fontSize: 12, color: NyvoraColors.textPrimary)),
          ],
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final cardAsync = ref.watch(cardDetailProvider(widget.cardId));
    final cfg = ref.watch(configProvider).valueOrNull;
    final realMoneyAllowed = cfg?.realMoneyAllowed ?? true;

    return Scaffold(
      appBar: AppBar(
        title: cardAsync.maybeWhen(
          data: (c) => Text(c.isShowcase
              ? '${c.title} (1–${c.totalSlots})'
              : 'Card 1–${c.totalSlots} Arena'),
          orElse: () => const Text('Card Arena'),
        ),
        actions: [
          if (cfg != null)
            TextButton.icon(
              onPressed: () => showCountryCurrencyPicker(context, ref),
              icon: Text(cfg.activeCountryOption.flag),
              label: Text(cfg.activeCurrency),
            ),
          TextButton.icon(
            onPressed: () => context.push('/cards/${widget.cardId}/chat'),
            icon: const Icon(Icons.chat_bubble_outline_rounded, size: 18),
            label: const Text('Chat'),
          ),
        ],
      ),
      body: cardAsync.when(
        data: (card) {
          if (card.usesPaginatedPicker && _megaNumberPage == null && !_loadingPage) {
            WidgetsBinding.instance.addPostFrameCallback((_) {
              if (mounted && _megaNumberPage == null && !_loadingPage) {
                _loadMegaNumbers(page: 1, search: '', filter: _slotFilter);
              }
            });
          }

          return ListView(
            padding: const EdgeInsets.all(16),
            children: [
              if (!realMoneyAllowed) ...[
                Container(
                  padding: const EdgeInsets.all(12),
                  margin: const EdgeInsets.only(bottom: 14),
                  decoration: BoxDecoration(
                    color: NyvoraColors.accent.withValues(alpha: 0.14),
                    borderRadius: BorderRadius.circular(14),
                    border: Border.all(
                        color: NyvoraColors.accent.withValues(alpha: 0.5)),
                  ),
                  child: Row(
                    children: [
                      const Icon(Icons.policy_outlined,
                          color: NyvoraColors.accent, size: 18),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          cfg?.countryRule?.complianceNote.isNotEmpty == true
                              ? cfg!.countryRule!.complianceNote
                              : (cfg?.countryRule?.normalizedComplianceStatus ==
                                      'unsupported'
                                  ? '${cfg?.activeCountryOption.countryName ?? cfg?.activeCountry} is not configured for real-money play yet. Browse in watch-only mode or change country in header.'
                                  : 'Real-money purchases are currently disabled in ${cfg?.activeCountryOption.countryName ?? cfg?.activeCountry}. Browsing, converted currency display, watching, and chat remain active.'),
                          style: const TextStyle(
                            fontSize: 12,
                            color: NyvoraColors.textPrimary,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ],
              if (card.galleryImages.isNotEmpty) _buildPhotoCarousel(card),
              Container(
                padding:
                    const EdgeInsets.symmetric(vertical: 20, horizontal: 18),
                decoration: BoxDecoration(
                  color: NyvoraColors.surface,
                  borderRadius: BorderRadius.circular(24),
                  border: Border.all(
                    color: card.isShowcase
                        ? NyvoraColors.accent.withValues(alpha: 0.65)
                        : NyvoraColors.border,
                  ),
                ),
                child: Column(
                  children: [
                    Text(
                      card.centeredLabel,
                      style: TextStyle(
                        fontSize: card.isMegaJackpot ? 34 : 44,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                    const SizedBox(height: 8),
                    Text(
                      card.title,
                      textAlign: TextAlign.center,
                      style: Theme.of(context).textTheme.titleLarge,
                    ),
                    const SizedBox(height: 6),
                    Text(
                      'Round #${card.roundNumber} · Entry ${card.entryPriceDisplay.formatted} · Pool ${card.prizePoolDisplay.formatted}',
                      textAlign: TextAlign.center,
                      style: const TextStyle(
                          color: NyvoraColors.textSecondary, fontSize: 12),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      '${card.filledSlots}/${card.totalSlots} purchased · ${card.reservedCount} reserved · ${card.winnersCount} winner(s) · ${card.autoRenew ? 'Auto-Renew ON' : 'Auto-Renew OFF'}',
                      textAlign: TextAlign.center,
                      style: const TextStyle(
                          color: NyvoraColors.textMuted, fontSize: 11),
                    ),
                    const SizedBox(height: 12),
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      alignment: WrapAlignment.center,
                      children: [
                        Container(
                          padding: const EdgeInsets.symmetric(
                              horizontal: 10, vertical: 6),
                          decoration: BoxDecoration(
                            color: NyvoraColors.surfaceElevated,
                            borderRadius: BorderRadius.circular(10),
                            border: Border.all(color: NyvoraColors.border),
                          ),
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              const Icon(Icons.lock_outline,
                                  size: 14, color: NyvoraColors.accent),
                              const SizedBox(width: 6),
                              Text(
                                'Winning # Hidden Until ${card.totalSlots}/${card.totalSlots}',
                                style: const TextStyle(
                                    fontSize: 11, fontWeight: FontWeight.w600),
                              ),
                            ],
                          ),
                        ),
                        ActionChip(
                          avatar: Icon(
                            card.isWatching
                                ? Icons.visibility
                                : Icons.visibility_outlined,
                            size: 16,
                            color: card.isWatching
                                ? NyvoraColors.success
                                : NyvoraColors.textSecondary,
                          ),
                          label: Text(
                            '${card.isWatching ? 'Watching' : 'Watch'} (${card.watchersCount})',
                            style: const TextStyle(
                                fontSize: 11, fontWeight: FontWeight.w700),
                          ),
                          onPressed: () async {
                            await ref
                                .read(gameServiceProvider)
                                .watchCard(card.id);
                            ref.invalidate(cardDetailProvider(widget.cardId));
                          },
                        ),
                      ],
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 14),
              _buildPrizeSpecCard(card),
              if (card.isMegaJackpot && card.megaPrizes != null) ...[
                _MegaPrizeBreakdownSection(
                  prizes: card.megaPrizes!,
                  showInterior: _showInterior,
                  onTogglePhoto: (interior) =>
                      setState(() => _showInterior = interior),
                ),
                const SizedBox(height: 14),
              ],
              if (card.lastCompletedDraw != null) ...[
                _LastCompletedDrawBanner(draw: card.lastCompletedDraw!),
                const SizedBox(height: 14),
              ],
              Container(
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: NyvoraColors.surface,
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(color: NyvoraColors.border),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Your Purchased Numbers (${card.myNumbers.length})',
                      style: const TextStyle(
                          fontWeight: FontWeight.w700, fontSize: 13),
                    ),
                    const SizedBox(height: 8),
                    if (card.myNumbers.isEmpty)
                      Text(
                        'You have no purchased numbers in Round #${card.roundNumber} yet.',
                        style: const TextStyle(
                            fontSize: 12, color: NyvoraColors.textMuted),
                      )
                    else
                      Wrap(
                        spacing: 8,
                        runSpacing: 8,
                        children: card.myNumbers
                            .map(
                              (m) => Container(
                                padding: const EdgeInsets.symmetric(
                                    horizontal: 10, vertical: 6),
                                decoration: BoxDecoration(
                                  color: NyvoraColors.accent
                                      .withValues(alpha: 0.15),
                                  borderRadius: BorderRadius.circular(10),
                                  border: Border.all(
                                    color: NyvoraColors.accent
                                        .withValues(alpha: 0.45),
                                  ),
                                ),
                                child: Text(
                                  '${m.slotNumber} ${m.symbol}',
                                  style: const TextStyle(
                                    fontWeight: FontWeight.w800,
                                    color: NyvoraColors.accent,
                                  ),
                                ),
                              ),
                            )
                            .toList(),
                      ),
                  ],
                ),
              ),
              const SizedBox(height: 14),
              const _SlotStatusLegend(
                skyColor: _skyColor,
                orangeColor: _orangeColor,
              ),
              const SizedBox(height: 14),
              if (card.usesPaginatedPicker) ...[
                Text(
                  'Browse 1–${card.totalSlots} Numbers (100 per page)',
                  style: Theme.of(context).textTheme.titleMedium,
                ),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: _searchCtrl,
                        keyboardType: TextInputType.text,
                        onSubmitted: (_) =>
                            _loadMegaNumbers(page: 1, search: _searchCtrl.text),
                        decoration: InputDecoration(
                          hintText: 'Search # or range (e.g. 500 or 100-199)',
                          isDense: true,
                          suffixIcon: _megaSearch.isNotEmpty
                              ? IconButton(
                                  icon: const Icon(Icons.clear, size: 18),
                                  onPressed: () {
                                    _searchCtrl.clear();
                                    _loadMegaNumbers(page: _megaPage, search: '');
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
                          : () =>
                              _loadMegaNumbers(page: 1, search: _searchCtrl.text),
                      child: const Text('Find'),
                    ),
                  ],
                ),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 8,
                  children: [
                    ChoiceChip(
                      label: Text('All 1–${card.totalSlots}'),
                      selected: _slotFilter == 'all',
                      onSelected: (_) =>
                          _loadMegaNumbers(page: 1, search: '', filter: 'all'),
                    ),
                    ChoiceChip(
                      label: const Text('Available'),
                      selected: _slotFilter == 'available',
                      onSelected: (_) =>
                          _loadMegaNumbers(page: 1, search: '', filter: 'available'),
                    ),
                    ChoiceChip(
                      label: const Text('My Picks'),
                      selected: _slotFilter == 'mine',
                      onSelected: (_) =>
                          _loadMegaNumbers(page: 1, search: '', filter: 'mine'),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                if (_loadingPage)
                  const Padding(
                    padding: EdgeInsets.all(20),
                    child: Center(child: CircularProgressIndicator()),
                  )
                else if (_megaNumberPage != null) ...[
                  _buildPaginationBar(_megaNumberPage!),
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
                    itemCount: _megaNumberPage!.items.length,
                    itemBuilder: (_, idx) {
                      final slot = _megaNumberPage!.items[idx];
                      final style = _resolveSlotStyle(slot);
                      final isHighlighted =
                          _megaNumberPage!.highlightedNumber == slot.slotNumber;
                      return Container(
                        alignment: Alignment.center,
                        padding: const EdgeInsets.all(6),
                        decoration: BoxDecoration(
                          color: isHighlighted
                              ? NyvoraColors.accent.withValues(alpha: 0.22)
                              : style.bg,
                          borderRadius: BorderRadius.circular(12),
                          border: Border.all(
                            color: isHighlighted ? NyvoraColors.accent : style.border,
                            width: isHighlighted ? 2 : 1,
                          ),
                        ),
                        child: Column(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Align(
                              alignment: Alignment.topLeft,
                              child: Text(
                                '#${slot.slotNumber}',
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: TextStyle(
                                  fontSize: 10,
                                  fontWeight: FontWeight.w800,
                                  color: isHighlighted
                                      ? NyvoraColors.accent
                                      : style.textColor,
                                ),
                              ),
                            ),
                            Text(
                              slot.symbol,
                              style: const TextStyle(fontSize: 22, height: 1.0),
                            ),
                            Text(
                              style.label,
                              style: TextStyle(
                                fontSize: 9,
                                fontWeight: FontWeight.w700,
                                color: style.labelColor,
                              ),
                            ),
                          ],
                        ),
                      );
                    },
                  ),
                  _buildPaginationBar(_megaNumberPage!),
                ],
              ] else ...[
                Text(
                  'Numbers 1–${card.totalSlots} (${card.filledSlots}/${card.totalSlots} Purchased · ${card.reservedCount} Held)',
                  style: Theme.of(context).textTheme.titleMedium,
                ),
                const SizedBox(height: 10),
                GridView.builder(
                  shrinkWrap: true,
                  physics: const NeverScrollableScrollPhysics(),
                  gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                    crossAxisCount: 4,
                    mainAxisSpacing: 8,
                    crossAxisSpacing: 8,
                    childAspectRatio: 0.92,
                  ),
                  itemCount: card.slots.length,
                  itemBuilder: (_, index) {
                    final slot = card.slots[index];
                    final style = _resolveSlotStyle(slot);
                    return Container(
                      padding: const EdgeInsets.all(6),
                      decoration: BoxDecoration(
                        color: style.bg,
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(color: style.border),
                      ),
                      child: Column(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Align(
                            alignment: Alignment.topLeft,
                            child: Text(
                              '${slot.slotNumber}',
                              style: TextStyle(
                                fontSize: 10,
                                fontWeight: FontWeight.w700,
                                color: style.textColor,
                              ),
                            ),
                          ),
                          Text(
                            slot.symbol,
                            style: const TextStyle(fontSize: 24, height: 1.0),
                          ),
                          Text(
                            style.label,
                            style: TextStyle(
                              fontSize: 9,
                              fontWeight: FontWeight.w700,
                              color: style.labelColor,
                            ),
                          ),
                        ],
                      ),
                    );
                  },
                ),
              ],
              const SizedBox(height: 24),
              ElevatedButton(
                onPressed: (card.isFull || card.isOpening || !realMoneyAllowed)
                    ? null
                    : () => context.push('/cards/${widget.cardId}/checkout'),
                child: Text(
                  !realMoneyAllowed
                      ? 'Purchases Disabled (${cfg?.activeCountry})'
                      : (card.isFull || card.isOpening)
                          ? 'Card Full — AI Opening in Chatroom'
                          : 'Buy Numbers (${card.entryPriceDisplay.formatted}/number)',
                ),
              ),
              const SizedBox(height: 12),
              OutlinedButton.icon(
                onPressed: () => context.push('/cards/${widget.cardId}/chat'),
                style: OutlinedButton.styleFrom(
                  minimumSize: const Size(double.infinity, 50),
                  side: const BorderSide(color: NyvoraColors.border),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(14),
                  ),
                ),
                icon: const Icon(Icons.forum_outlined),
                label: const Text('Enter Card Chatroom'),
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

  _SlotStyle _resolveSlotStyle(CardSlotModel slot) {
    if (slot.isReservedByMe || slot.status == 'reserved_by_you') {
      return _SlotStyle(
        bg: _skyColor.withValues(alpha: 0.16),
        border: _skyColor,
        textColor: _skyColor,
        labelColor: _skyColor,
        label: 'Your Hold',
      );
    }
    if (slot.isReserved || slot.status == 'reserved') {
      return _SlotStyle(
        bg: _orangeColor.withValues(alpha: 0.16),
        border: _orangeColor.withValues(alpha: 0.7),
        textColor: _orangeColor,
        labelColor: _orangeColor,
        label: 'Reserved',
      );
    }
    if (slot.isMine) {
      return _SlotStyle(
        bg: NyvoraColors.accent.withValues(alpha: 0.14),
        border: NyvoraColors.accent.withValues(alpha: 0.7),
        textColor: NyvoraColors.accent,
        labelColor: NyvoraColors.accent,
        label: 'Yours',
      );
    }
    if (slot.isTaken || slot.status == 'purchased') {
      return const _SlotStyle(
        bg: NyvoraColors.surfaceElevated,
        border: NyvoraColors.border,
        textColor: NyvoraColors.textMuted,
        labelColor: NyvoraColors.textMuted,
        label: 'Purchased',
      );
    }
    return const _SlotStyle(
      bg: NyvoraColors.surface,
      border: NyvoraColors.border,
      textColor: NyvoraColors.textPrimary,
      labelColor: NyvoraColors.success,
      label: 'Available',
    );
  }
}

class _SlotStyle {
  const _SlotStyle({
    required this.bg,
    required this.border,
    required this.textColor,
    required this.labelColor,
    required this.label,
  });

  final Color bg;
  final Color border;
  final Color textColor;
  final Color labelColor;
  final String label;
}

class _SlotStatusLegend extends StatelessWidget {
  const _SlotStatusLegend({
    required this.skyColor,
    required this.orangeColor,
  });

  final Color skyColor;
  final Color orangeColor;

  @override
  Widget build(BuildContext context) {
    return Wrap(
      spacing: 12,
      runSpacing: 6,
      children: [
        const _LegendItem(color: NyvoraColors.success, label: 'Available'),
        _LegendItem(color: skyColor, label: 'Reserved by you'),
        _LegendItem(color: orangeColor, label: 'Reserved'),
        const _LegendItem(color: NyvoraColors.textMuted, label: 'Purchased'),
      ],
    );
  }
}

class _LegendItem extends StatelessWidget {
  const _LegendItem({required this.color, required this.label});
  final Color color;
  final String label;

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Container(
          width: 9,
          height: 9,
          decoration: BoxDecoration(color: color, shape: BoxShape.circle),
        ),
        const SizedBox(width: 5),
        Text(
          label,
          style: const TextStyle(
              fontSize: 11,
              color: NyvoraColors.textSecondary,
              fontWeight: FontWeight.w600),
        ),
      ],
    );
  }
}

class _MegaPrizeBreakdownSection extends StatelessWidget {
  const _MegaPrizeBreakdownSection({
    required this.prizes,
    required this.showInterior,
    required this.onTogglePhoto,
  });

  final MegaPrizesModel prizes;
  final bool showInterior;
  final void Function(bool interior) onTogglePhoto;

  @override
  Widget build(BuildContext context) {
    final lexus = prizes.thirdPrizeVehicle;
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: NyvoraColors.surface,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: NyvoraColors.accent.withValues(alpha: 0.45)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text(
            '3-Winner Mega Jackpot Prizes',
            style: TextStyle(fontWeight: FontWeight.w800, fontSize: 15),
          ),
          const SizedBox(height: 10),
          _PrizeRow(rank: '🥇 1st Winner', value: prizes.firstPrizeDisplay.formatted),
          const SizedBox(height: 6),
          _PrizeRow(rank: '🥈 2nd Winner', value: prizes.secondPrizeDisplay.formatted),
          const SizedBox(height: 6),
          _PrizeRow(rank: '🥉 3rd Winner', value: lexus.variant),
          const SizedBox(height: 12),
          ClipRRect(
            borderRadius: BorderRadius.circular(14),
            child: SizedBox(
              height: 170,
              width: double.infinity,
              child: Image.asset(
                showInterior
                    ? 'assets/images/lexus_rx350_interior.jpg'
                    : 'assets/images/lexus_rx350_exterior.jpg',
                fit: BoxFit.cover,
              ),
            ),
          ),
          const SizedBox(height: 8),
          Row(
            children: [
              Expanded(
                child: ChoiceChip(
                  label: const Center(child: Text('Exterior')),
                  selected: !showInterior,
                  onSelected: (_) => onTogglePhoto(false),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: ChoiceChip(
                  label: const Center(child: Text('Interior')),
                  selected: showInterior,
                  onSelected: (_) => onTogglePhoto(true),
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          Text(
            'Condition: ${lexus.condition}',
            style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600),
          ),
          const SizedBox(height: 4),
          Text(
            'Mileage: ${lexus.estimatedMileage} · Status: ${lexus.inspectionStatus}',
            style: const TextStyle(fontSize: 11, color: NyvoraColors.textSecondary),
          ),
          Text(
            'VIN: ${lexus.vin} · Est. Value (info only): ${lexus.estimatedLocalValue.formatted}',
            style: const TextStyle(fontSize: 11, color: NyvoraColors.textSecondary),
          ),
          const SizedBox(height: 6),
          Text(
            lexus.informationalNotice,
            style: const TextStyle(fontSize: 10, color: NyvoraColors.textMuted),
          ),
        ],
      ),
    );
  }
}

class _PrizeRow extends StatelessWidget {
  const _PrizeRow({required this.rank, required this.value});
  final String rank;
  final String value;

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [
        Text(rank, style: const TextStyle(fontSize: 12, color: NyvoraColors.textSecondary)),
        Flexible(
          child: Text(
            value,
            textAlign: TextAlign.end,
            style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w800, color: NyvoraColors.success),
          ),
        ),
      ],
    );
  }
}

class _LastCompletedDrawBanner extends StatelessWidget {
  const _LastCompletedDrawBanner({required this.draw});
  final CompletedDrawResultModel draw;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: NyvoraColors.success.withValues(alpha: 0.1),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: NyvoraColors.success.withValues(alpha: 0.4)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            'LAST DRAW RESULT · ROUND #${draw.roundNumber}',
            style: const TextStyle(
              fontSize: 10,
              fontWeight: FontWeight.w700,
              color: NyvoraColors.success,
            ),
          ),
          const SizedBox(height: 6),
          if (draw.awards.isNotEmpty)
            ...draw.awards.map(
              (a) => Padding(
                padding: const EdgeInsets.only(bottom: 4),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text(
                      '#${a.rank}: ${a.winnerUsername} (Slot #${a.winningNumber})',
                      style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700),
                    ),
                    Text(
                      a.prizeType == 'vehicle'
                          ? (a.vehicleModel ?? '2013 Lexus RX 350')
                          : (a.cashDisplay?.formatted ?? ''),
                      style: const TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w800,
                        color: NyvoraColors.success,
                      ),
                    ),
                  ],
                ),
              ),
            )
          else
            Row(
              children: [
                Text(
                  '${draw.winningSymbol} #${draw.winningNumber}',
                  style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Text(
                    draw.winnerUsername,
                    style: const TextStyle(fontWeight: FontWeight.w700),
                  ),
                ),
                Text(
                  '+${draw.formattedPayout}',
                  style: const TextStyle(
                    fontWeight: FontWeight.w800,
                    color: NyvoraColors.success,
                  ),
                ),
              ],
            ),
        ],
      ),
    );
  }
}
