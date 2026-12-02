import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../core/theme/nyvora_theme.dart';
import '../../../core/widgets/country_currency_sheet.dart';
import '../../../core/widgets/nyvora_card_tile.dart';
import '../../../core/widgets/nyvora_logo.dart';
import '../../../core/widgets/state_views.dart';
import '../../../models/card_model.dart';
import '../../../state/app_providers.dart';

class HomeDashboardScreen extends ConsumerWidget {
  const HomeDashboardScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final user = ref.watch(authStateProvider).user;
    final configAsync = ref.watch(configProvider);
    final cardsAsync = ref.watch(cardsProvider);
    final walletAsync = ref.watch(walletProvider);
    final unreadCount = ref.watch(notificationsProvider).maybeWhen(
          data: (items) => items.where((n) => !n.isRead).length,
          orElse: () => 0,
        );

    final cfg = configAsync.valueOrNull;
    final activeOpt = cfg?.activeCountryOption;
    final countryEnabled = cfg?.countryRule?.realMoneyEnabled ?? true;
    final needsAgeConfirm = cfg?.userCompliance != null && !cfg!.userCompliance!.ageVerified;

    return Scaffold(
      appBar: AppBar(
        title: Row(
          children: [
            const NyvoraLogoWidget(size: 32, showWordmark: false),
            const SizedBox(width: 10),
            Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'NyvoraFD53',
                  style: TextStyle(fontWeight: FontWeight.w800, fontSize: 18),
                ),
                Text(
                  'Hi ${user?.username ?? 'Player'}',
                  style: const TextStyle(
                    fontSize: 12,
                    color: NyvoraColors.textSecondary,
                  ),
                ),
              ],
            ),
          ],
        ),
        actions: [
          TextButton.icon(
            onPressed: () => showCountryCurrencyPicker(context, ref),
            icon: Text(activeOpt?.flag ?? '🌍'),
            label: Text(
              cfg != null ? '${cfg.activeCurrency}' : 'FX',
              style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 12),
            ),
          ),
          IconButton(
            onPressed: () => context.push('/notifications'),
            icon: Badge(
              isLabelVisible: unreadCount > 0,
              label: Text('$unreadCount'),
              child: const Icon(Icons.notifications_none_rounded),
            ),
          ),
          if (user?.isOwner == true)
            IconButton(
              tooltip: 'Owner Control Center',
              onPressed: () => context.push('/admin'),
              icon: const Icon(Icons.admin_panel_settings_outlined),
            ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: () async {
          ref.read(apiClientProvider).clearReadCache();
          ref.invalidate(rawConfigProvider);
          ref.invalidate(cardsProvider);
          ref.invalidate(walletProvider);
          ref.invalidate(notificationsProvider);
        },
        child: CustomScrollView(
          slivers: [
            if (cfg != null)
              SliverToBoxAdapter(
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(16, 10, 16, 0),
                  child: Column(
                    children: [
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                        decoration: BoxDecoration(
                          color: NyvoraColors.surface,
                          borderRadius: BorderRadius.circular(14),
                          border: Border.all(color: NyvoraColors.border),
                        ),
                        child: Row(
                          children: [
                            Expanded(
                              child: Text(
                                cfg.fx.activeCurrency == 'NGN'
                                    ? 'Canonical NGN · Live FX (${cfg.fx.provider})'
                                    : '1 NGN ≈ ${(cfg.fx.rateFromNgn ?? 1).toStringAsFixed(4)} ${cfg.fx.activeCurrency} · ${cfg.fx.provider}',
                                style: const TextStyle(
                                  fontSize: 11,
                                  color: NyvoraColors.textSecondary,
                                  fontWeight: FontWeight.w600,
                                ),
                              ),
                            ),
                            InkWell(
                              onTap: () async {
                                await ref.read(gameServiceProvider).fetchConfig(refreshFx: true);
                                ref.invalidate(rawConfigProvider);
                                ref.invalidate(cardsProvider);
                                ref.invalidate(walletProvider);
                              },
                              child: const Padding(
                                padding: EdgeInsets.symmetric(horizontal: 4, vertical: 2),
                                child: Text(
                                  'Refresh FX',
                                  style: TextStyle(
                                    fontSize: 11,
                                    color: NyvoraColors.accent,
                                    fontWeight: FontWeight.w700,
                                  ),
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                      if (!countryEnabled) ...[
                        const SizedBox(height: 8),
                        Container(
                          width: double.infinity,
                          padding: const EdgeInsets.all(12),
                          decoration: BoxDecoration(
                            color: NyvoraColors.accent.withValues(alpha: 0.14),
                            borderRadius: BorderRadius.circular(14),
                            border: Border.all(color: NyvoraColors.accent.withValues(alpha: 0.45)),
                          ),
                          child: Text(
                            cfg.countryRule?.complianceNote.isNotEmpty == true
                                ? cfg.countryRule!.complianceNote
                                : 'Regulatory Notice (${activeOpt?.countryName ?? cfg.activeCountry}): Real-money entries are currently disabled (${cfg.countryRule?.normalizedComplianceStatus ?? 'compliance_pending'}). Converted local prices remain viewable.',
                            style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600),
                          ),
                        ),
                      ],
                      if (needsAgeConfirm) ...[
                        const SizedBox(height: 8),
                        Container(
                          width: double.infinity,
                          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                          decoration: BoxDecoration(
                            color: NyvoraColors.surfaceElevated,
                            borderRadius: BorderRadius.circular(14),
                            border: Border.all(color: NyvoraColors.border),
                          ),
                          child: Row(
                            children: [
                              const Expanded(
                                child: Text(
                                  'Confirm 18+ age eligibility before purchasing entries.',
                                  style: TextStyle(fontSize: 12),
                                ),
                              ),
                              TextButton(
                                onPressed: () async {
                                  await ref.read(gameServiceProvider).updatePreferences(
                                        ageVerified: true,
                                        complianceAccepted: true,
                                      );
                                  ref.invalidate(rawConfigProvider);
                                },
                                child: const Text('Confirm 18+'),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
              ),
            SliverToBoxAdapter(
              child: Padding(
                padding: const EdgeInsets.fromLTRB(16, 12, 16, 14),
                child: Container(
                  padding: const EdgeInsets.all(20),
                  decoration: BoxDecoration(
                    color: NyvoraColors.surface,
                    borderRadius: BorderRadius.circular(22),
                    border: Border.all(color: NyvoraColors.border),
                  ),
                  child: Row(
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              'Available Balance (${cfg?.activeCurrency ?? 'NGN'})',
                              style: const TextStyle(
                                color: NyvoraColors.textSecondary,
                                fontSize: 12,
                              ),
                            ),
                            const SizedBox(height: 6),
                            walletAsync.when(
                              data: (w) => Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    w.formattedBalance,
                                    style: const TextStyle(
                                      fontSize: 26,
                                      fontWeight: FontWeight.w800,
                                    ),
                                  ),
                                  if (w.currency != 'NGN')
                                    Text(
                                      'Canonical: ₦${w.canonicalBalanceNgn.toStringAsFixed(0)} NGN',
                                      style: const TextStyle(
                                        fontSize: 11,
                                        color: NyvoraColors.textMuted,
                                      ),
                                    ),
                                ],
                              ),
                              loading: () => const Text('Loading...'),
                              error: (_, __) => const Text('₦0.00'),
                            ),
                          ],
                        ),
                      ),
                      FilledButton(
                        onPressed: () => context.push('/wallet/deposit'),
                        style: FilledButton.styleFrom(
                          backgroundColor: NyvoraColors.accent,
                          foregroundColor: NyvoraColors.background,
                        ),
                        child: const Text('Deposit'),
                      ),
                    ],
                  ),
                ),
              ),
            ),
            cardsAsync.when(
              data: (cards) {
                final showcaseCards = cards.where((c) => c.isShowcase).toList();
                final standardCards = cards.where((c) => !c.isShowcase).toList();

                return SliverList(
                  delegate: SliverChildListDelegate([
                    for (final sc in showcaseCards)
                      Padding(
                        padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
                        child: _MegaJackpotHeroCard(
                          card: sc,
                          onTapNumbers: () => context.push('/cards/${sc.id}'),
                          onTapChat: () => context.push('/cards/${sc.id}/chat'),
                        ),
                      ),
                    Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
                      child: Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Text(
                            'Active Game Cards · Tap to Chat',
                            style: Theme.of(context).textTheme.titleMedium,
                          ),
                          TextButton(
                            onPressed: () => context.go('/games'),
                            child: const Text('See all'),
                          ),
                        ],
                      ),
                    ),
                    if (standardCards.isEmpty && showcaseCards.isEmpty)
                      const Padding(
                        padding: EdgeInsets.all(24),
                        child: EmptyStateView(
                          icon: Icons.style_outlined,
                          title: 'No active cards',
                          subtitle: 'New game cards will appear here once opened.',
                        ),
                      )
                    else if (standardCards.isNotEmpty)
                      Padding(
                        padding: const EdgeInsets.all(16),
                        child: GridView.builder(
                          shrinkWrap: true,
                          physics: const NeverScrollableScrollPhysics(),
                          gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                            crossAxisCount: 2,
                            mainAxisSpacing: 12,
                            crossAxisSpacing: 12,
                            childAspectRatio: 0.72,
                          ),
                          itemCount: standardCards.length,
                          itemBuilder: (_, index) {
                            final card = standardCards[index];
                            return NyvoraCardTile(
                              card: card,
                              onTap: () => context.push('/cards/${card.id}/chat'),
                              onInspect: () => context.push('/cards/${card.id}'),
                            );
                          },
                        ),
                      ),
                  ]),
                );
              },
              loading: () => const SliverFillRemaining(
                child: Center(child: CircularProgressIndicator()),
              ),
              error: (err, _) => SliverFillRemaining(
                child: ErrorStateView(
                  message: err.toString(),
                  onRetry: () => ref.invalidate(cardsProvider),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _MegaJackpotHeroCard extends StatelessWidget {
  const _MegaJackpotHeroCard({
    required this.card,
    required this.onTapNumbers,
    required this.onTapChat,
  });

  final NyvoraCardModel card;
  final VoidCallback onTapNumbers;
  final VoidCallback onTapChat;

  @override
  Widget build(BuildContext context) {
    final prizes = card.megaPrizes;
    final primaryImg = card.primaryImageUrl;
    final hasNetworkImg = primaryImg != null && primaryImg.isNotEmpty;

    return Container(
      decoration: BoxDecoration(
        color: NyvoraColors.surface,
        borderRadius: BorderRadius.circular(24),
        border: Border.all(color: NyvoraColors.accent.withValues(alpha: 0.6)),
      ),
      clipBehavior: Clip.antiAlias,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Stack(
            children: [
              SizedBox(
                height: 155,
                width: double.infinity,
                child: hasNetworkImg
                    ? Image.network(
                        primaryImg,
                        fit: BoxFit.cover,
                        errorBuilder: (_, __, ___) => Image.asset(
                          'assets/images/lexus_rx350_exterior.jpg',
                          fit: BoxFit.cover,
                        ),
                      )
                    : Image.asset(
                        'assets/images/lexus_rx350_exterior.jpg',
                        fit: BoxFit.cover,
                      ),
              ),
              Positioned.fill(
                child: DecoratedBox(
                  decoration: BoxDecoration(
                    gradient: LinearGradient(
                      begin: Alignment.topCenter,
                      end: Alignment.bottomCenter,
                      colors: [
                        Colors.black.withValues(alpha: 0.15),
                        NyvoraColors.surface.withValues(alpha: 0.95),
                      ],
                    ),
                  ),
                ),
              ),
              Positioned(
                left: 16,
                right: 16,
                bottom: 10,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      '${card.emoji} ${card.title}',
                      style: const TextStyle(
                        fontSize: 18,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                    Text(
                      '${card.totalSlots} Numbers · ${card.entryPriceDisplay.formatted}/entry · ${card.winnersCount} Winner${card.winnersCount == 1 ? '' : 's'}',
                      style: const TextStyle(
                        fontSize: 11,
                        color: NyvoraColors.accent,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 10, 16, 16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if (prizes != null) ...[
                  Text(
                    '1st: ${prizes.firstPrizeDisplay.formatted} · 2nd: ${prizes.secondPrizeDisplay.formatted}',
                    style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    '3rd: ${prizes.thirdPrizeVehicle.variant} (${prizes.thirdPrizeVehicle.condition})',
                    style: const TextStyle(
                      fontSize: 11,
                      color: NyvoraColors.textSecondary,
                    ),
                  ),
                ] else ...[
                  Text(
                    card.prizeSpec != null && card.prizeType != 'cash'
                        ? '${card.prizeSpec!.title} · Est. ${card.prizePoolDisplay.formatted}'
                        : 'Prize Pool: ${card.prizePoolDisplay.formatted}',
                    style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700),
                  ),
                  if ((card.prizeSpec?.condition ?? card.prizeSpec?.specs ?? '').isNotEmpty)
                    Padding(
                      padding: const EdgeInsets.only(top: 4),
                      child: Text(
                        [card.prizeSpec?.condition, card.prizeSpec?.specs]
                            .where((e) => e != null && e.isNotEmpty)
                            .join(' · '),
                        style: const TextStyle(
                          fontSize: 11,
                          color: NyvoraColors.textSecondary,
                        ),
                      ),
                    ),
                ],
                const SizedBox(height: 10),
                ClipRRect(
                  borderRadius: BorderRadius.circular(99),
                  child: LinearProgressIndicator(
                    value: card.fillProgress,
                    minHeight: 7,
                    backgroundColor: NyvoraColors.surfaceElevated,
                    valueColor: const AlwaysStoppedAnimation<Color>(NyvoraColors.accent),
                  ),
                ),
                const SizedBox(height: 6),
                Text(
                  '${card.filledSlots}/${card.totalSlots} entries · Round #${card.roundNumber}${card.autoRenew ? ' · Auto-Renew' : ''}',
                  style: const TextStyle(fontSize: 11, color: NyvoraColors.textMuted),
                ),
                const SizedBox(height: 12),
                Row(
                  children: [
                    Expanded(
                      child: ElevatedButton(
                        onPressed: onTapNumbers,
                        child: Text(card.usesPaginatedPicker ? 'Pick Numbers' : 'View Card'),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: OutlinedButton(
                        onPressed: onTapChat,
                        style: OutlinedButton.styleFrom(
                          minimumSize: const Size(double.infinity, 50),
                          side: const BorderSide(color: NyvoraColors.border),
                        ),
                        child: const Text('Card Chat'),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
