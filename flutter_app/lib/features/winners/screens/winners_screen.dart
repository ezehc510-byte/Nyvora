import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import '../../../core/theme/nyvora_theme.dart';
import '../../../core/widgets/state_views.dart';
import '../../../state/app_providers.dart';

class WinnersScreen extends ConsumerWidget {
  const WinnersScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final winnersAsync = ref.watch(winnersProvider);

    return Scaffold(
      appBar: AppBar(title: const Text('Winners History')),
      body: RefreshIndicator(
        onRefresh: () async => ref.invalidate(winnersProvider),
        child: winnersAsync.when(
          data: (winners) {
            if (winners.isEmpty) {
              return const EmptyStateView(
                icon: Icons.emoji_events_outlined,
                title: 'No settled rounds yet',
                subtitle: 'Winners appear here automatically when a card fills.',
              );
            }
            return ListView.separated(
              padding: const EdgeInsets.all(16),
              itemCount: winners.length,
              separatorBuilder: (_, __) => const SizedBox(height: 10),
              itemBuilder: (_, idx) {
                final w = winners[idx];
                return Container(
                  padding: const EdgeInsets.all(16),
                  decoration: BoxDecoration(
                    color: NyvoraColors.surface,
                    borderRadius: BorderRadius.circular(18),
                    border: Border.all(
                      color: w.cardType == 'mega_jackpot'
                          ? NyvoraColors.accent.withValues(alpha: 0.5)
                          : NyvoraColors.border,
                    ),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Container(
                            width: 56,
                            height: 56,
                            decoration: BoxDecoration(
                              color: NyvoraColors.surfaceElevated,
                              borderRadius: BorderRadius.circular(14),
                            ),
                            child: Column(
                              mainAxisAlignment: MainAxisAlignment.center,
                              children: [
                                Text(
                                  w.winningSymbol,
                                  style: const TextStyle(fontSize: 22),
                                ),
                                Text(
                                  '#${w.winningSlot}',
                                  style: const TextStyle(
                                    fontSize: 10,
                                    fontWeight: FontWeight.w800,
                                    color: NyvoraColors.accent,
                                  ),
                                ),
                              ],
                            ),
                          ),
                          const SizedBox(width: 14),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Row(
                                  children: [
                                    Expanded(
                                      child: Text(
                                        w.winnerUsername,
                                        style: const TextStyle(
                                          fontWeight: FontWeight.w700,
                                          fontSize: 15,
                                        ),
                                      ),
                                    ),
                                    if (w.isLegacyUsd)
                                      Container(
                                        padding: const EdgeInsets.symmetric(
                                          horizontal: 6,
                                          vertical: 2,
                                        ),
                                        decoration: BoxDecoration(
                                          color: NyvoraColors.surfaceElevated,
                                          borderRadius: BorderRadius.circular(6),
                                          border: Border.all(color: NyvoraColors.border),
                                        ),
                                        child: const Text(
                                          'Legacy USD',
                                          style: TextStyle(fontSize: 9, fontWeight: FontWeight.w700),
                                        ),
                                      ),
                                  ],
                                ),
                                const SizedBox(height: 2),
                                Text(
                                  '${w.cardType == 'mega_jackpot' ? 'Mega Jackpot' : 'Card ${w.cardLabel}'} · Round #${w.roundNumber} · ${DateFormat.MMMd().format(w.settledAt)}',
                                  style: const TextStyle(
                                    fontSize: 12,
                                    color: NyvoraColors.textSecondary,
                                  ),
                                ),
                              ],
                            ),
                          ),
                          Text(
                            '+${w.formattedPayout}',
                            style: const TextStyle(
                              color: NyvoraColors.success,
                              fontWeight: FontWeight.w800,
                              fontSize: 15,
                            ),
                          ),
                        ],
                      ),
                      if ((w.prizeImageUrl != null && w.prizeImageUrl!.isNotEmpty) ||
                          (w.prizeType != null && w.prizeType != 'cash')) ...[
                        const SizedBox(height: 10),
                        const Divider(height: 1),
                        const SizedBox(height: 8),
                        Row(
                          children: [
                            if (w.prizeImageUrl != null && w.prizeImageUrl!.isNotEmpty)
                              ClipRRect(
                                borderRadius: BorderRadius.circular(10),
                                child: Image.network(
                                  w.prizeImageUrl!,
                                  width: 52,
                                  height: 42,
                                  fit: BoxFit.cover,
                                  errorBuilder: (_, __, ___) => const SizedBox.shrink(),
                                ),
                              ),
                            if (w.prizeImageUrl != null && w.prizeImageUrl!.isNotEmpty)
                              const SizedBox(width: 10),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Row(
                                    children: [
                                      if (w.prizeType != null && w.prizeType != 'cash')
                                        Container(
                                          margin: const EdgeInsets.only(right: 6),
                                          padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                                          decoration: BoxDecoration(
                                            color: NyvoraColors.accent.withValues(alpha: 0.18),
                                            borderRadius: BorderRadius.circular(5),
                                          ),
                                          child: Text(
                                            w.prizeType!.toUpperCase(),
                                            style: const TextStyle(
                                              fontSize: 9,
                                              fontWeight: FontWeight.w800,
                                              color: NyvoraColors.accent,
                                            ),
                                          ),
                                        ),
                                      Expanded(
                                        child: Text(
                                          w.prizeTitle ?? w.cardTitle ?? 'Featured Prize',
                                          maxLines: 1,
                                          overflow: TextOverflow.ellipsis,
                                          style: const TextStyle(
                                            fontSize: 12,
                                            fontWeight: FontWeight.w700,
                                            color: NyvoraColors.accent,
                                          ),
                                        ),
                                      ),
                                    ],
                                  ),
                                  if (w.prizeSpec != null)
                                    Text(
                                      [
                                        if (w.prizeSpec!.year != null) '${w.prizeSpec!.year}',
                                        w.prizeSpec!.brand,
                                        w.prizeSpec!.model,
                                        w.prizeSpec!.color,
                                        w.prizeSpec!.condition,
                                      ].where((s) => s != null && s.isNotEmpty).join(' · '),
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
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
                      ],
                      if (w.awards.isNotEmpty) ...[
                        const SizedBox(height: 10),
                        const Divider(height: 1),
                        const SizedBox(height: 8),
                        ...w.awards.map(
                          (a) => Padding(
                            padding: const EdgeInsets.only(bottom: 4),
                            child: Row(
                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                              children: [
                                Expanded(
                                  child: Text(
                                    '#${a.rank} ${a.winnerUsername} (Slot #${a.winningNumber})',
                                    style: const TextStyle(fontSize: 12),
                                  ),
                                ),
                                Text(
                                  a.prizeType == 'vehicle'
                                      ? '${a.vehicleModel ?? '2013 Lexus RX 350'} (${a.claimStatus})'
                                      : (a.cashDisplay?.formatted ?? ''),
                                  style: const TextStyle(
                                    fontSize: 12,
                                    fontWeight: FontWeight.w700,
                                    color: NyvoraColors.accent,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                      ],
                    ],
                  ),
                );
              },
            );
          },
          loading: () => const Center(child: CircularProgressIndicator()),
          error: (err, _) => ErrorStateView(
            message: err.toString(),
            onRetry: () => ref.invalidate(winnersProvider),
          ),
        ),
      ),
    );
  }
}
