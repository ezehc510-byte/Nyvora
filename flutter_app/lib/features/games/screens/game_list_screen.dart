import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../core/theme/nyvora_theme.dart';
import '../../../core/widgets/country_currency_sheet.dart';
import '../../../core/widgets/nyvora_card_tile.dart';
import '../../../core/widgets/state_views.dart';
import '../../../state/app_providers.dart';

class GameListScreen extends ConsumerStatefulWidget {
  const GameListScreen({super.key});

  @override
  ConsumerState<GameListScreen> createState() => _GameListScreenState();
}

class _GameListScreenState extends ConsumerState<GameListScreen> {
  String _filter = 'all';

  @override
  Widget build(BuildContext context) {
    final cardsAsync = ref.watch(cardsProvider);
    final cfg = ref.watch(configProvider).valueOrNull;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Card Arena'),
        actions: [
          TextButton.icon(
            onPressed: () => showCountryCurrencyPicker(context, ref),
            icon: Text(cfg?.activeCountryOption.flag ?? '🌍'),
            label: Text(cfg?.activeCurrency ?? 'NGN'),
          ),
        ],
      ),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
            child: SegmentedButton<String>(
              segments: const [
                ButtonSegment(value: 'all', label: Text('All')),
                ButtonSegment(value: 'open', label: Text('Open')),
                ButtonSegment(value: 'opening', label: Text('Opening')),
              ],
              selected: {_filter},
              onSelectionChanged: (s) => setState(() => _filter = s.first),
              style: ButtonStyle(
                backgroundColor: WidgetStateProperty.resolveWith((states) {
                  if (states.contains(WidgetState.selected)) {
                    return NyvoraColors.accent;
                  }
                  return NyvoraColors.surface;
                }),
                foregroundColor: WidgetStateProperty.resolveWith((states) {
                  if (states.contains(WidgetState.selected)) {
                    return NyvoraColors.background;
                  }
                  return NyvoraColors.textSecondary;
                }),
              ),
            ),
          ),
          Expanded(
            child: cardsAsync.when(
              data: (cards) {
                final filtered = _filter == 'all'
                    ? cards
                    : cards.where((c) => c.status == _filter || (_filter == 'open' && c.status == 'active_round')).toList();
                if (filtered.isEmpty) {
                  return const EmptyStateView(
                    icon: Icons.search_off_rounded,
                    title: 'No matching cards',
                    subtitle: 'Switch filters or check back shortly.',
                  );
                }
                return GridView.builder(
                  padding: const EdgeInsets.all(16),
                  gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                    crossAxisCount: 2,
                    mainAxisSpacing: 12,
                    crossAxisSpacing: 12,
                    childAspectRatio: 0.72,
                  ),
                  itemCount: filtered.length,
                  itemBuilder: (_, idx) {
                    final card = filtered[idx];
                    return NyvoraCardTile(
                      card: card,
                      onTap: () => context.push('/cards/${card.id}/chat'),
                      onInspect: () => context.push('/cards/${card.id}'),
                    );
                  },
                );
              },
              loading: () => const Center(child: CircularProgressIndicator()),
              error: (err, _) => ErrorStateView(
                message: err.toString(),
                onRetry: () => ref.invalidate(cardsProvider),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
