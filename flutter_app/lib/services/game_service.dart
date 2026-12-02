import '../core/network/fd53_api_client.dart';
import '../models/card_model.dart';
import '../models/config_model.dart';
import '../models/notification_model.dart';

class PurchaseResult {
  PurchaseResult({
    this.card,
    required this.roundTriggered,
    this.requiresConfirmation = false,
    this.status = 'settled',
    this.paymentIntent,
    this.winnerUsername,
    this.winningSlot,
    this.winningSymbol,
    this.awards = const [],
  });

  final NyvoraCardModel? card;
  final bool roundTriggered;
  final bool requiresConfirmation;
  final String status;
  final PaymentIntentModel? paymentIntent;
  final String? winnerUsername;
  final int? winningSlot;
  final String? winningSymbol;
  final List<PrizeAwardModel> awards;
}

class GameService {
  GameService({required Fd53ApiClient apiClient}) : _api = apiClient;

  final Fd53ApiClient _api;

  Future<PlatformConfigModel> fetchConfig({bool refreshFx = false}) async {
    final data = await _api.get<Map<String, dynamic>>(
      '/config',
      queryParameters: {
        if (refreshFx) 'refreshFx': '1',
      },
    );
    return PlatformConfigModel.fromJson(data);
  }

  Future<UserComplianceModel> updatePreferences({
    String? countryCode,
    String? currencyCode,
    bool? ageVerified,
    bool? complianceAccepted,
    String? kycFullName,
  }) async {
    final data = await _api.patch<Map<String, dynamic>>(
      '/preferences',
      data: {
        if (countryCode != null) 'countryCode': countryCode,
        if (currencyCode != null) 'currencyCode': currencyCode,
        if (ageVerified != null) 'ageVerified': ageVerified,
        if (complianceAccepted != null) 'complianceAccepted': complianceAccepted,
        if (kycFullName != null && kycFullName.trim().isNotEmpty)
          'kycFullName': kycFullName.trim(),
      },
    );
    return UserComplianceModel.fromJson(
      (data['preferences'] as Map<String, dynamic>?) ?? const {},
    );
  }

  Future<List<NyvoraCardModel>> fetchCards({String? status}) async {
    final data = await _api.get<Map<String, dynamic>>(
      '/cards',
      queryParameters: {
        if (status != null && status.isNotEmpty) 'status': status,
      },
    );
    final list = data['cards'] as List<dynamic>? ?? const [];
    return list
        .map((e) => NyvoraCardModel.fromJson(e as Map<String, dynamic>))
        .toList();
  }

  Future<NyvoraCardModel> fetchCardDetail(String cardId) async {
    final data = await _api.get<Map<String, dynamic>>('/cards/$cardId');
    return NyvoraCardModel.fromJson(data['card'] as Map<String, dynamic>);
  }

  Future<MegaNumberPageModel> fetchCardNumbers({
    required String cardId,
    int page = 1,
    int pageSize = 100,
    String search = '',
    String filter = 'all',
  }) async {
    final data = await _api.get<Map<String, dynamic>>(
      '/cards/$cardId/numbers',
      queryParameters: {
        'page': page,
        'pageSize': pageSize,
        if (search.trim().isNotEmpty) 'search': search.trim(),
        'filter': filter,
      },
    );
    return MegaNumberPageModel.fromJson(data);
  }

  Future<NyvoraCardModel> createCard({
    required String title,
    required double entryPriceNgn,
    int? cardNumber,
    String? emoji,
    int? totalSlots,
    int? winnersCount,
    List<double>? prizeAmountsNgn,
  }) async {
    final data = await _api.post<Map<String, dynamic>>(
      '/cards',
      data: {
        'title': title.trim(),
        'entryPriceNgn': entryPriceNgn,
        if (cardNumber != null) 'cardNumber': cardNumber,
        if (emoji != null && emoji.isNotEmpty) 'emoji': emoji.trim(),
        if (totalSlots != null) 'totalSlots': totalSlots,
        if (winnersCount != null) 'winnersCount': winnersCount,
        if (prizeAmountsNgn != null && prizeAmountsNgn.isNotEmpty)
          'prizeAmountsNgn': prizeAmountsNgn,
      },
    );
    return NyvoraCardModel.fromJson(data['card'] as Map<String, dynamic>);
  }

  Future<void> watchCard(String cardId) async {
    await _api.post<dynamic>('/cards/$cardId/watch');
  }

  Future<CheckoutQuoteModel> reserveAndLockQuote({
    required String cardId,
    required List<int> slotNumbers,
    String paymentProvider = 'wallet',
    String? countryCode,
    String? currencyCode,
  }) async {
    final data = await _api.post<Map<String, dynamic>>(
      '/cards/$cardId/reserve',
      data: {
        'slotNumbers': slotNumbers,
        'paymentProvider': paymentProvider,
        if (countryCode != null) 'countryCode': countryCode,
        if (currencyCode != null) 'currencyCode': currencyCode,
      },
    );
    return CheckoutQuoteModel.fromJson(data['quote'] as Map<String, dynamic>);
  }

  Future<CheckoutQuoteModel> lockCheckoutQuote({
    required String cardId,
    required List<int> slotNumbers,
    String paymentProvider = 'wallet',
    String? countryCode,
    String? currencyCode,
  }) {
    return reserveAndLockQuote(
      cardId: cardId,
      slotNumbers: slotNumbers,
      paymentProvider: paymentProvider,
      countryCode: countryCode,
      currencyCode: currencyCode,
    );
  }

  Future<void> releaseReservations({
    required String cardId,
    String? quoteId,
    List<int>? slotNumbers,
    String reason = 'user_cancelled',
  }) async {
    await _api.post<dynamic>(
      '/cards/$cardId/reservations/release',
      data: {
        if (quoteId != null && quoteId.isNotEmpty) 'quoteId': quoteId,
        if (slotNumbers != null && slotNumbers.isNotEmpty) 'slotNumbers': slotNumbers,
        'reason': reason,
      },
    );
  }

  Future<PurchaseResult> purchaseSlots({
    required String cardId,
    required List<int> slotNumbers,
    String? quoteId,
    String paymentProvider = 'wallet',
    String? countryCode,
    String? currencyCode,
    String? idempotencyKey,
  }) async {
    final data = await _api.post<Map<String, dynamic>>(
      '/cards/$cardId/purchase',
      data: {
        'slotNumbers': slotNumbers,
        if (quoteId != null && quoteId.isNotEmpty) 'quoteId': quoteId,
        'paymentProvider': paymentProvider,
        if (countryCode != null) 'countryCode': countryCode,
        if (currencyCode != null) 'currencyCode': currencyCode,
        if (idempotencyKey != null && idempotencyKey.isNotEmpty)
          'idempotencyKey': idempotencyKey,
      },
    );
    if (data['requiresConfirmation'] == true && data['paymentIntent'] is Map<String, dynamic>) {
      return PurchaseResult(
        roundTriggered: false,
        requiresConfirmation: true,
        status: (data['status'] ?? 'pending').toString(),
        paymentIntent: PaymentIntentModel.fromJson(data['paymentIntent'] as Map<String, dynamic>),
      );
    }
    final drawResult = data['drawResult'] as Map<String, dynamic>?;
    final rawAwards = (drawResult?['awards'] as List<dynamic>?) ?? const [];
    return PurchaseResult(
      card: data['card'] is Map<String, dynamic>
          ? NyvoraCardModel.fromJson(data['card'] as Map<String, dynamic>)
          : null,
      roundTriggered: data['roundTriggered'] as bool? ?? false,
      status: (data['status'] ?? 'settled').toString(),
      winnerUsername: data['winnerUsername']?.toString(),
      winningSlot: (data['winningNumber'] as num? ?? data['winningSlot'] as num?)?.toInt(),
      winningSymbol: data['winningSymbol']?.toString(),
      awards: rawAwards
          .map((e) => PrizeAwardModel.fromJson(e as Map<String, dynamic>))
          .toList(),
    );
  }

  Future<PurchaseResult> confirmPaymentIntent({
    required String intentId,
    String outcome = 'confirm',
  }) async {
    final data = await _api.post<Map<String, dynamic>>(
      '/payments/intents/$intentId/confirm',
      data: {'outcome': outcome},
    );
    if (data['pending'] == true ||
        data['status']?.toString() == 'pending') {
      return PurchaseResult(
        roundTriggered: false,
        requiresConfirmation: true,
        status: 'pending',
      );
    }
    if (outcome != 'confirm') {
      return PurchaseResult(
        roundTriggered: false,
        status: (data['status'] ?? 'cancelled').toString(),
      );
    }
    final drawResult = data['drawResult'] as Map<String, dynamic>?;
    final rawAwards = (drawResult?['awards'] as List<dynamic>?) ?? const [];
    return PurchaseResult(
      card: data['card'] is Map<String, dynamic>
          ? NyvoraCardModel.fromJson(data['card'] as Map<String, dynamic>)
          : null,
      roundTriggered: data['roundTriggered'] as bool? ?? false,
      status: 'settled',
      winnerUsername: data['winnerUsername']?.toString(),
      winningSlot: (data['winningNumber'] as num? ?? data['winningSlot'] as num?)?.toInt(),
      winningSymbol: data['winningSymbol']?.toString(),
      awards: rawAwards
          .map((e) => PrizeAwardModel.fromJson(e as Map<String, dynamic>))
          .toList(),
    );
  }

  Future<List<WinnerModel>> fetchWinners() async {
    final data = await _api.get<Map<String, dynamic>>('/winners');
    final list = data['winners'] as List<dynamic>? ?? const [];
    return list
        .map((e) => WinnerModel.fromJson(e as Map<String, dynamic>))
        .toList();
  }
}
