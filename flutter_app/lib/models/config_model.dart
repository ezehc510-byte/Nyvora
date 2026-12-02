import 'package:equatable/equatable.dart';
import 'card_model.dart';

class MoneyDisplayModel extends Equatable {
  const MoneyDisplayModel({
    required this.canonicalCurrency,
    required this.canonicalAmount,
    required this.displayCurrency,
    required this.displayAmount,
    required this.currencySymbol,
    required this.formatted,
    required this.formattedCanonical,
    required this.fxRate,
    required this.fxProvider,
    required this.fxFetchedAt,
  });

  final String canonicalCurrency;
  final double canonicalAmount;
  final String displayCurrency;
  final double displayAmount;
  final String currencySymbol;
  final String formatted;
  final String formattedCanonical;
  final double fxRate;
  final String fxProvider;
  final String fxFetchedAt;

  factory MoneyDisplayModel.fromJson(Map<String, dynamic> json) {
    final canonical = (json['canonicalAmount'] as num? ?? 0).toDouble();
    final display = (json['displayAmount'] as num? ?? canonical).toDouble();
    final cur = (json['displayCurrency'] ?? 'NGN').toString();
    final sym = (json['currencySymbol'] ?? '₦').toString();
    return MoneyDisplayModel(
      canonicalCurrency: (json['canonicalCurrency'] ?? 'NGN').toString(),
      canonicalAmount: canonical,
      displayCurrency: cur,
      displayAmount: display,
      currencySymbol: sym,
      formatted: (json['formatted'] ?? '$sym${display.toStringAsFixed(2)}').toString(),
      formattedCanonical: (json['formattedCanonical'] ?? '₦${canonical.toStringAsFixed(0)}').toString(),
      fxRate: (json['fxRate'] as num? ?? 1).toDouble(),
      fxProvider: (json['fxProvider'] ?? 'backend_fx').toString(),
      fxFetchedAt: (json['fxFetchedAt'] ?? '').toString(),
    );
  }

  @override
  List<Object?> get props => [
        canonicalCurrency,
        canonicalAmount,
        displayCurrency,
        displayAmount,
        formatted,
      ];
}

class CountryCurrencyOption extends Equatable {
  const CountryCurrencyOption({
    required this.countryCode,
    required this.countryName,
    required this.currencyCode,
    required this.currencySymbol,
    required this.locale,
    required this.decimals,
    required this.flag,
    required this.regulatoryBody,
    required this.complianceNote,
    this.fxRateFromNgn,
    this.fxAvailable = true,
    required this.realMoneyEnabled,
    required this.complianceStatus,
    required this.minAge,
    this.kycThresholdNgn,
  });

  final String countryCode;
  final String countryName;
  final String currencyCode;
  final String currencySymbol;
  final String locale;
  final int decimals;
  final String flag;
  final String regulatoryBody;
  final String complianceNote;
  final double? fxRateFromNgn;
  final bool fxAvailable;
  final bool realMoneyEnabled;
  final String complianceStatus;
  final int minAge;
  final double? kycThresholdNgn;

  String get normalizedComplianceStatus {
    final raw = complianceStatus.toLowerCase();
    if (raw == 'confirmed' || raw == 'real_money_enabled') return 'real_money_enabled';
    if (raw == 'unsupported') return 'unsupported';
    if (raw == 'restricted' || raw == 'blocked') return 'blocked';
    if (raw == 'watch_only') return 'watch_only';
    return 'compliance_pending';
  }

  factory CountryCurrencyOption.fromJson(Map<String, dynamic> json) {
    final status = (json['complianceStatus'] ?? 'unsupported').toString();
    final enabled = json['realMoneyEnabled'] as bool? ??
        (status == 'real_money_enabled' || status == 'confirmed');
    final cc = (json['countryCode'] ?? '').toString();
    return CountryCurrencyOption(
      countryCode: cc,
      countryName: (json['countryName'] ?? cc).toString(),
      currencyCode: (json['currencyCode'] ?? 'USD').toString(),
      currencySymbol: (json['currencySymbol'] ?? '₦').toString(),
      locale: (json['locale'] ?? 'en-US').toString(),
      decimals: (json['decimals'] as num? ?? 2).toInt(),
      flag: (json['flag'] ?? '🌍').toString(),
      regulatoryBody: (json['regulatoryBody'] ?? 'Local Regulator').toString(),
      complianceNote: (json['complianceNote'] ?? '').toString(),
      fxRateFromNgn: (json['fxRateFromNgn'] as num?)?.toDouble(),
      fxAvailable: json['fxAvailable'] as bool? ?? true,
      realMoneyEnabled: enabled,
      complianceStatus: status,
      minAge: (json['minAge'] as num? ?? 18).toInt(),
      kycThresholdNgn: (json['kycThresholdNgn'] as num?)?.toDouble(),
    );
  }

  @override
  List<Object?> get props => [countryCode, currencyCode, realMoneyEnabled, complianceStatus];
}

class SupportedCurrencyOptionModel extends Equatable {
  const SupportedCurrencyOptionModel({
    required this.currencyCode,
    required this.currencySymbol,
    required this.decimals,
    required this.fxRateFromNgn,
    this.sampleCountries = const [],
  });

  final String currencyCode;
  final String currencySymbol;
  final int decimals;
  final double fxRateFromNgn;
  final List<String> sampleCountries;

  factory SupportedCurrencyOptionModel.fromJson(Map<String, dynamic> json) {
    final samples = json['sampleCountries'] as List<dynamic>? ?? const [];
    return SupportedCurrencyOptionModel(
      currencyCode: (json['currencyCode'] ?? 'NGN').toString(),
      currencySymbol: (json['currencySymbol'] ?? '').toString(),
      decimals: (json['decimals'] as num? ?? 2).toInt(),
      fxRateFromNgn: (json['fxRateFromNgn'] as num? ?? 1).toDouble(),
      sampleCountries: samples.map((e) => e.toString()).toList(),
    );
  }

  @override
  List<Object?> get props => [currencyCode, fxRateFromNgn];
}

class CountryRuleModel extends Equatable {
  const CountryRuleModel({
    required this.countryCode,
    required this.realMoneyEnabled,
    required this.complianceStatus,
    required this.minAge,
    required this.kycThresholdNgn,
    required this.regulatoryBody,
    required this.complianceNote,
  });

  final String countryCode;
  final bool realMoneyEnabled;
  final String complianceStatus;
  final int minAge;
  final double kycThresholdNgn;
  final String regulatoryBody;
  final String complianceNote;

  String get normalizedComplianceStatus {
    final raw = complianceStatus.toLowerCase();
    if (raw == 'confirmed' || raw == 'real_money_enabled') return 'real_money_enabled';
    if (raw == 'unsupported') return 'unsupported';
    if (raw == 'restricted' || raw == 'blocked') return 'blocked';
    if (raw == 'watch_only') return 'watch_only';
    return 'compliance_pending';
  }

  factory CountryRuleModel.fromJson(Map<String, dynamic> json) {
    final status = (json['complianceStatus'] ?? 'unsupported').toString();
    final enabled = json['realMoneyEnabled'] as bool? ??
        (status == 'real_money_enabled' || status == 'confirmed');
    return CountryRuleModel(
      countryCode: (json['countryCode'] ?? '').toString(),
      realMoneyEnabled: enabled,
      complianceStatus: status,
      minAge: (json['minAge'] as num? ?? 18).toInt(),
      kycThresholdNgn: (json['kycThresholdNgn'] as num? ?? 250000).toDouble(),
      regulatoryBody: (json['regulatoryBody'] ?? 'Local Regulator').toString(),
      complianceNote: (json['complianceNote'] ?? '').toString(),
    );
  }

  @override
  List<Object?> get props => [countryCode, realMoneyEnabled, complianceStatus, minAge];
}

class LexusPrizeModel extends Equatable {
  const LexusPrizeModel({
    required this.variant,
    required this.condition,
    required this.estimatedMileage,
    required this.inspectionStatus,
    required this.vin,
    required this.marketValueNgn,
    required this.estimatedLocalValue,
    required this.exteriorImageUrl,
    required this.interiorImageUrl,
    required this.informationalNotice,
  });

  final String variant;
  final String condition;
  final String estimatedMileage;
  final String inspectionStatus;
  final String vin;
  final double marketValueNgn;
  final MoneyDisplayModel estimatedLocalValue;
  final String exteriorImageUrl;
  final String interiorImageUrl;
  final String informationalNotice;

  factory LexusPrizeModel.fromJson(Map<String, dynamic> json) {
    return LexusPrizeModel(
      variant: (json['variant'] ?? '2013 Lexus RX 350').toString(),
      condition: (json['condition'] ?? 'Foreign-used (Tokunbo), professionally inspected before delivery').toString(),
      estimatedMileage: (json['estimatedMileage'] ?? '82,000 km').toString(),
      inspectionStatus: (json['inspectionStatus'] ?? 'Pending Pre-Delivery Multi-Point Inspection').toString(),
      vin: (json['vin'] ?? '2T2ZK1BA7DC-PENDING').toString(),
      marketValueNgn: (json['marketValueNgn'] as num? ?? 0).toDouble(),
      estimatedLocalValue: MoneyDisplayModel.fromJson(
        (json['estimatedLocalValue'] as Map<String, dynamic>?) ?? const {},
      ),
      exteriorImageUrl: (json['exteriorImageUrl'] ?? '').toString(),
      interiorImageUrl: (json['interiorImageUrl'] ?? '').toString(),
      informationalNotice: (json['informationalNotice'] ??
              'Estimated local-currency value is for informational guidance only. The 3rd prize awarded is the actual 2013 Lexus RX 350 vehicle.')
          .toString(),
    );
  }

  @override
  List<Object?> get props => [variant, condition, estimatedMileage, inspectionStatus, vin, marketValueNgn];
}

class PaymentProviderModel extends Equatable {
  const PaymentProviderModel({
    required this.id,
    required this.name,
    required this.subtitle,
    required this.supportedCurrencies,
    required this.supportsDeposits,
    required this.supportsDirectCheckout,
    required this.supportsWithdrawals,
    required this.configured,
    required this.settlementMode,
  });

  final String id;
  final String name;
  final String subtitle;
  final List<String> supportedCurrencies;
  final bool supportsDeposits;
  final bool supportsDirectCheckout;
  final bool supportsWithdrawals;
  final bool configured;
  final String settlementMode;

  factory PaymentProviderModel.fromJson(Map<String, dynamic> json) {
    final cur = json['supportedCurrencies'] as List<dynamic>? ?? const [];
    return PaymentProviderModel(
      id: (json['id'] ?? 'wallet').toString(),
      name: (json['name'] ?? 'Nyvora Wallet').toString(),
      subtitle: (json['subtitle'] ?? '').toString(),
      supportedCurrencies: cur.map((e) => e.toString()).toList(),
      supportsDeposits: json['supportsDeposits'] as bool? ?? true,
      supportsDirectCheckout: json['supportsDirectCheckout'] as bool? ?? true,
      supportsWithdrawals: json['supportsWithdrawals'] as bool? ?? true,
      configured: json['configured'] as bool? ?? true,
      settlementMode: (json['settlementMode'] ?? 'instant_internal').toString(),
    );
  }

  @override
  List<Object?> get props => [id, name, configured];
}

class UserComplianceModel extends Equatable {
  const UserComplianceModel({
    required this.ageVerified,
    this.ageConfirmedAt,
    required this.kycStatus,
    this.kycFullName,
    required this.complianceAccepted,
  });

  final bool ageVerified;
  final String? ageConfirmedAt;
  final String kycStatus;
  final String? kycFullName;
  final bool complianceAccepted;

  factory UserComplianceModel.fromJson(Map<String, dynamic> json) {
    return UserComplianceModel(
      ageVerified: json['ageVerified'] as bool? ?? false,
      ageConfirmedAt: json['ageConfirmedAt']?.toString(),
      kycStatus: (json['kycStatus'] ?? 'unverified').toString(),
      kycFullName: json['kycFullName']?.toString(),
      complianceAccepted: json['complianceAccepted'] as bool? ?? false,
    );
  }

  @override
  List<Object?> get props => [ageVerified, kycStatus, kycFullName, complianceAccepted];
}

class FxRateMetaModel extends Equatable {
  const FxRateMetaModel({
    required this.baseCurrency,
    required this.activeCurrency,
    this.requestedCurrency,
    this.fallbackApplied = false,
    this.fallbackReason,
    this.rateFromNgn,
    required this.provider,
    required this.fetchedAt,
    required this.expiresAt,
    required this.stale,
  });

  final String baseCurrency;
  final String activeCurrency;
  final String? requestedCurrency;
  final bool fallbackApplied;
  final String? fallbackReason;
  final double? rateFromNgn;
  final String provider;
  final String fetchedAt;
  final String expiresAt;
  final bool stale;

  factory FxRateMetaModel.fromJson(Map<String, dynamic> json) {
    return FxRateMetaModel(
      baseCurrency: (json['baseCurrency'] ?? 'NGN').toString(),
      activeCurrency: (json['activeCurrency'] ?? 'NGN').toString(),
      requestedCurrency: json['requestedCurrency']?.toString(),
      fallbackApplied: json['fallbackApplied'] as bool? ?? false,
      fallbackReason: json['fallbackReason']?.toString(),
      rateFromNgn: (json['rateFromNgn'] as num?)?.toDouble(),
      provider: (json['provider'] ?? 'open.er-api.com').toString(),
      fetchedAt: (json['fetchedAt'] ?? '').toString(),
      expiresAt: (json['expiresAt'] ?? '').toString(),
      stale: json['stale'] as bool? ?? false,
    );
  }

  @override
  List<Object?> get props => [baseCurrency, activeCurrency, fallbackApplied, rateFromNgn, provider, fetchedAt];
}

class PlatformConfigModel extends Equatable {
  const PlatformConfigModel({
    required this.canonicalBaseCurrency,
    required this.migrationCompleted,
    this.migratedAt,
    required this.commissionBps,
    required this.commissionPercent,
    this.reservationTimeoutSec = 600,
    this.maxReservationsPerUser = 20,
    this.defaultKycThresholdNgn = 500000,
    this.megaFirstPrizeNgn = 1000000000,
    this.megaSecondPrizeNgn = 30000000,
    required this.detectedCountry,
    required this.activeCountry,
    required this.activeCurrency,
    this.requestedCurrency,
    this.countryRule,
    required this.supportedCountries,
    this.supportedCurrencies = const [],
    this.countriesCount = 0,
    this.currenciesCount = 0,
    required this.fx,
    required this.lexusPrize,
    required this.paymentProviders,
    this.userCompliance,
  });

  final String canonicalBaseCurrency;
  final bool migrationCompleted;
  final String? migratedAt;
  final int commissionBps;
  final double commissionPercent;
  final int reservationTimeoutSec;
  final int maxReservationsPerUser;
  final double defaultKycThresholdNgn;
  final double megaFirstPrizeNgn;
  final double megaSecondPrizeNgn;
  final String detectedCountry;
  final String activeCountry;
  final String activeCurrency;
  final String? requestedCurrency;
  final CountryRuleModel? countryRule;
  final List<CountryCurrencyOption> supportedCountries;
  final List<SupportedCurrencyOptionModel> supportedCurrencies;
  final int countriesCount;
  final int currenciesCount;
  final FxRateMetaModel fx;
  final LexusPrizeModel lexusPrize;
  final List<PaymentProviderModel> paymentProviders;
  final UserComplianceModel? userCompliance;

  bool get realMoneyAllowed => countryRule?.realMoneyEnabled ?? activeCountryOption.realMoneyEnabled;

  CountryCurrencyOption get activeCountryOption {
    return supportedCountries.firstWhere(
      (c) => c.countryCode == activeCountry,
      orElse: () => CountryCurrencyOption(
        countryCode: activeCountry,
        countryName: activeCountry,
        currencyCode: activeCurrency,
        currencySymbol: activeCurrency == 'NGN' ? '₦' : activeCurrency,
        locale: 'en-US',
        decimals: 2,
        flag: '🌍',
        regulatoryBody: countryRule?.regulatoryBody ?? 'Local Regulator',
        complianceNote: countryRule?.complianceNote ?? '',
        realMoneyEnabled: countryRule?.realMoneyEnabled ?? false,
        complianceStatus: countryRule?.complianceStatus ?? 'unsupported',
        minAge: countryRule?.minAge ?? 18,
      ),
    );
  }

  PlatformConfigModel copyWith({
    String? activeCountry,
    String? activeCurrency,
    CountryRuleModel? countryRule,
    FxRateMetaModel? fx,
  }) {
    return PlatformConfigModel(
      canonicalBaseCurrency: canonicalBaseCurrency,
      migrationCompleted: migrationCompleted,
      migratedAt: migratedAt,
      commissionBps: commissionBps,
      commissionPercent: commissionPercent,
      reservationTimeoutSec: reservationTimeoutSec,
      maxReservationsPerUser: maxReservationsPerUser,
      defaultKycThresholdNgn: defaultKycThresholdNgn,
      megaFirstPrizeNgn: megaFirstPrizeNgn,
      megaSecondPrizeNgn: megaSecondPrizeNgn,
      detectedCountry: detectedCountry,
      activeCountry: activeCountry ?? this.activeCountry,
      activeCurrency: activeCurrency ?? this.activeCurrency,
      requestedCurrency: requestedCurrency,
      countryRule: countryRule ?? this.countryRule,
      supportedCountries: supportedCountries,
      supportedCurrencies: supportedCurrencies,
      countriesCount: countriesCount,
      currenciesCount: currenciesCount,
      fx: fx ?? this.fx,
      lexusPrize: lexusPrize,
      paymentProviders: paymentProviders,
      userCompliance: userCompliance,
    );
  }

  factory PlatformConfigModel.fromJson(Map<String, dynamic> json) {
    final countriesRaw = json['supportedCountries'] as List<dynamic>? ?? const [];
    final currenciesRaw = json['supportedCurrencies'] as List<dynamic>? ?? const [];
    final providersRaw = json['paymentProviders'] as List<dynamic>? ?? const [];
    return PlatformConfigModel(
      canonicalBaseCurrency: (json['canonicalBaseCurrency'] ?? 'NGN').toString(),
      migrationCompleted: json['migrationCompleted'] as bool? ?? false,
      migratedAt: json['migratedAt']?.toString(),
      commissionBps: (json['commissionBps'] as num? ?? 1000).toInt(),
      commissionPercent: (json['commissionPercent'] as num? ?? 10).toDouble(),
      reservationTimeoutSec: (json['reservationTimeoutSec'] as num? ?? 600).toInt(),
      maxReservationsPerUser: (json['maxReservationsPerUser'] as num? ?? 20).toInt(),
      defaultKycThresholdNgn: (json['defaultKycThresholdNgn'] as num? ?? 500000).toDouble(),
      megaFirstPrizeNgn: (json['megaFirstPrizeNgn'] as num? ?? 1000000000).toDouble(),
      megaSecondPrizeNgn: (json['megaSecondPrizeNgn'] as num? ?? 30000000).toDouble(),
      detectedCountry: (json['detectedCountry'] ?? 'NG').toString(),
      activeCountry: (json['activeCountry'] ?? 'NG').toString(),
      activeCurrency: (json['activeCurrency'] ?? 'NGN').toString(),
      requestedCurrency: json['requestedCurrency']?.toString(),
      countryRule: json['countryRule'] is Map<String, dynamic>
          ? CountryRuleModel.fromJson(json['countryRule'] as Map<String, dynamic>)
          : null,
      supportedCountries: countriesRaw
          .map((e) => CountryCurrencyOption.fromJson(e as Map<String, dynamic>))
          .toList(),
      supportedCurrencies: currenciesRaw
          .map((e) => SupportedCurrencyOptionModel.fromJson(e as Map<String, dynamic>))
          .toList(),
      countriesCount: (json['countriesCount'] as num? ?? countriesRaw.length).toInt(),
      currenciesCount: (json['currenciesCount'] as num? ?? currenciesRaw.length).toInt(),
      fx: FxRateMetaModel.fromJson((json['fx'] as Map<String, dynamic>?) ?? const {}),
      lexusPrize: LexusPrizeModel.fromJson(
        (json['lexusPrize'] as Map<String, dynamic>?) ?? const {},
      ),
      paymentProviders: providersRaw
          .map((e) => PaymentProviderModel.fromJson(e as Map<String, dynamic>))
          .toList(),
      userCompliance: json['userCompliance'] is Map<String, dynamic>
          ? UserComplianceModel.fromJson(json['userCompliance'] as Map<String, dynamic>)
          : null,
    );
  }

  @override
  List<Object?> get props => [
        canonicalBaseCurrency,
        commissionBps,
        reservationTimeoutSec,
        maxReservationsPerUser,
        megaFirstPrizeNgn,
        megaSecondPrizeNgn,
        activeCountry,
        activeCurrency,
        fx,
        userCompliance,
      ];
}

class CheckoutQuoteModel extends Equatable {
  const CheckoutQuoteModel({
    required this.quoteId,
    required this.cardId,
    required this.roundNumber,
    required this.slotNumbers,
    required this.canonicalGrossNgn,
    required this.commissionPercent,
    required this.displayCurrency,
    required this.fxRate,
    required this.fxProvider,
    required this.fxFetchedAt,
    required this.lockedDisplayTotal,
    required this.formattedLockedTotal,
    required this.ticketPriceDisplay,
    required this.subtotalDisplay,
    required this.platformDeductionDisplay,
    required this.paymentProvider,
    this.timeoutSec = 600,
    required this.expiresAt,
  });

  final String quoteId;
  final String cardId;
  final int roundNumber;
  final List<int> slotNumbers;
  final double canonicalGrossNgn;
  final double commissionPercent;
  final String displayCurrency;
  final double fxRate;
  final String fxProvider;
  final String fxFetchedAt;
  final double lockedDisplayTotal;
  final String formattedLockedTotal;
  final MoneyDisplayModel ticketPriceDisplay;
  final MoneyDisplayModel subtotalDisplay;
  final MoneyDisplayModel platformDeductionDisplay;
  final String paymentProvider;
  final int timeoutSec;
  final String expiresAt;

  factory CheckoutQuoteModel.fromJson(Map<String, dynamic> json) {
    final slots = (json['slotNumbers'] as List<dynamic>? ?? const [])
        .map((e) => (e as num).toInt())
        .toList();
    return CheckoutQuoteModel(
      quoteId: (json['quoteId'] ?? '').toString(),
      cardId: (json['cardId'] ?? '').toString(),
      roundNumber: (json['roundNumber'] as num? ?? 1).toInt(),
      slotNumbers: slots,
      canonicalGrossNgn: (json['canonicalGrossNgn'] as num? ?? 0).toDouble(),
      commissionPercent: (json['commissionPercent'] as num? ?? 10).toDouble(),
      displayCurrency: (json['displayCurrency'] ?? 'NGN').toString(),
      fxRate: (json['fxRate'] as num? ?? 1).toDouble(),
      fxProvider: (json['fxProvider'] ?? 'backend_fx').toString(),
      fxFetchedAt: (json['fxFetchedAt'] ?? '').toString(),
      lockedDisplayTotal: (json['lockedDisplayTotal'] as num? ?? 0).toDouble(),
      formattedLockedTotal: (json['formattedLockedTotal'] ?? '').toString(),
      ticketPriceDisplay: MoneyDisplayModel.fromJson(
        (json['ticketPriceDisplay'] as Map<String, dynamic>?) ?? const {},
      ),
      subtotalDisplay: MoneyDisplayModel.fromJson(
        (json['subtotalDisplay'] as Map<String, dynamic>?) ?? const {},
      ),
      platformDeductionDisplay: MoneyDisplayModel.fromJson(
        (json['platformDeductionDisplay'] as Map<String, dynamic>?) ?? const {},
      ),
      paymentProvider: (json['paymentProvider'] ?? 'wallet').toString(),
      timeoutSec: (json['timeoutSec'] as num? ?? 600).toInt(),
      expiresAt: (json['expiresAt'] ?? '').toString(),
    );
  }

  @override
  List<Object?> get props => [quoteId, cardId, slotNumbers, lockedDisplayTotal, expiresAt];
}

class PaymentIntentModel extends Equatable {
  const PaymentIntentModel({
    required this.intentId,
    required this.idempotencyKey,
    required this.purpose,
    required this.provider,
    this.providerName,
    required this.status,
    required this.canonicalAmountNgn,
    required this.displayCurrency,
    required this.displayAmount,
    required this.reference,
    this.checkoutUrl,
    this.instructions,
    this.cardId,
    this.slotNumbers = const [],
  });

  final String intentId;
  final String idempotencyKey;
  final String purpose;
  final String provider;
  final String? providerName;
  final String status;
  final double canonicalAmountNgn;
  final String displayCurrency;
  final double displayAmount;
  final String reference;
  final String? checkoutUrl;
  final String? instructions;
  final String? cardId;
  final List<int> slotNumbers;

  factory PaymentIntentModel.fromJson(Map<String, dynamic> json) {
    final rawSlots = json['slotNumbers'] as List<dynamic>? ?? const [];
    return PaymentIntentModel(
      intentId: (json['intentId'] ?? '').toString(),
      idempotencyKey: (json['idempotencyKey'] ?? '').toString(),
      purpose: (json['purpose'] ?? 'checkout').toString(),
      provider: (json['provider'] ?? 'wallet').toString(),
      providerName: json['providerName']?.toString(),
      status: (json['status'] ?? 'pending').toString(),
      canonicalAmountNgn: (json['canonicalAmountNgn'] as num? ?? 0).toDouble(),
      displayCurrency: (json['displayCurrency'] ?? 'NGN').toString(),
      displayAmount: (json['displayAmount'] as num? ?? 0).toDouble(),
      reference: (json['reference'] ?? '').toString(),
      checkoutUrl: json['checkoutUrl']?.toString(),
      instructions: json['instructions']?.toString(),
      cardId: json['cardId']?.toString(),
      slotNumbers: rawSlots.map((e) => (e as num).toInt()).toList(),
    );
  }

  @override
  List<Object?> get props => [intentId, status, reference];
}

class MegaNumberPageModel extends Equatable {
  const MegaNumberPageModel({
    required this.cardType,
    required this.totalNumbers,
    required this.filledCount,
    this.reservedCount = 0,
    required this.page,
    required this.pageSize,
    required this.totalPages,
    this.highlightedNumber,
    required this.items,
  });

  final String cardType;
  final int totalNumbers;
  final int filledCount;
  final int reservedCount;
  final int page;
  final int pageSize;
  final int totalPages;
  final int? highlightedNumber;
  final List<CardSlotModel> items;

  factory MegaNumberPageModel.fromJson(Map<String, dynamic> json) {
    final rawItems = json['items'] as List<dynamic>? ?? const [];
    return MegaNumberPageModel(
      cardType: (json['cardType'] ?? 'standard').toString(),
      totalNumbers: (json['totalNumbers'] as num? ?? 100).toInt(),
      filledCount: (json['filledCount'] as num? ?? 0).toInt(),
      reservedCount: (json['reservedCount'] as num? ?? 0).toInt(),
      page: (json['page'] as num? ?? 1).toInt(),
      pageSize: (json['pageSize'] as num? ?? 100).toInt(),
      totalPages: (json['totalPages'] as num? ?? 1).toInt(),
      highlightedNumber: (json['highlightedNumber'] as num?)?.toInt(),
      items: rawItems
          .map((e) => CardSlotModel.fromJson(e as Map<String, dynamic>))
          .toList(),
    );
  }

  @override
  List<Object?> get props => [
        cardType,
        totalNumbers,
        filledCount,
        reservedCount,
        page,
        totalPages,
        highlightedNumber,
        items,
      ];
}

class PrizeAwardModel extends Equatable {
  const PrizeAwardModel({
    this.id,
    required this.rank,
    required this.winningNumber,
    required this.winnerUsername,
    required this.prizeType,
    this.cashAmountNgn,
    this.cashDisplay,
    this.vehicleModel,
    this.vehicleCondition,
    this.vehicleEstimatedDisplay,
    required this.claimStatus,
  });

  final String? id;
  final int rank;
  final int winningNumber;
  final String winnerUsername;
  final String prizeType; // 'cash' | 'vehicle'
  final double? cashAmountNgn;
  final MoneyDisplayModel? cashDisplay;
  final String? vehicleModel;
  final String? vehicleCondition;
  final MoneyDisplayModel? vehicleEstimatedDisplay;
  final String claimStatus;

  factory PrizeAwardModel.fromJson(Map<String, dynamic> json) {
    return PrizeAwardModel(
      id: json['id']?.toString(),
      rank: (json['rank'] as num? ?? 1).toInt(),
      winningNumber: (json['winningNumber'] as num? ?? json['winningnumber'] as num? ?? 0).toInt(),
      winnerUsername: (json['winnerUsername'] ?? json['winnerusername'] ?? 'Winner').toString(),
      prizeType: (json['prizeType'] ?? json['prizetype'] ?? 'cash').toString(),
      cashAmountNgn: (json['cashAmountNgn'] as num? ?? json['cashamountngn'] as num?)?.toDouble(),
      cashDisplay: json['cashDisplay'] is Map<String, dynamic>
          ? MoneyDisplayModel.fromJson(json['cashDisplay'] as Map<String, dynamic>)
          : null,
      vehicleModel: (json['vehicleModel'] ?? json['vehiclemodel'])?.toString(),
      vehicleCondition: (json['vehicleCondition'] ?? json['vehiclecondition'])?.toString(),
      vehicleEstimatedDisplay: json['vehicleEstimatedDisplay'] is Map<String, dynamic>
          ? MoneyDisplayModel.fromJson(json['vehicleEstimatedDisplay'] as Map<String, dynamic>)
          : null,
      claimStatus: (json['claimStatus'] ?? json['claimstatus'] ?? 'approved').toString(),
    );
  }

  @override
  List<Object?> get props => [id, rank, winningNumber, winnerUsername, prizeType, claimStatus];
}
