import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import '../core/network/fd53_api_client.dart';

class PushNotificationService {
  PushNotificationService({required Fd53ApiClient apiClient}) : _api = apiClient;

  final Fd53ApiClient _api;
  final FlutterLocalNotificationsPlugin _localNotifications =
      FlutterLocalNotificationsPlugin();

  Future<void> initialize() async {
    if (kIsWeb) return;
    const androidInit = AndroidInitializationSettings('@mipmap/ic_launcher');
    const iosInit = DarwinInitializationSettings();
    await _localNotifications.initialize(
      const InitializationSettings(android: androidInit, iOS: iosInit),
    );

    try {
      final messaging = FirebaseMessaging.instance;
      await messaging.requestPermission(alert: true, badge: true, sound: true);
      final fcmToken = await messaging.getToken();
      if (fcmToken != null && fcmToken.isNotEmpty) {
        await _api.post<dynamic>(
          '/notifications/device-token',
          data: {'token': fcmToken, 'platform': defaultTargetPlatform.name},
        );
      }
      FirebaseMessaging.onMessage.listen((message) {
        final title = message.notification?.title ?? 'Nyvora';
        final body = message.notification?.body ?? '';
        _localNotifications.show(
          message.hashCode,
          title,
          body,
          const NotificationDetails(
            android: AndroidNotificationDetails(
              'nyvora_rounds',
              'Round & Card Alerts',
              importance: Importance.high,
              priority: Priority.high,
            ),
            iOS: DarwinNotificationDetails(),
          ),
        );
      });
    } catch (_) {
      // Safe no-op when FCM credentials are not yet configured locally
    }
  }
}

class AdminService {
  AdminService({required Fd53ApiClient apiClient}) : _api = apiClient;

  final Fd53ApiClient _api;

  Future<Map<String, dynamic>> fetchOverview() async {
    return _api.get<Map<String, dynamic>>('/admin/overview');
  }

  Future<Map<String, dynamic>> fetchAdminConfig() async {
    return _api.get<Map<String, dynamic>>('/admin/config');
  }

  Future<Map<String, dynamic>> updateAdminConfig({
    double? commissionPercent,
    int? reservationTimeoutSec,
    int? maxReservationsPerUser,
    double? defaultKycThresholdNgn,
    double? megaFirstPrizeNgn,
    double? megaSecondPrizeNgn,
    double? lexusMarketValueNgn,
    String? lexusCondition,
    String? lexusMileage,
    String? lexusInspection,
    String? lexusVin,
    Map<String, Map<String, dynamic>>? countryRules,
  }) async {
    return _api.patch<Map<String, dynamic>>(
      '/admin/config',
      data: {
        if (commissionPercent != null) 'commissionPercent': commissionPercent,
        if (reservationTimeoutSec != null)
          'reservationTimeoutSec': reservationTimeoutSec,
        if (maxReservationsPerUser != null)
          'maxReservationsPerUser': maxReservationsPerUser,
        if (defaultKycThresholdNgn != null)
          'defaultKycThresholdNgn': defaultKycThresholdNgn,
        if (megaFirstPrizeNgn != null) 'megaFirstPrizeNgn': megaFirstPrizeNgn,
        if (megaSecondPrizeNgn != null)
          'megaSecondPrizeNgn': megaSecondPrizeNgn,
        if (lexusMarketValueNgn != null) 'lexusMarketValueNgn': lexusMarketValueNgn,
        if (lexusCondition != null) 'lexusCondition': lexusCondition,
        if (lexusMileage != null) 'lexusMileage': lexusMileage,
        if (lexusInspection != null) 'lexusInspection': lexusInspection,
        if (lexusVin != null) 'lexusVin': lexusVin,
        if (countryRules != null) 'countryRules': countryRules,
      },
    );
  }

  Future<List<Map<String, dynamic>>> fetchAuditLogs({int limit = 40}) async {
    final data = await _api.get<Map<String, dynamic>>(
      '/admin/audit-logs',
      queryParameters: {'limit': limit},
    );
    final raw = data['logs'] as List<dynamic>? ?? const [];
    return raw.map((e) => e as Map<String, dynamic>).toList();
  }

  Future<List<Map<String, dynamic>>> fetchFxHistory({int limit = 15}) async {
    final data = await _api.get<Map<String, dynamic>>(
      '/admin/fx-history',
      queryParameters: {'limit': limit},
    );
    final raw = data['history'] as List<dynamic>? ?? const [];
    return raw.map((e) => e as Map<String, dynamic>).toList();
  }

  Future<List<Map<String, dynamic>>> fetchAwards() async {
    final data = await _api.get<Map<String, dynamic>>('/admin/awards');
    final raw = data['awards'] as List<dynamic>? ?? const [];
    return raw.map((e) => e as Map<String, dynamic>).toList();
  }

  Future<void> updateAwardStatus({
    required String awardId,
    required String claimStatus,
    String? vehicleVin,
  }) async {
    await _api.patch<dynamic>(
      '/admin/awards/$awardId',
      data: {
        'claimStatus': claimStatus,
        if (vehicleVin != null && vehicleVin.trim().isNotEmpty)
          'vehicleVin': vehicleVin.trim(),
      },
    );
  }

  Future<Map<String, dynamic>> triggerBackup() async {
    return _api.post<Map<String, dynamic>>('/admin/migration/backup');
  }

  Future<Map<String, dynamic>> fetchOwnerDashboard() async {
    return _api.get<Map<String, dynamic>>(
      '/owner/dashboard',
      forceRefresh: true,
    );
  }

  Future<Map<String, dynamic>> fetchUserActivity(String userId) async {
    return _api.get<Map<String, dynamic>>(
      '/owner/users/$userId/activity',
      forceRefresh: true,
    );
  }

  Future<void> banUser({
    required String userId,
    required String reason,
  }) async {
    await _api.post<dynamic>(
      '/owner/users/$userId/ban',
      data: {'reason': reason.trim()},
    );
  }

  Future<void> unbanUser(String userId) async {
    await _api.post<dynamic>('/owner/users/$userId/unban');
  }

  Future<void> messageUser({
    required String userId,
    required String subject,
    required String body,
    String category = 'owner_notice',
  }) async {
    await _api.post<dynamic>(
      '/owner/users/$userId/message',
      data: {
        'subject': subject.trim(),
        'body': body.trim(),
        'category': category,
      },
    );
  }

  Future<void> reconcilePayment({
    required String intentId,
    required String status,
    String? note,
  }) async {
    await _api.post<dynamic>(
      '/owner/payments/$intentId/status',
      data: {
        'status': status,
        if (note != null && note.trim().isNotEmpty) 'note': note.trim(),
      },
    );
  }

  Future<void> createGameType({
    required String typeKey,
    required String name,
    required String description,
    int minSlots = 10,
    int maxSlots = 1000,
    bool supportsMultiWinner = true,
    bool supportsVehiclePrize = false,
  }) async {
    await _api.post<dynamic>(
      '/owner/game-types',
      data: {
        'typeKey': typeKey.trim(),
        'name': name.trim(),
        'description': description.trim(),
        'minSlots': minSlots,
        'maxSlots': maxSlots,
        'supportsMultiWinner': supportsMultiWinner,
        'supportsVehiclePrize': supportsVehiclePrize,
      },
    );
  }

  Future<void> createCard({
    required int cardNumber,
    required String emoji,
    required String title,
    required double entryPriceNgn,
    int? totalSlots,
    int? winnersCount,
    String? gameType,
    String? showcaseStyle,
    bool autoRenew = true,
    String? prizeType,
    Map<String, dynamic>? extraPrizeFields,
    Map<String, dynamic>? prizeSpec,
    List<Map<String, dynamic>>? prizeImages,
    List<double>? prizeAmountsNgn,
  }) async {
    await _api.post<dynamic>(
      '/owner/cards',
      data: {
        'cardNumber': cardNumber,
        'emoji': emoji.trim(),
        'title': title.trim(),
        'entryPriceNgn': entryPriceNgn,
        if (totalSlots != null) 'totalSlots': totalSlots,
        if (winnersCount != null) 'winnersCount': winnersCount,
        if (gameType != null && gameType.trim().isNotEmpty)
          'gameType': gameType.trim(),
        if (showcaseStyle != null && showcaseStyle.trim().isNotEmpty)
          'showcaseStyle': showcaseStyle.trim(),
        'autoRenew': autoRenew,
        if (prizeType != null && prizeType.trim().isNotEmpty)
          'prizeType': prizeType.trim(),
        if (extraPrizeFields != null) ...extraPrizeFields,
        if (prizeSpec != null) 'prizeSpec': prizeSpec,
        if (prizeImages != null && prizeImages.isNotEmpty)
          'prizeImages': prizeImages,
        if (prizeAmountsNgn != null && prizeAmountsNgn.isNotEmpty)
          'prizeAmountsNgn': prizeAmountsNgn,
      },
    );
  }

  Future<void> updateCard({
    required String cardId,
    String? title,
    String? status,
    double? entryPriceNgn,
    int? totalSlots,
    int? winnersCount,
    String? gameType,
    String? showcaseStyle,
    bool? autoRenew,
    List<Map<String, dynamic>>? prizeImages,
  }) async {
    await _api.patch<dynamic>(
      '/owner/cards/$cardId',
      data: {
        if (title != null && title.trim().isNotEmpty) 'title': title.trim(),
        if (status != null) 'status': status,
        if (entryPriceNgn != null) 'entryPriceNgn': entryPriceNgn,
        if (totalSlots != null) 'totalSlots': totalSlots,
        if (winnersCount != null) 'winnersCount': winnersCount,
        if (gameType != null && gameType.trim().isNotEmpty)
          'gameType': gameType.trim(),
        if (showcaseStyle != null && showcaseStyle.trim().isNotEmpty)
          'showcaseStyle': showcaseStyle.trim(),
        if (autoRenew != null) 'autoRenew': autoRenew,
        if (prizeImages != null && prizeImages.isNotEmpty)
          'prizeImages': prizeImages,
      },
    );
  }

  Future<void> triggerManualRound(String cardId) async {
    await _api.post<dynamic>('/owner/cards/$cardId/draw');
  }

  Future<void> toggleWorkModule({
    required String moduleKey,
    required bool enabled,
  }) async {
    await _api.patch<dynamic>(
      '/owner/modules/$moduleKey',
      data: {'enabled': enabled},
    );
  }

  Future<void> createWorkModule({
    required String title,
    required String description,
    String category = 'operations',
    List<String> fields = const ['notes', 'owner'],
  }) async {
    await _api.post<dynamic>(
      '/owner/modules',
      data: {
        'title': title.trim(),
        'description': description.trim(),
        'category': category.trim(),
        'fields': fields,
      },
    );
  }

  Future<void> createModuleRecord({
    required String moduleKey,
    required String title,
    String priority = 'normal',
    String? assignedTo,
    Map<String, dynamic>? payload,
  }) async {
    await _api.post<dynamic>(
      '/owner/modules/$moduleKey/records',
      data: {
        'title': title.trim(),
        'priority': priority,
        if (assignedTo != null && assignedTo.trim().isNotEmpty)
          'assignedTo': assignedTo.trim(),
        if (payload != null) 'payload': payload,
      },
    );
  }

  Future<void> updateModuleRecord({
    required String moduleKey,
    required String recordId,
    required String status,
  }) async {
    await _api.patch<dynamic>(
      '/owner/modules/$moduleKey/records/$recordId',
      data: {'status': status},
    );
  }

  Future<void> replySupportTicket({
    required String ticketId,
    required String status,
    String? ownerReply,
  }) async {
    await _api.patch<dynamic>(
      '/owner/support/tickets/$ticketId',
      data: {
        'status': status,
        if (ownerReply != null && ownerReply.trim().isNotEmpty)
          'ownerReply': ownerReply.trim(),
      },
    );
  }

  Future<List<Map<String, dynamic>>> fetchOwnerMessages() async {
    final data = await _api.get<Map<String, dynamic>>('/messages');
    final raw = data['messages'] as List<dynamic>? ?? const [];
    return raw.map((e) => Map<String, dynamic>.from(e as Map)).toList();
  }

  Future<void> markOwnerMessageRead(String messageId) async {
    await _api.post<dynamic>('/messages/$messageId/read');
  }
}
