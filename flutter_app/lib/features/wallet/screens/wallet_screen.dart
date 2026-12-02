import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import '../../../core/theme/nyvora_theme.dart';
import '../../../core/widgets/country_currency_sheet.dart';
import '../../../core/widgets/state_views.dart';
import '../../../state/app_providers.dart';

class WalletScreen extends ConsumerWidget {
  const WalletScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final walletAsync = ref.watch(walletProvider);

    return Scaffold(
      appBar: AppBar(
        title: const Text('Global Wallet'),
        actions: [
          IconButton(
            tooltip: 'Change Currency',
            onPressed: () => showCountryCurrencyPicker(context, ref),
            icon: const Icon(Icons.currency_exchange_rounded),
          ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: () async => ref.invalidate(walletProvider),
        child: walletAsync.when(
          data: (wallet) => ListView(
            padding: const EdgeInsets.all(16),
            children: [
              Container(
                padding: const EdgeInsets.all(22),
                decoration: BoxDecoration(
                  color: NyvoraColors.surface,
                  borderRadius: BorderRadius.circular(22),
                  border: Border.all(color: NyvoraColors.border),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Total Balance (${wallet.currency})',
                      style: const TextStyle(color: NyvoraColors.textSecondary),
                    ),
                    const SizedBox(height: 8),
                    Text(
                      wallet.formattedBalance,
                      style: const TextStyle(
                        fontSize: 30,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      'Canonical NGN Balance: ₦${wallet.canonicalBalanceNgn.toStringAsFixed(2)}${wallet.fxProvider != null ? ' · FX: ${wallet.fxProvider}' : ''}',
                      style: const TextStyle(
                        fontSize: 11,
                        color: NyvoraColors.textMuted,
                      ),
                    ),
                    const SizedBox(height: 20),
                    Row(
                      children: [
                        Expanded(
                          child: ElevatedButton(
                            onPressed: () => context.push('/wallet/deposit'),
                            child: const Text('Deposit'),
                          ),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: OutlinedButton(
                            onPressed: () => context.push('/wallet/withdraw'),
                            style: OutlinedButton.styleFrom(
                              minimumSize: const Size(double.infinity, 52),
                              side: const BorderSide(color: NyvoraColors.border),
                              shape: RoundedRectangleBorder(
                                borderRadius: BorderRadius.circular(14),
                              ),
                            ),
                            child: const Text('Withdraw'),
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 24),
              Text(
                'Transaction History',
                style: Theme.of(context).textTheme.titleMedium,
              ),
              const SizedBox(height: 12),
              if (wallet.transactions.isEmpty)
                const Padding(
                  padding: EdgeInsets.only(top: 40),
                  child: EmptyStateView(
                    icon: Icons.receipt_long_outlined,
                    title: 'No transactions yet',
                    subtitle: 'Deposits, slot purchases, and payouts appear here.',
                  ),
                )
              else
                ...wallet.transactions.map((tx) {
                  final sign = tx.isCredit ? '+' : '-';
                  final color = tx.isLegacyUsd
                      ? NyvoraColors.textSecondary
                      : tx.isCredit
                          ? NyvoraColors.success
                          : NyvoraColors.textPrimary;
                  return ListTile(
                    contentPadding: const EdgeInsets.symmetric(vertical: 4),
                    leading: CircleAvatar(
                      backgroundColor: NyvoraColors.surfaceElevated,
                      child: Icon(
                        tx.isCredit
                            ? Icons.arrow_downward_rounded
                            : Icons.arrow_upward_rounded,
                        color: color,
                        size: 18,
                      ),
                    ),
                    title: Row(
                      children: [
                        Expanded(child: Text(tx.description)),
                        if (tx.isLegacyUsd)
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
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
                    subtitle: Text(
                      '${tx.type.toUpperCase()} · ${DateFormat.MMMd().add_jm().format(tx.createdAt)}',
                      style: const TextStyle(
                        fontSize: 12,
                        color: NyvoraColors.textMuted,
                      ),
                    ),
                    trailing: Text(
                      '$sign${tx.formattedAmount}',
                      style: TextStyle(
                        color: color,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  );
                }),
            ],
          ),
          loading: () => const Center(child: CircularProgressIndicator()),
          error: (err, _) => ErrorStateView(
            message: err.toString(),
            onRetry: () => ref.invalidate(walletProvider),
          ),
        ),
      ),
    );
  }
}
