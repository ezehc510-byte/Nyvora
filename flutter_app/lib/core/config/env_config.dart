class EnvConfig {
  EnvConfig._();

  static const String apiBaseUrl = String.fromEnvironment(
    'NYVORA_API_BASE_URL',
    defaultValue: '',
  );

  static const String wsUrl = String.fromEnvironment(
    'NYVORA_WS_URL',
    defaultValue: '',
  );

  static const String environment = String.fromEnvironment(
    'NYVORA_ENV',
    defaultValue: 'development',
  );

  static const String supportEmail = String.fromEnvironment(
    'NYVORA_SUPPORT_EMAIL',
    defaultValue: 'support@nyvora.app',
  );

  static bool get isConfigured => apiBaseUrl.trim().isNotEmpty;

  static String get resolvedApiBaseUrl {
    if (apiBaseUrl.trim().isEmpty) {
      throw StateError(
        'NYVORA_API_BASE_URL is not configured. Run with '
        '--dart-define-from-file=.env or pass --dart-define=NYVORA_API_BASE_URL=...',
      );
    }
    return apiBaseUrl.replaceAll(RegExp(r'/+$'), '');
  }

  static String get resolvedWsUrl {
    if (wsUrl.trim().isNotEmpty) {
      return wsUrl.replaceAll(RegExp(r'/+$'), '');
    }
    final base = resolvedApiBaseUrl;
    return base
        .replaceFirst(RegExp(r'^https://'), 'wss://')
        .replaceFirst(RegExp(r'^http://'), 'ws://')
        .replaceFirst(RegExp(r'/api/v1$'), '/ws');
  }
}
