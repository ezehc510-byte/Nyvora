import '../core/network/fd53_api_client.dart';
import '../models/card_model.dart';
import '../models/chat_message_model.dart';
import '../models/notification_model.dart';

class ChatRoomResponseModel {
  const ChatRoomResponseModel({
    required this.cardId,
    required this.activeDrawId,
    required this.activeRoundNumber,
    required this.viewingDrawId,
    this.openingState,
    required this.messages,
  });

  final String cardId;
  final String activeDrawId;
  final int activeRoundNumber;
  final String viewingDrawId;
  final OpeningStateModel? openingState;
  final List<ChatMessageModel> messages;
}

class ChatService {
  ChatService({required Fd53ApiClient apiClient}) : _api = apiClient;

  final Fd53ApiClient _api;

  Future<ChatRoomResponseModel> fetchRoom(String cardId, {String? drawId}) async {
    final data = await _api.get<Map<String, dynamic>>(
      '/cards/$cardId/chat',
      queryParameters: {
        if (drawId != null && drawId.isNotEmpty) 'drawId': drawId,
      },
      forceRefresh: true,
    );
    final list = data['messages'] as List<dynamic>? ?? const [];
    final rawOpening = data['openingState'] as Map<String, dynamic>?;
    return ChatRoomResponseModel(
      cardId: (data['cardId'] ?? cardId).toString(),
      activeDrawId: (data['activeDrawId'] ?? '').toString(),
      activeRoundNumber: (data['activeRoundNumber'] as num? ?? 1).toInt(),
      viewingDrawId: (data['viewingDrawId'] ?? data['activeDrawId'] ?? '').toString(),
      openingState: rawOpening != null ? OpeningStateModel.fromJson(rawOpening) : null,
      messages: list
          .map((e) => ChatMessageModel.fromJson(e as Map<String, dynamic>))
          .toList(),
    );
  }

  Future<List<ChatMessageModel>> fetchMessages(String cardId) async {
    final room = await fetchRoom(cardId);
    return room.messages;
  }

  Future<ChatMessageModel> sendMessage({
    required String cardId,
    required String message,
  }) async {
    final data = await _api.post<Map<String, dynamic>>(
      '/cards/$cardId/chat',
      data: {'message': message.trim()},
    );
    return ChatMessageModel.fromJson(data['message'] as Map<String, dynamic>);
  }

  Future<List<Map<String, dynamic>>> fetchActiveAds() async {
    try {
      final data = await _api.get<Map<String, dynamic>>('/ads/active');
      final ads = (data['ads'] as List<dynamic>? ?? const [])
          .map((e) => Map<String, dynamic>.from(e as Map))
          .toList();
      final subs = (data['adSubmissions'] as List<dynamic>? ?? const [])
          .map((e) => Map<String, dynamic>.from(e as Map))
          .toList();
      return [...ads, ...subs];
    } catch (_) {
      return const [];
    }
  }

  Future<void> recordAdImpression(String adId) async {
    try {
      await _api.post<dynamic>('/ads/$adId/impression');
    } catch (_) {}
  }

  Future<void> recordAdClick(String adId) async {
    try {
      await _api.post<dynamic>('/ads/$adId/click');
    } catch (_) {}
  }
}

class NotificationService {
  NotificationService({required Fd53ApiClient apiClient}) : _api = apiClient;

  final Fd53ApiClient _api;

  Future<List<NotificationModel>> fetchNotifications() async {
    final data = await _api.get<Map<String, dynamic>>('/notifications');
    final list = data['notifications'] as List<dynamic>? ?? const [];
    return list
        .map((e) => NotificationModel.fromJson(e as Map<String, dynamic>))
        .toList();
  }

  Future<void> markAllRead() async {
    await _api.post<dynamic>('/notifications/read-all');
  }

  Future<List<SupportTicketModel>> fetchTickets() async {
    final data = await _api.get<Map<String, dynamic>>('/support/tickets', forceRefresh: true);
    final list = data['tickets'] as List<dynamic>? ?? const [];
    return list
        .map((e) => SupportTicketModel.fromJson(e as Map<String, dynamic>))
        .toList();
  }

  Future<SupportTicketModel> submitTicket({
    required String subject,
    required String message,
    String? attachmentUrl,
    String? attachmentName,
  }) async {
    final data = await _api.post<Map<String, dynamic>>(
      '/support/tickets',
      data: {
        'subject': subject.trim(),
        'message': message.trim(),
        if (attachmentUrl != null && attachmentUrl.isNotEmpty) 'attachmentUrl': attachmentUrl,
        if (attachmentName != null && attachmentName.isNotEmpty) 'attachmentName': attachmentName,
      },
    );
    return SupportTicketModel.fromJson(data['ticket'] as Map<String, dynamic>);
  }

  Future<List<SupportMessageModel>> fetchTicketMessages(String ticketId) async {
    final data = await _api.get<Map<String, dynamic>>(
      '/support/tickets/$ticketId',
      forceRefresh: true,
    );
    final list = data['messages'] as List<dynamic>? ?? const [];
    return list
        .map((e) => SupportMessageModel.fromJson(Map<String, dynamic>.from(e as Map)))
        .toList();
  }

  Future<SupportMessageModel> sendTicketReply({
    required String ticketId,
    required String message,
    String? attachmentUrl,
  }) async {
    final data = await _api.post<Map<String, dynamic>>(
      '/support/tickets/$ticketId/messages',
      data: {
        'message': message.trim(),
        if (attachmentUrl != null && attachmentUrl.isNotEmpty) 'attachmentUrl': attachmentUrl,
      },
    );
    return SupportMessageModel.fromJson(Map<String, dynamic>.from(data['message'] as Map));
  }

  Future<void> updateTicketStatus({
    required String ticketId,
    required String status,
  }) async {
    await _api.patch<dynamic>(
      '/support/tickets/$ticketId',
      data: {'status': status},
    );
  }
}
