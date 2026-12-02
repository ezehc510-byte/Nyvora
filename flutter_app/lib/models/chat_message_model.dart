import 'package:equatable/equatable.dart';

class ChatMessageModel extends Equatable {
  const ChatMessageModel({
    required this.id,
    required this.cardId,
    this.drawId,
    this.roundNumber,
    required this.userId,
    required this.username,
    required this.avatarEmoji,
    required this.message,
    required this.messageType,
    required this.createdAt,
  });

  final String id;
  final String cardId;
  final String? drawId;
  final int? roundNumber;
  final String userId;
  final String username;
  final String avatarEmoji;
  final String message;
  final String messageType; // 'text' | 'system' | 'round_event'
  final DateTime createdAt;

  bool get isSystemEvent => messageType != 'text';

  factory ChatMessageModel.fromJson(Map<String, dynamic> json) {
    return ChatMessageModel(
      id: json['id'].toString(),
      cardId: json['cardId'].toString(),
      drawId: json['drawId']?.toString(),
      roundNumber: (json['roundNumber'] as num?)?.toInt(),
      userId: (json['userId'] ?? '').toString(),
      username: (json['username'] ?? 'Player').toString(),
      avatarEmoji: (json['avatarEmoji'] ?? '✨').toString(),
      message: (json['message'] ?? '').toString(),
      messageType: (json['messageType'] ?? 'text').toString(),
      createdAt: DateTime.tryParse(json['createdAt'].toString()) ?? DateTime.now(),
    );
  }

  @override
  List<Object?> get props => [id, cardId, drawId, roundNumber, userId, message, messageType, createdAt];
}
