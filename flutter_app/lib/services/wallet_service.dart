import '../core/network/fd53_api_client.dart';
import '../models/config_model.dart';
import '../models/wallet_model.dart';

class DepositResult {
  DepositResult({
    this.wallet,
    this.requiresConfirmation = false,
    this.depositIntent,
  });

  final WalletSummaryModel? wallet;
  final bool requiresConfirmation;
  final PaymentIntentModel? depositIntent;
}

class WithdrawResult {
  WithdrawResult({
    this.wallet,
    this.requiresConfirmation = false,
    this.withdrawIntent,
  });

  final WalletSummaryModel? wallet;
  final bool requiresConfirmation;
  final PaymentIntentModel? withdrawIntent;
}

class WalletService {
  WalletService({required Fd53ApiClient apiClient}) : _api = apiClient;

  final Fd53ApiClient _api;

  Future<WalletSummaryModel> fetchWallet() async {
    final data = await _api.get<Map<String, dynamic>>('/wallet');
    return WalletSummaryModel.fromJson(data);
  }

  Future<DepositResult> deposit({
    required double amount,
    required String currency,
    required String method,
    String? countryCode,
    String? idempotencyKey,
  }) async {
    final data = await _api.post<Map<String, dynamic>>(
      '/wallet/deposit',
      data: {
        'amount': amount,
        'currency': currency,
        'method': method,
        if (countryCode != null) 'countryCode': countryCode,
        if (idempotencyKey != null && idempotencyKey.isNotEmpty)
          'idempotencyKey': idempotencyKey,
      },
    );
    if (data['requiresConfirmation'] == true &&
        data['depositIntent'] is Map<String, dynamic>) {
      return DepositResult(
        requiresConfirmation: true,
        depositIntent: PaymentIntentModel.fromJson(
          data['depositIntent'] as Map<String, dynamic>,
        ),
      );
    }
    return DepositResult(
      wallet: WalletSummaryModel.fromJson(data),
    );
  }

  Future<WalletSummaryModel?> confirmPaymentIntent({
    required String intentId,
    String outcome = 'confirm',
  }) async {
    final data = await _api.post<Map<String, dynamic>>(
      '/payments/intents/$intentId/confirm',
      data: {'outcome': outcome},
    );
    if (data['pending'] == true ||
        data['status']?.toString() == 'pending') {
      return null;
    }
    if (outcome != 'confirm') {
      if (data['balance'] != null) {
        return WalletSummaryModel.fromJson(data);
      }
      return null;
    }
    return WalletSummaryModel.fromJson(data);
  }

  Future<WalletSummaryModel?> confirmDepositIntent({
    required String intentId,
    String outcome = 'confirm',
  }) {
    return confirmPaymentIntent(intentId: intentId, outcome: outcome);
  }

  Future<WithdrawResult> withdraw({
    required double amount,
    required String currency,
    required String destination,
    String method = 'afriex',
    String? countryCode,
    String? idempotencyKey,
  }) async {
    final data = await _api.post<Map<String, dynamic>>(
      '/wallet/withdraw',
      data: {
        'amount': amount,
        'currency': currency,
        'method': method,
        'destination': destination.trim(),
        if (countryCode != null) 'countryCode': countryCode,
        if (idempotencyKey != null && idempotencyKey.isNotEmpty)
          'idempotencyKey': idempotencyKey,
      },
    );
    if (data['requiresConfirmation'] == true &&
        data['withdrawIntent'] is Map<String, dynamic>) {
      return WithdrawResult(
        requiresConfirmation: true,
        withdrawIntent: PaymentIntentModel.fromJson(
          data['withdrawIntent'] as Map<String, dynamic>,
        ),
        wallet: data['balance'] != null ? WalletSummaryModel.fromJson(data) : null,
      );
    }
    return WithdrawResult(
      wallet: WalletSummaryModel.fromJson(data),
    );
  }
}
