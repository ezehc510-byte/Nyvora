import 'package:equatable/equatable.dart';
import 'config_model.dart';

class WalletTransactionModel extends Equatable {
  const WalletTransactionModel({
    required this.id,
    required this.type,
    this.entryType,
    required this.amount,
    required this.canonicalCurrency,
    required this.canonicalAmountNgn,
    required this.displayCurrency,
    required this.formattedAmount,
    this.originalCurrency,
    this.originalAmount,
    this.fxRate,
    required this.status,
    this.isLegacyUsd = false,
    required this.description,
    required this.createdAt,
  });

  final String id;
  final String type; // 'deposit' | 'withdraw' | 'purchase' | 'payout'
  final String? entryType;
  final double amount;
  final String canonicalCurrency; // 'NGN' | 'USD'
  final double canonicalAmountNgn;
  final String displayCurrency;
  final String formattedAmount;
  final String? originalCurrency;
  final double? originalAmount;
  final double? fxRate;
  final String status; // 'completed' | 'pending' | 'failed'
  final bool isLegacyUsd;
  final String description;
  final DateTime createdAt;

  bool get isCredit =>
      type == 'deposit' ||
      type == 'payout' ||
      type == 'withdraw_reversal' ||
      type == 'refund' ||
      entryType == 'fx_migration_credit';

  factory WalletTransactionModel.fromJson(Map<String, dynamic> json) {
    final amt = (json['amount'] as num? ?? 0).toDouble();
    final dispCur = (json['displayCurrency'] ?? 'NGN').toString();
    return WalletTransactionModel(
      id: json['id'].toString(),
      type: (json['type'] ?? '').toString(),
      entryType: json['entryType']?.toString(),
      amount: amt,
      canonicalCurrency: (json['canonicalCurrency'] ?? 'NGN').toString(),
      canonicalAmountNgn: (json['canonicalAmountNgn'] as num? ?? 0).toDouble(),
      displayCurrency: dispCur,
      formattedAmount: (json['formattedAmount'] ?? '$dispCur ${amt.toStringAsFixed(2)}').toString(),
      originalCurrency: json['originalCurrency']?.toString(),
      originalAmount: (json['originalAmount'] as num?)?.toDouble(),
      fxRate: (json['fxRate'] as num?)?.toDouble(),
      status: (json['status'] ?? 'completed').toString(),
      isLegacyUsd: json['isLegacyUsd'] as bool? ?? false,
      description: (json['description'] ?? '').toString(),
      createdAt: DateTime.tryParse(json['createdAt'].toString()) ?? DateTime.now(),
    );
  }

  @override
  List<Object?> get props => [
        id,
        type,
        amount,
        canonicalCurrency,
        displayCurrency,
        isLegacyUsd,
        status,
        description,
        createdAt,
      ];
}

class WalletSummaryModel extends Equatable {
  const WalletSummaryModel({
    required this.balance,
    required this.currency,
    required this.currencySymbol,
    required this.formattedBalance,
    required this.canonicalBalanceNgn,
    this.balanceDisplay,
    this.fxRate,
    this.fxProvider,
    this.fxFetchedAt,
    required this.transactions,
  });

  final double balance;
  final String currency;
  final String currencySymbol;
  final String formattedBalance;
  final double canonicalBalanceNgn;
  final MoneyDisplayModel? balanceDisplay;
  final double? fxRate;
  final String? fxProvider;
  final String? fxFetchedAt;
  final List<WalletTransactionModel> transactions;

  factory WalletSummaryModel.fromJson(Map<String, dynamic> json) {
    final txs = json['transactions'] as List<dynamic>? ?? const [];
    final bal = (json['balance'] as num? ?? 0).toDouble();
    final cur = (json['currency'] ?? 'NGN').toString();
    final sym = (json['currencySymbol'] ?? '₦').toString();
    return WalletSummaryModel(
      balance: bal,
      currency: cur,
      currencySymbol: sym,
      formattedBalance: (json['formattedBalance'] ?? '$sym${bal.toStringAsFixed(2)}').toString(),
      canonicalBalanceNgn: (json['canonicalBalanceNgn'] as num? ?? bal).toDouble(),
      balanceDisplay: json['balanceDisplay'] is Map<String, dynamic>
          ? MoneyDisplayModel.fromJson(json['balanceDisplay'] as Map<String, dynamic>)
          : null,
      fxRate: (json['fxRate'] as num?)?.toDouble(),
      fxProvider: json['fxProvider']?.toString(),
      fxFetchedAt: json['fxFetchedAt']?.toString(),
      transactions: txs
          .map((e) => WalletTransactionModel.fromJson(e as Map<String, dynamic>))
          .toList(),
    );
  }

  @override
  List<Object?> get props => [balance, currency, formattedBalance, canonicalBalanceNgn, transactions];
}
