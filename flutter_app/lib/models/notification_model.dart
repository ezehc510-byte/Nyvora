import 'package:equatable/equatable.dart';
import '../core/constants/number_symbols.dart';
import 'card_model.dart';
import 'config_model.dart';

class NotificationModel extends Equatable {
  const NotificationModel({
    required this.id,
    required this.title,
    required this.body,
    required this.category,
    required this.isRead,
    required this.createdAt,
    this.cardId,
    this.drawId,
  });

  final String id;
  final String title;
  final String body;
  final String category; // 'round' | 'wallet' | 'win' | 'watch_result' | 'system'
  final bool isRead;
  final DateTime createdAt;
  final String? cardId;
  final String? drawId;

  factory NotificationModel.fromJson(Map<String, dynamic> json) {
    return NotificationModel(
      id: json['id'].toString(),
      title: (json['title'] ?? '').toString(),
      body: (json['body'] ?? '').toString(),
      category: (json['category'] ?? 'system').toString(),
      isRead: json['isRead'] as bool? ?? false,
      createdAt: DateTime.tryParse(json['createdAt'].toString()) ?? DateTime.now(),
      cardId: json['cardId']?.toString(),
      drawId: json['drawId']?.toString(),
    );
  }

  @override
  List<Object?> get props => [id, title, body, category, isRead, createdAt, cardId, drawId];
}

class WinnerModel extends Equatable {
  const WinnerModel({
    required this.id,
    required this.drawId,
    required this.cardId,
    this.cardTitle,
    this.cardType = 'standard',
    this.canonicalCurrency = 'NGN',
    this.isLegacyUsd = false,
    required this.cardNumber,
    required this.emoji,
    required this.roundNumber,
    required this.winnerUsername,
    required this.winningSlot,
    required this.winningSymbol,
    required this.payoutAmount,
    this.payoutNgn = 0,
    this.payoutDisplay,
    this.prizeType,
    this.prizeTitle,
    this.prizeImageUrl,
    this.prizeSpec,
    this.awards = const [],
    required this.settledAt,
  });

  final String id;
  final String drawId;
  final String cardId;
  final String? cardTitle;
  final String cardType;
  final String canonicalCurrency;
  final bool isLegacyUsd;
  final int cardNumber;
  final String emoji;
  final int roundNumber;
  final String winnerUsername;
  final int winningSlot;
  final String winningSymbol;
  final double payoutAmount;
  final double payoutNgn;
  final MoneyDisplayModel? payoutDisplay;
  final String? prizeType;
  final String? prizeTitle;
  final String? prizeImageUrl;
  final PrizeSpecModel? prizeSpec;
  final List<PrizeAwardModel> awards;
  final DateTime settledAt;

  String get cardLabel => '$cardNumber $emoji';
  String get winningLabel => '#$winningSlot $winningSymbol';
  String get formattedPayout => isLegacyUsd
      ? '\$${payoutAmount.toStringAsFixed(2)} USD (Legacy)'
      : (payoutDisplay?.formatted ?? payoutAmount.toStringAsFixed(2));

  factory WinnerModel.fromJson(Map<String, dynamic> json) {
    final winNum = (json['winningNumber'] as num? ?? json['winningSlot'] as num? ?? 1).toInt();
    final rawAwards = json['awards'] as List<dynamic>? ?? const [];
    final rawPrizeSpec = json['prizeSpec'] is Map
        ? PrizeSpecModel.fromJson(Map<String, dynamic>.from(json['prizeSpec'] as Map))
        : null;
    return WinnerModel(
      id: json['id'].toString(),
      drawId: (json['drawId'] ?? json['id']).toString(),
      cardId: json['cardId'].toString(),
      cardTitle: json['cardTitle']?.toString(),
      cardType: (json['cardType'] ?? 'standard').toString(),
      canonicalCurrency: (json['canonicalCurrency'] ?? 'NGN').toString(),
      isLegacyUsd: json['isLegacyUsd'] as bool? ?? false,
      cardNumber: (json['cardNumber'] as num? ?? 1).toInt(),
      emoji: (json['emoji'] ?? '💐').toString(),
      roundNumber: (json['roundNumber'] as num? ?? 1).toInt(),
      winnerUsername: (json['winnerUsername'] ?? 'Winner').toString(),
      winningSlot: winNum,
      winningSymbol:
          (json['winningSymbol'] ?? NyvoraNumberSymbols.symbolFor(winNum)).toString(),
      payoutAmount: (json['payoutAmount'] as num? ?? 0).toDouble(),
      payoutNgn: (json['payoutNgn'] as num? ?? 0).toDouble(),
      payoutDisplay: json['payoutDisplay'] is Map<String, dynamic>
          ? MoneyDisplayModel.fromJson(json['payoutDisplay'] as Map<String, dynamic>)
          : null,
      prizeType: json['prizeType']?.toString() ?? rawPrizeSpec?.prizeType,
      prizeTitle: json['prizeTitle']?.toString() ?? rawPrizeSpec?.title,
      prizeImageUrl: json['prizeImageUrl']?.toString() ?? rawPrizeSpec?.primaryImageUrl,
      prizeSpec: rawPrizeSpec,
      awards: rawAwards
          .map((e) => PrizeAwardModel.fromJson(e as Map<String, dynamic>))
          .toList(),
      settledAt: DateTime.tryParse(json['settledAt'].toString()) ?? DateTime.now(),
    );
  }

  @override
  List<Object?> get props => [
        id,
        drawId,
        cardId,
        cardType,
        roundNumber,
        winnerUsername,
        winningSlot,
        winningSymbol,
        payoutAmount,
        prizeType,
        prizeImageUrl,
      ];
}

class SupportMessageModel extends Equatable {
  const SupportMessageModel({
    required this.id,
    required this.messageId,
    required this.ticketId,
    required this.senderRole,
    required this.senderName,
    required this.body,
    this.attachmentUrl,
    this.attachmentName,
    required this.createdAt,
  });

  final String id;
  final String messageId;
  final String ticketId;
  final String senderRole;
  final String senderName;
  final String body;
  final String? attachmentUrl;
  final String? attachmentName;
  final DateTime createdAt;

  factory SupportMessageModel.fromJson(Map<String, dynamic> json) {
    return SupportMessageModel(
      id: (json['id'] ?? json['messageId'] ?? '').toString(),
      messageId: (json['messageId'] ?? json['id'] ?? '').toString(),
      ticketId: (json['ticketId'] ?? '').toString(),
      senderRole: (json['senderRole'] ?? 'player').toString(),
      senderName: (json['senderName'] ?? 'User').toString(),
      body: (json['body'] ?? '').toString(),
      attachmentUrl: json['attachmentUrl']?.toString(),
      attachmentName: json['attachmentName']?.toString(),
      createdAt: DateTime.tryParse((json['createdAt'] ?? '').toString()) ?? DateTime.now(),
    );
  }

  @override
  List<Object?> get props => [id, messageId, ticketId, senderRole, body, attachmentUrl, createdAt];
}

class SupportTicketModel extends Equatable {
  const SupportTicketModel({
    required this.id,
    required this.subject,
    required this.message,
    required this.status,
    this.unreadCount = 0,
    this.messagesCount = 1,
    this.attachmentUrl,
    this.messages = const [],
    required this.createdAt,
  });

  final String id;
  final String subject;
  final String message;
  final String status;
  final int unreadCount;
  final int messagesCount;
  final String? attachmentUrl;
  final List<SupportMessageModel> messages;
  final DateTime createdAt;

  factory SupportTicketModel.fromJson(Map<String, dynamic> json) {
    final rawMsgs = json['messages'] as List<dynamic>? ?? const [];
    return SupportTicketModel(
      id: json['id'].toString(),
      subject: (json['subject'] ?? '').toString(),
      message: (json['message'] ?? '').toString(),
      status: (json['status'] ?? 'open').toString(),
      unreadCount: (json['unreadCount'] as num? ?? 0).toInt(),
      messagesCount: (json['messagesCount'] as num? ?? (rawMsgs.isNotEmpty ? rawMsgs.length : 1)).toInt(),
      attachmentUrl: json['attachmentUrl']?.toString(),
      messages: rawMsgs
          .map((e) => SupportMessageModel.fromJson(Map<String, dynamic>.from(e as Map)))
          .toList(),
      createdAt: DateTime.tryParse((json['createdAt'] ?? '').toString()) ?? DateTime.now(),
    );
  }

  @override
  List<Object?> get props => [id, subject, message, status, unreadCount, messagesCount, createdAt];
}
