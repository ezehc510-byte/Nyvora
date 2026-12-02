import 'dart:convert';
import '../core/network/fd53_api_client.dart';
import '../core/storage/secure_token_storage.dart';
import '../models/user_model.dart';

class AuthSession {
  AuthSession({
    required this.user,
    required this.token,
    this.activeProfile,
  });
  final UserModel user;
  final String token;
  final PlayerProfileModel? activeProfile;
}

class AuthService {
  AuthService({
    required Fd53ApiClient apiClient,
    required SecureTokenStorage tokenStorage,
  })  : _api = apiClient,
        _storage = tokenStorage;

  final Fd53ApiClient _api;
  final SecureTokenStorage _storage;

  Map<String, dynamic>? _asMap(dynamic val) {
    if (val is Map<String, dynamic>) return val;
    if (val is Map) {
      return val.map((k, v) => MapEntry(k.toString(), v));
    }
    return null;
  }

  String _pickString(List<Map<String, dynamic>?> containers, List<String> keys) {
    for (final c in containers) {
      if (c == null) continue;
      for (final k in keys) {
        final v = c[k];
        if (v is String && v.trim().isNotEmpty) return v.trim();
      }
    }
    return '';
  }

  ({String token, String? refreshToken, Map<String, dynamic> userMap, Map<String, dynamic> data})
      _parseAuthContract(dynamic raw, {bool requireToken = true, String label = 'Auth'}) {
    final root = _asMap(raw);
    if (root == null) {
      Fd53ApiClient.logDiagnosticOnce(label, raw?.toString() ?? 'empty');
      throw ApiException(
        message: '$label returned an invalid response payload.',
        code: 'invalid_auth_payload',
        isFormatError: true,
      );
    }

    if (root['ok'] == false || root['success'] == false || root['error'] != null) {
      final err = Fd53ApiClient.extractMessageAndCode(root, 400);
      throw ApiException(message: err.$1, code: err.$2, statusCode: 400);
    }

    final dataObj = _asMap(root['data']);
    final resultObj = _asMap(root['result']);
    final sessionObj = _asMap(root['session']) ?? _asMap(dataObj?['session']) ?? _asMap(resultObj?['session']);
    final containers = [dataObj, resultObj, sessionObj, root];

    final token = _pickString(containers, [
      'token',
      'accessToken',
      'access_token',
      'jwt',
      'idToken',
      'id_token',
      'authToken',
      'bearerToken',
    ]);
    final refreshRaw = _pickString(containers, ['refreshToken', 'refresh_token']);
    final refreshToken = refreshRaw.isEmpty ? null : refreshRaw;

    Map<String, dynamic>? userMap;
    for (final c in containers) {
      if (c == null) continue;
      for (final k in ['user', 'account', 'profile', 'member', 'player']) {
        final candidate = _asMap(c[k]);
        if (candidate != null) {
          userMap = candidate;
          break;
        }
      }
      if (userMap != null) break;
    }

    if (userMap == null) {
      for (final c in containers) {
        if (c != null &&
            (c['email'] != null ||
                c['id'] != null ||
                c['_id'] != null ||
                c['userId'] != null ||
                c['uid'] != null)) {
          userMap = c;
          break;
        }
      }
    }

    if ((requireToken && token.isEmpty) || userMap == null) {
      final fallbackMsg = _pickString([root, dataObj], ['message', 'detail']);
      if (fallbackMsg.isNotEmpty) {
        throw ApiException(message: fallbackMsg, code: 'auth_rejected');
      }
      Fd53ApiClient.logDiagnosticOnce(label, jsonEncode(root));
      throw ApiException(
        message: 'Unexpected login response format from FD53 (${requireToken && token.isEmpty ? 'missing token' : 'missing user profile'}).',
        code: 'unexpected_auth_format',
        isFormatError: true,
      );
    }

    return (
      token: token,
      refreshToken: refreshToken,
      userMap: userMap,
      data: dataObj ?? root,
    );
  }

  Future<AuthSession> _persistParsedSession(
    ({String token, String? refreshToken, Map<String, dynamic> userMap, Map<String, dynamic> data}) parsed,
  ) async {
    final user = UserModel.fromJson(parsed.userMap);
    await _storage.saveTokens(
      accessToken: parsed.token,
      refreshToken: parsed.refreshToken,
    );
    await _storage.setOnboardingSeen();
    await _storage.saveCachedUserJson(jsonEncode(user.toJson()));
    final activeProfMap = _asMap(parsed.data['activeProfile']);
    final activeProf =
        activeProfMap != null ? PlayerProfileModel.fromJson(activeProfMap) : null;
    final activeProfileId = activeProf?.profileId ?? user.activeProfileId;
    if (activeProfileId != null && activeProfileId.isNotEmpty) {
      await _storage.saveActiveProfileId(activeProfileId);
    }
    _api.clearReadCache();
    return AuthSession(
      user: user,
      token: parsed.token,
      activeProfile: activeProf,
    );
  }

  Future<AuthSession> signUp({
    required String username,
    required String email,
    required String password,
    String? phone,
    String? countryCode,
    bool ageVerified = false,
  }) async {
    final raw = await _api.post<dynamic>(
      '/auth/signup',
      data: {
        'username': username.trim(),
        'name': username.trim(),
        'email': email.trim(),
        'password': password,
        if (phone != null && phone.trim().isNotEmpty) 'phone': phone.trim(),
        if (countryCode != null && countryCode.isNotEmpty) 'countryCode': countryCode,
        'ageVerified': ageVerified,
      },
    );
    final parsed = _parseAuthContract(raw, requireToken: true, label: 'Signup');
    return _persistParsedSession(parsed);
  }

  Future<AuthSession> login({
    required String email,
    required String password,
  }) async {
    final raw = await _api.post<dynamic>(
      '/auth/login',
      data: {
        'email': email.trim(),
        'password': password,
      },
    );
    final parsed = _parseAuthContract(raw, requireToken: true, label: 'Login');
    return _persistParsedSession(parsed);
  }

  Future<String> getGoogleAuthUrl({String mode = 'login'}) async {
    final raw = await _api.get<Map<String, dynamic>>(
      '/auth/google/url',
      queryParameters: {'mode': mode},
      forceRefresh: true,
    );
    final url = (raw['url'] ?? '').toString().trim();
    if (url.isEmpty) {
      throw ApiException(
        message: 'Google Sign-In URL unavailable from backend.',
        code: 'google_oauth_unavailable',
      );
    }
    return url;
  }

  Future<AuthSession> exchangeGoogleHandoff(String handoffCode) async {
    final raw = await _api.post<dynamic>(
      '/auth/google/exchange',
      data: {'handoffCode': handoffCode.trim()},
    );
    final parsed = _parseAuthContract(raw, requireToken: true, label: 'GoogleExchange');
    return _persistParsedSession(parsed);
  }

  Future<AuthSession> signInWithGoogleIdToken(String idToken) async {
    final raw = await _api.post<dynamic>(
      '/auth/google/native',
      data: {'idToken': idToken.trim()},
    );
    final parsed = _parseAuthContract(raw, requireToken: true, label: 'GoogleNative');
    return _persistParsedSession(parsed);
  }

  Future<UserModel?> restoreSession() async {
    var token = await _storage.getAccessToken();
    final refreshToken = await _storage.getRefreshToken();

    if ((token == null || token.isEmpty) &&
        refreshToken != null &&
        refreshToken.isNotEmpty) {
      final refreshed = await _api.tryRefreshSession();
      if (refreshed) {
        token = await _storage.getAccessToken();
      }
    }

    if (token == null || token.isEmpty) return null;

    try {
      final raw = await _api.get<dynamic>('/auth/me');
      final parsed =
          _parseAuthContract(raw, requireToken: false, label: 'SessionRestore');
      final prefs = _asMap(parsed.data['preferences']);
      if (prefs != null) {
        final cc = prefs['countryCode']?.toString();
        final cur = prefs['currencyCode']?.toString();
        if (cc != null && cur != null) {
          await _storage.saveLocale(countryCode: cc, currencyCode: cur);
        }
      }
      final user = UserModel.fromJson(parsed.userMap);
      await _storage.setOnboardingSeen();
      await _storage.saveCachedUserJson(jsonEncode(user.toJson()));
      if (user.activeProfileId != null && user.activeProfileId!.isNotEmpty) {
        await _storage.saveActiveProfileId(user.activeProfileId);
      }
      return user;
    } on ApiException catch (e) {
      // Never log user out on rate limits or offline transient failures
      if (e.statusCode == 429 ||
          e.code == 'rate_limited' ||
          e.code == 'NETWORK_ERROR') {
        final cached = await _storage.getCachedUserJson();
        if (cached != null && cached.isNotEmpty) {
          try {
            return UserModel.fromJson(
              jsonDecode(cached) as Map<String, dynamic>,
            );
          } catch (_) {}
        }
      }
      rethrow;
    }
  }

  Future<UserModel> updateProfile({
    String? username,
    String? phone,
    String? avatarEmoji,
    bool? pushEnabled,
  }) async {
    final raw = await _api.patch<dynamic>(
      '/auth/me',
      data: {
        if (username != null) 'username': username.trim(),
        if (phone != null) 'phone': phone.trim(),
        if (avatarEmoji != null) 'avatarEmoji': avatarEmoji,
        if (pushEnabled != null) 'pushEnabled': pushEnabled,
      },
    );
    final parsed = _parseAuthContract(raw, requireToken: false, label: 'ProfileUpdate');
    final updated = UserModel.fromJson(parsed.userMap);
    await _storage.saveCachedUserJson(jsonEncode(updated.toJson()));
    return updated;
  }

  Future<List<PlayerProfileModel>> fetchProfiles() async {
    final raw = await _api.get<Map<String, dynamic>>('/profiles');
    final list = raw['profiles'] as List<dynamic>? ?? const [];
    return list
        .map((e) => PlayerProfileModel.fromJson(e as Map<String, dynamic>))
        .toList();
  }

  Future<List<PlayerProfileModel>> createProfile({
    required String displayName,
    String avatarEmoji = '🎮',
  }) async {
    final raw = await _api.post<Map<String, dynamic>>(
      '/profiles',
      data: {
        'displayName': displayName.trim(),
        'avatarEmoji': avatarEmoji.trim().isEmpty ? '🎮' : avatarEmoji.trim(),
      },
    );
    final list = raw['profiles'] as List<dynamic>? ?? const [];
    return list
        .map((e) => PlayerProfileModel.fromJson(e as Map<String, dynamic>))
        .toList();
  }

  Future<List<PlayerProfileModel>> switchProfile(String profileId) async {
    final raw = await _api.post<Map<String, dynamic>>('/profiles/$profileId/switch');
    final active = _asMap(raw['activeProfile']);
    final nextId = active?['profileId']?.toString() ?? profileId;
    await _storage.saveActiveProfileId(nextId);
    _api.clearReadCache();
    final list = raw['profiles'] as List<dynamic>? ?? const [];
    return list
        .map((e) => PlayerProfileModel.fromJson(e as Map<String, dynamic>))
        .toList();
  }

  Future<void> logout() async {
    final refreshToken = await _storage.getRefreshToken();
    try {
      await _api.post<dynamic>(
        '/auth/logout',
        data: {
          if (refreshToken != null && refreshToken.isNotEmpty)
            'refreshToken': refreshToken,
        },
      );
    } catch (_) {
      // Clear local session even if server unreachable
    }
    await _storage.clearTokens();
    _api.clearReadCache();
  }
}
