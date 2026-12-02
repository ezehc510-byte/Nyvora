import 'package:flutter_secure_storage/flutter_secure_storage.dart';

class SecureTokenStorage {
  SecureTokenStorage({FlutterSecureStorage? storage})
      : _storage = storage ??
            const FlutterSecureStorage(
              aOptions: AndroidOptions(encryptedSharedPreferences: true),
              iOptions: IOSOptions(accessibility: KeychainAccessibility.first_unlock),
            );

  static const _accessTokenKey = 'nyvora_access_token';
  static const _refreshTokenKey = 'nyvora_refresh_token';
  static const _onboardingSeenKey = 'nyvora_onboarding_seen';
  static const _countryCodeKey = 'nyvora_country_code';
  static const _currencyCodeKey = 'nyvora_currency_code';
  static const _activeProfileIdKey = 'nyvora_active_profile_id';
  static const _cachedUserKey = 'nyvora_cached_user_json';

  final FlutterSecureStorage _storage;

  Future<void> saveTokens({
    required String accessToken,
    String? refreshToken,
  }) async {
    await _storage.write(key: _accessTokenKey, value: accessToken);
    if (refreshToken != null && refreshToken.isNotEmpty) {
      await _storage.write(key: _refreshTokenKey, value: refreshToken);
    }
  }

  Future<String?> getAccessToken() => _storage.read(key: _accessTokenKey);

  Future<String?> getRefreshToken() => _storage.read(key: _refreshTokenKey);

  Future<void> clearTokens() async {
    await _storage.delete(key: _accessTokenKey);
    await _storage.delete(key: _refreshTokenKey);
    await _storage.delete(key: _activeProfileIdKey);
    await _storage.delete(key: _cachedUserKey);
  }

  Future<void> setOnboardingSeen() =>
      _storage.write(key: _onboardingSeenKey, value: 'true');

  Future<bool> hasSeenOnboarding() async {
    final val = await _storage.read(key: _onboardingSeenKey);
    return val == 'true';
  }

  Future<void> saveLocale({
    required String countryCode,
    required String currencyCode,
  }) async {
    await _storage.write(key: _countryCodeKey, value: countryCode.toUpperCase());
    await _storage.write(key: _currencyCodeKey, value: currencyCode.toUpperCase());
  }

  Future<String?> getCountryCode() => _storage.read(key: _countryCodeKey);

  Future<String?> getCurrencyCode() => _storage.read(key: _currencyCodeKey);

  Future<void> saveActiveProfileId(String? profileId) async {
    if (profileId == null || profileId.trim().isEmpty) {
      await _storage.delete(key: _activeProfileIdKey);
    } else {
      await _storage.write(key: _activeProfileIdKey, value: profileId.trim());
    }
  }

  Future<String?> getActiveProfileId() => _storage.read(key: _activeProfileIdKey);

  Future<void> saveCachedUserJson(String? jsonStr) async {
    if (jsonStr == null || jsonStr.trim().isEmpty) {
      await _storage.delete(key: _cachedUserKey);
    } else {
      await _storage.write(key: _cachedUserKey, value: jsonStr);
    }
  }

  Future<String?> getCachedUserJson() => _storage.read(key: _cachedUserKey);
}
