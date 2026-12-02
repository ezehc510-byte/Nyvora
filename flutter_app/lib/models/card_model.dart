import 'package:equatable/equatable.dart';
import '../core/constants/number_symbols.dart';
import 'config_model.dart';

class PrizeImageItemModel extends Equatable {
  const PrizeImageItemModel({
    this.imageId,
    required this.imageUrl,
    this.source,
    this.caption,
    this.isPrimary = false,
  });

  final String? imageId;
  final String imageUrl;
  final String? source;
  final String? caption;
  final bool isPrimary;

  factory PrizeImageItemModel.fromJson(Map<String, dynamic> json) {
    return PrizeImageItemModel(
      imageId: json['imageId']?.toString(),
      imageUrl: (json['imageUrl'] ?? json['url'] ?? '').toString(),
      source: json['source']?.toString(),
      caption: json['caption']?.toString(),
      isPrimary: json['isPrimary'] as bool? ?? false,
    );
  }

  Map<String, dynamic> toJson() => {
        if (imageId != null) 'imageId': imageId,
        'imageUrl': imageUrl,
        if (source != null) 'source': source,
        if (caption != null) 'caption': caption,
        'isPrimary': isPrimary,
      };

  @override
  List<Object?> get props => [imageId, imageUrl, isPrimary];
}

class PrizeSpecModel extends Equatable {
  const PrizeSpecModel({
    required this.prizeType,
    required this.title,
    this.brand,
    this.model,
    this.year,
    this.trim,
    this.color,
    this.condition,
    this.specs,
    this.estimatedValueNgn = 0,
    this.estimatedLocalValue,
    this.description = '',
    this.mileage,
    this.inspectionStatus,
    this.vin,
    this.imageUrl,
    this.images = const [],
  });

  final String prizeType;
  final String title;
  final String? brand;
  final String? model;
  final int? year;
  final String? trim;
  final String? color;
  final String? condition;
  final String? specs;
  final double estimatedValueNgn;
  final MoneyDisplayModel? estimatedLocalValue;
  final String description;
  final String? mileage;
  final String? inspectionStatus;
  final String? vin;
  final String? imageUrl;
  final List<PrizeImageItemModel> images;

  String? get primaryImageUrl {
    for (final img in images) {
      if (img.isPrimary && img.imageUrl.isNotEmpty) return img.imageUrl;
    }
    if (images.isNotEmpty && images.first.imageUrl.isNotEmpty) {
      return images.first.imageUrl;
    }
    return (imageUrl != null && imageUrl!.trim().isNotEmpty) ? imageUrl : null;
  }

  factory PrizeSpecModel.fromJson(Map<String, dynamic> json) {
    final rawImages = json['images'] as List<dynamic>? ?? const [];
    final parsedImages = <PrizeImageItemModel>[];
    for (final item in rawImages) {
      if (item is Map<String, dynamic>) {
        final parsed = PrizeImageItemModel.fromJson(item);
        if (parsed.imageUrl.isNotEmpty) parsedImages.add(parsed);
      } else if (item is Map) {
        final parsed = PrizeImageItemModel.fromJson(Map<String, dynamic>.from(item));
        if (parsed.imageUrl.isNotEmpty) parsedImages.add(parsed);
      } else if (item is String && item.trim().isNotEmpty) {
        parsedImages.add(
          PrizeImageItemModel(
            imageUrl: item.trim(),
            isPrimary: parsedImages.isEmpty,
          ),
        );
      }
    }
    return PrizeSpecModel(
      prizeType: (json['prizeType'] ?? 'cash').toString(),
      title: (json['title'] ?? '').toString(),
      brand: json['brand']?.toString(),
      model: json['model']?.toString(),
      year: (json['year'] as num?)?.toInt(),
      trim: json['trim']?.toString(),
      color: json['color']?.toString(),
      condition: json['condition']?.toString(),
      specs: json['specs']?.toString(),
      estimatedValueNgn: (json['estimatedValueNgn'] as num? ?? 0).toDouble(),
      estimatedLocalValue: json['estimatedLocalValue'] is Map<String, dynamic>
          ? MoneyDisplayModel.fromJson(json['estimatedLocalValue'] as Map<String, dynamic>)
          : null,
      description: (json['description'] ?? '').toString(),
      mileage: json['mileage']?.toString(),
      inspectionStatus: json['inspectionStatus']?.toString(),
      vin: json['vin']?.toString(),
      imageUrl: json['imageUrl']?.toString(),
      images: parsedImages,
    );
  }

  @override
  List<Object?> get props => [prizeType, title, brand, model, year, color, estimatedValueNgn, imageUrl, images];
}

class OpeningRevealStepModel extends Equatable {
  const OpeningRevealStepModel({
    required this.rank,
    required this.winningNumber,
    required this.winningSymbol,
    required this.winnerUsername,
    required this.prizeLabel,
    required this.revealedAt,
  });

  final int rank;
  final int winningNumber;
  final String winningSymbol;
  final String winnerUsername;
  final String prizeLabel;
  final String revealedAt;

  factory OpeningRevealStepModel.fromJson(Map<String, dynamic> json) {
    final winNum = (json['winningNumber'] as num? ?? 1).toInt();
    return OpeningRevealStepModel(
      rank: (json['rank'] as num? ?? 1).toInt(),
      winningNumber: winNum,
      winningSymbol: (json['winningSymbol'] ?? NyvoraNumberSymbols.symbolFor(winNum)).toString(),
      winnerUsername: (json['winnerUsername'] ?? 'Winner').toString(),
      prizeLabel: (json['prizeLabel'] ?? '').toString(),
      revealedAt: (json['revealedAt'] ?? '').toString(),
    );
  }

  @override
  List<Object?> get props => [rank, winningNumber, winnerUsername, prizeLabel];
}

class OpeningStateModel extends Equatable {
  const OpeningStateModel({
    required this.phase,
    required this.roundNumber,
    required this.drawId,
    this.openAt,
    this.openAtFormatted,
    this.goodLuckPosted = false,
    this.congratsPosted = false,
    this.totalWinners = 1,
    this.revealedAwards = const [],
    this.inProgress = false,
  });

  final String phase; // 'idle' | 'full_scheduled' | 'ai_opening' | 'revealing' | 'revealed'
  final int roundNumber;
  final String drawId;
  final String? openAt;
  final String? openAtFormatted;
  final bool goodLuckPosted;
  final bool congratsPosted;
  final int totalWinners;
  final List<OpeningRevealStepModel> revealedAwards;
  final bool inProgress;

  factory OpeningStateModel.fromJson(Map<String, dynamic> json) {
    final rawRevealed = json['revealedAwards'] as List<dynamic>? ?? const [];
    return OpeningStateModel(
      phase: (json['phase'] ?? 'idle').toString(),
      roundNumber: (json['roundNumber'] as num? ?? 1).toInt(),
      drawId: (json['drawId'] ?? '').toString(),
      openAt: json['openAt']?.toString(),
      openAtFormatted: json['openAtFormatted']?.toString(),
      goodLuckPosted: json['goodLuckPosted'] as bool? ?? false,
      congratsPosted: json['congratsPosted'] as bool? ?? false,
      totalWinners: (json['totalWinners'] as num? ?? 1).toInt(),
      revealedAwards: rawRevealed
          .map((e) => OpeningRevealStepModel.fromJson(Map<String, dynamic>.from(e as Map)))
          .toList(),
      inProgress: json['inProgress'] as bool? ?? false,
    );
  }

  @override
  List<Object?> get props => [phase, roundNumber, drawId, openAt, revealedAwards, inProgress];
}

class CardSlotModel extends Equatable {
  const CardSlotModel({
    required this.slotNumber,
    required this.symbol,
    this.status = 'available',
    required this.isTaken,
    required this.isMine,
    this.isReserved = false,
    this.isReservedByMe = false,
    this.reservedUntil,
    this.ownerUserId,
    this.ownerUsername,
    this.purchasedAt,
  });

  final int slotNumber;
  final String symbol;
  final String status; // 'available' | 'reserved_by_you' | 'reserved' | 'purchased'
  final bool isTaken;
  final bool isMine;
  final bool isReserved;
  final bool isReservedByMe;
  final DateTime? reservedUntil;
  final String? ownerUserId;
  final String? ownerUsername;
  final DateTime? purchasedAt;

  bool get isAvailable => status == 'available';
  bool get isBlocked => status == 'reserved' || status == 'purchased';

  factory CardSlotModel.fromJson(Map<String, dynamic> json) {
    final slotNum = (json['slotNumber'] as num).toInt();
    final ownerId = json['ownerUserId']?.toString();
    final reservedByMe = json['isReservedByMe'] as bool? ?? false;
    final reserved = json['isReserved'] as bool? ?? false;
    final taken = json['isTaken'] as bool? ?? (ownerId != null && ownerId.isNotEmpty);
    final resolvedStatus = (json['status'] ??
            (reservedByMe
                ? 'reserved_by_you'
                : reserved
                    ? 'reserved'
                    : taken
                        ? 'purchased'
                        : 'available'))
        .toString();
    return CardSlotModel(
      slotNumber: slotNum,
      symbol: (json['symbol'] ?? NyvoraNumberSymbols.symbolFor(slotNum)).toString(),
      status: resolvedStatus,
      isTaken: taken,
      isMine: json['isMine'] as bool? ?? false,
      isReserved: reserved,
      isReservedByMe: reservedByMe,
      reservedUntil: json['reservedUntil'] != null
          ? DateTime.tryParse(json['reservedUntil'].toString())
          : null,
      ownerUserId: ownerId,
      ownerUsername: json['ownerUsername']?.toString(),
      purchasedAt: json['purchasedAt'] != null
          ? DateTime.tryParse(json['purchasedAt'].toString())
          : null,
    );
  }

  @override
  List<Object?> get props => [slotNumber, symbol, status, isTaken, isMine, isReservedByMe, ownerUserId];
}

class PurchasedNumberModel extends Equatable {
  const PurchasedNumberModel({
    required this.slotNumber,
    required this.symbol,
    this.purchasedAt,
  });

  final int slotNumber;
  final String symbol;
  final DateTime? purchasedAt;

  factory PurchasedNumberModel.fromJson(Map<String, dynamic> json) {
    final slotNum = (json['slotNumber'] as num).toInt();
    return PurchasedNumberModel(
      slotNumber: slotNum,
      symbol: (json['symbol'] ?? NyvoraNumberSymbols.symbolFor(slotNum)).toString(),
      purchasedAt: json['purchasedAt'] != null
          ? DateTime.tryParse(json['purchasedAt'].toString())
          : null,
    );
  }

  @override
  List<Object?> get props => [slotNumber, symbol];
}

class CompletedDrawResultModel extends Equatable {
  const CompletedDrawResultModel({
    required this.drawId,
    required this.cardId,
    required this.roundNumber,
    required this.winningNumber,
    required this.winningSymbol,
    required this.winnerUsername,
    required this.payoutAmount,
    this.payoutNgn,
    this.payoutDisplay,
    this.awards = const [],
    required this.settledAt,
  });

  final String drawId;
  final String cardId;
  final int roundNumber;
  final int winningNumber;
  final String winningSymbol;
  final String winnerUsername;
  final double payoutAmount;
  final double? payoutNgn;
  final MoneyDisplayModel? payoutDisplay;
  final List<PrizeAwardModel> awards;
  final DateTime settledAt;

  String get formattedPayout =>
      payoutDisplay?.formatted ?? payoutAmount.toStringAsFixed(2);

  factory CompletedDrawResultModel.fromJson(Map<String, dynamic> json) {
    final winNum = (json['winningNumber'] as num? ?? 1).toInt();
    final rawAwards = json['awards'] as List<dynamic>? ?? const [];
    return CompletedDrawResultModel(
      drawId: json['drawId'].toString(),
      cardId: json['cardId'].toString(),
      roundNumber: (json['roundNumber'] as num? ?? 1).toInt(),
      winningNumber: winNum,
      winningSymbol: (json['winningSymbol'] ?? NyvoraNumberSymbols.symbolFor(winNum)).toString(),
      winnerUsername: (json['winnerUsername'] ?? 'Winner').toString(),
      payoutAmount: (json['payoutAmount'] as num? ?? 0).toDouble(),
      payoutNgn: (json['payoutNgn'] as num?)?.toDouble(),
      payoutDisplay: json['payoutDisplay'] is Map<String, dynamic>
          ? MoneyDisplayModel.fromJson(json['payoutDisplay'] as Map<String, dynamic>)
          : null,
      awards: rawAwards
          .map((e) => PrizeAwardModel.fromJson(e as Map<String, dynamic>))
          .toList(),
      settledAt: DateTime.tryParse(json['settledAt'].toString()) ?? DateTime.now(),
    );
  }

  @override
  List<Object?> get props => [drawId, cardId, roundNumber, winningNumber, winningSymbol];
}

class MegaPrizesModel extends Equatable {
  const MegaPrizesModel({
    required this.firstPrizeNgn,
    required this.firstPrizeDisplay,
    required this.secondPrizeNgn,
    required this.secondPrizeDisplay,
    required this.thirdPrizeVehicle,
  });

  final double firstPrizeNgn;
  final MoneyDisplayModel firstPrizeDisplay;
  final double secondPrizeNgn;
  final MoneyDisplayModel secondPrizeDisplay;
  final LexusPrizeModel thirdPrizeVehicle;

  factory MegaPrizesModel.fromJson(Map<String, dynamic> json) {
    return MegaPrizesModel(
      firstPrizeNgn: (json['firstPrizeNgn'] as num? ?? 1000000000).toDouble(),
      firstPrizeDisplay: MoneyDisplayModel.fromJson(
        (json['firstPrizeDisplay'] as Map<String, dynamic>?) ?? const {},
      ),
      secondPrizeNgn: (json['secondPrizeNgn'] as num? ?? 30000000).toDouble(),
      secondPrizeDisplay: MoneyDisplayModel.fromJson(
        (json['secondPrizeDisplay'] as Map<String, dynamic>?) ?? const {},
      ),
      thirdPrizeVehicle: LexusPrizeModel.fromJson(
        (json['thirdPrizeVehicle'] as Map<String, dynamic>?) ?? const {},
      ),
    );
  }

  @override
  List<Object?> get props => [firstPrizeNgn, secondPrizeNgn, thirdPrizeVehicle];
}

class NyvoraCardModel extends Equatable {
  const NyvoraCardModel({
    required this.id,
    this.cardType = 'standard',
    this.showcaseStyle = 'standard',
    this.canonicalCurrency = 'NGN',
    this.isLegacyUsd = false,
    required this.cardNumber,
    required this.emoji,
    required this.title,
    required this.entryPrice,
    required this.entryPriceNgn,
    required this.entryPriceDisplay,
    required this.prizePool,
    required this.prizePoolNgn,
    required this.prizePoolDisplay,
    this.commissionPercent = 10,
    this.platformDeductionDisplay,
    required this.totalSlots,
    this.isPaginated = false,
    required this.filledSlots,
    this.reservedCount = 0,
    this.myReservedNumbers = const [],
    this.winnersCount = 1,
    required this.status,
    required this.roundNumber,
    this.activeDrawId,
    this.autoRenew = true,
    this.prizeType = 'cash',
    this.prizeSpec,
    this.openingState,
    this.slots = const [],
    this.myNumbers = const [],
    this.myNumbersCount = 0,
    this.winnerHidden = true,
    this.megaPrizes,
    this.lastCompletedDraw,
    this.watchersCount = 0,
    this.isWatching = false,
    this.winnerUsername,
    this.winningSlot,
    this.onlineCount = 0,
  });

  final String id;
  final String cardType; // 'standard' | 'mega_jackpot'
  final String showcaseStyle; // 'standard' | 'mega_showcase'
  final String canonicalCurrency; // 'NGN' | 'USD'
  final bool isLegacyUsd;
  final int cardNumber;
  final String emoji;
  final String title;
  final double entryPrice;
  final double entryPriceNgn;
  final MoneyDisplayModel entryPriceDisplay;
  final double prizePool;
  final double prizePoolNgn;
  final MoneyDisplayModel prizePoolDisplay;
  final double commissionPercent;
  final MoneyDisplayModel? platformDeductionDisplay;
  final int totalSlots;
  final bool isPaginated;
  final int filledSlots;
  final int reservedCount;
  final List<int> myReservedNumbers;
  final int winnersCount;
  final String status; // 'open' | 'active_round' | 'opening' | 'settled' | 'paused'
  final int roundNumber;
  final String? activeDrawId;
  final bool autoRenew;
  final String prizeType;
  final PrizeSpecModel? prizeSpec;
  final OpeningStateModel? openingState;
  final List<CardSlotModel> slots;
  final List<PurchasedNumberModel> myNumbers;
  final int myNumbersCount;
  final bool winnerHidden;
  final MegaPrizesModel? megaPrizes;
  final CompletedDrawResultModel? lastCompletedDraw;
  final int watchersCount;
  final bool isWatching;
  final String? winnerUsername;
  final int? winningSlot;
  final int onlineCount;

  bool get isMegaJackpot => cardType == 'mega_jackpot';
  bool get isShowcase => showcaseStyle == 'mega_showcase' || isMegaJackpot;
  bool get usesPaginatedPicker =>
      isPaginated || isMegaJackpot || totalSlots > 200 || (slots.isEmpty && totalSlots > 0);
  bool get isOpening => status == 'opening' || (openingState?.inProgress ?? false);

  List<PrizeImageItemModel> get galleryImages {
    final imgs = prizeSpec?.images ?? const <PrizeImageItemModel>[];
    if (imgs.isNotEmpty) return imgs;
    final url = prizeSpec?.imageUrl;
    if (url != null && url.trim().isNotEmpty) {
      return [PrizeImageItemModel(imageUrl: url.trim(), isPrimary: true)];
    }
    return const [];
  }

  String? get primaryImageUrl {
    final specPrimary = prizeSpec?.primaryImageUrl;
    if (specPrimary != null && specPrimary.isNotEmpty) return specPrimary;
    if (galleryImages.isNotEmpty) return galleryImages.first.imageUrl;
    return null;
  }

  String get centeredLabel => isMegaJackpot ? '$emoji MEGA' : '$cardNumber $emoji';

  double get fillProgress =>
      totalSlots == 0 ? 0 : (filledSlots / totalSlots).clamp(0.0, 1.0);

  bool get isFull => filledSlots >= totalSlots;

  int get remainingSlots => (totalSlots - filledSlots).clamp(0, totalSlots);

  factory NyvoraCardModel.fromJson(Map<String, dynamic> json) {
    final rawSlots = json['slots'] as List<dynamic>? ?? const [];
    final rawMine = json['myNumbers'] as List<dynamic>? ?? const [];
    final rawMyReserved = json['myReservedNumbers'] as List<dynamic>? ?? const [];
    final rawLastDraw = json['lastCompletedDraw'] as Map<String, dynamic>?;
    final rawMega = json['megaPrizes'] as Map<String, dynamic>?;
    final rawPrizeSpec = json['prizeSpec'] as Map<String, dynamic>?;
    final rawOpening = json['openingState'] as Map<String, dynamic>?;

    final entry = (json['entryPrice'] as num? ?? 0).toDouble();
    final prize = (json['prizePool'] as num? ?? 0).toDouble();
    final total = (json['totalSlots'] as num? ?? NyvoraNumberSymbols.totalSlots).toInt();
    final typeStr = (json['cardType'] ?? 'standard').toString();

    return NyvoraCardModel(
      id: json['id'].toString(),
      cardType: typeStr,
      showcaseStyle: (json['showcaseStyle'] ?? (typeStr == 'mega_jackpot' ? 'mega_showcase' : 'standard')).toString(),
      canonicalCurrency: (json['canonicalCurrency'] ?? 'NGN').toString(),
      isLegacyUsd: json['isLegacyUsd'] as bool? ?? false,
      cardNumber: (json['cardNumber'] as num? ?? 1).toInt(),
      emoji: (json['emoji'] ?? '💐').toString(),
      title: (json['title'] ?? '').toString(),
      entryPrice: entry,
      entryPriceNgn: (json['entryPriceNgn'] as num? ?? entry).toDouble(),
      entryPriceDisplay: json['entryPriceDisplay'] is Map<String, dynamic>
          ? MoneyDisplayModel.fromJson(json['entryPriceDisplay'] as Map<String, dynamic>)
          : MoneyDisplayModel.fromJson({'displayAmount': entry, 'canonicalAmount': entry}),
      prizePool: prize,
      prizePoolNgn: (json['prizePoolNgn'] as num? ?? prize).toDouble(),
      prizePoolDisplay: json['prizePoolDisplay'] is Map<String, dynamic>
          ? MoneyDisplayModel.fromJson(json['prizePoolDisplay'] as Map<String, dynamic>)
          : MoneyDisplayModel.fromJson({'displayAmount': prize, 'canonicalAmount': prize}),
      commissionPercent: (json['commissionPercent'] as num? ?? 10).toDouble(),
      platformDeductionDisplay: json['platformDeductionDisplay'] is Map<String, dynamic>
          ? MoneyDisplayModel.fromJson(json['platformDeductionDisplay'] as Map<String, dynamic>)
          : null,
      totalSlots: total,
      isPaginated: json['isPaginated'] as bool? ?? (typeStr == 'mega_jackpot' || total > 200),
      filledSlots: (json['filledSlots'] as num? ?? 0).toInt(),
      reservedCount: (json['reservedCount'] as num? ?? 0).toInt(),
      myReservedNumbers: rawMyReserved.map((e) => (e as num).toInt()).toList(),
      winnersCount: (json['winnersCount'] as num? ?? 1).toInt(),
      status: (json['status'] ?? 'open').toString(),
      roundNumber: (json['roundNumber'] as num? ?? 1).toInt(),
      activeDrawId: json['activeDrawId']?.toString(),
      autoRenew: json['autoRenew'] as bool? ?? true,
      prizeType: (json['prizeType'] ?? rawPrizeSpec?['prizeType'] ?? 'cash').toString(),
      prizeSpec: rawPrizeSpec != null ? PrizeSpecModel.fromJson(rawPrizeSpec) : null,
      openingState: rawOpening != null ? OpeningStateModel.fromJson(rawOpening) : null,
      slots: rawSlots
          .map((e) => CardSlotModel.fromJson(e as Map<String, dynamic>))
          .toList(),
      myNumbers: rawMine
          .map((e) => PurchasedNumberModel.fromJson(e as Map<String, dynamic>))
          .toList(),
      myNumbersCount: (json['myNumbersCount'] as num? ?? rawMine.length).toInt(),
      winnerHidden: json['winnerHidden'] as bool? ?? true,
      megaPrizes: rawMega != null ? MegaPrizesModel.fromJson(rawMega) : null,
      lastCompletedDraw: rawLastDraw != null
          ? CompletedDrawResultModel.fromJson(rawLastDraw)
          : null,
      watchersCount: (json['watchersCount'] as num? ?? 0).toInt(),
      isWatching: json['isWatching'] as bool? ?? false,
      winnerUsername: json['winnerUsername']?.toString(),
      winningSlot: (json['winningSlot'] as num?)?.toInt(),
      onlineCount: (json['onlineCount'] as num? ?? 0).toInt(),
    );
  }

  @override
  List<Object?> get props => [
        id,
        cardType,
        showcaseStyle,
        cardNumber,
        emoji,
        title,
        entryPriceNgn,
        prizePoolNgn,
        totalSlots,
        isPaginated,
        filledSlots,
        status,
        roundNumber,
        activeDrawId,
        autoRenew,
        prizeSpec,
        openingState,
        slots,
        myNumbers,
        winnerHidden,
        watchersCount,
        isWatching,
      ];
}
