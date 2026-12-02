import 'dart:async';
import 'dart:convert';
import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import '../config/env_config.dart';
import '../storage/secure_token_storage.dart';

class ApiException implements Exception {
  ApiException({
    required this.message,
    this.statusCode,
    this.code,
    this.isFormatError = false,
    this.suppressNotice = false,
    this.retryAfterSeconds,
  });

  final String message;
  final int? statusCode;
  final String? code;
  final bool isFormatError;
  final bool suppressNotice;
  final int? retryAfterSeconds;

  bool get isSleepingBackend {
    final lowerMsg = message.toLowerCase();
    final upperCode = (code ?? '').toUpperCase();
    return upperCode == 'SANDBOX_NOT_RUNNING' ||
        upperCode == 'BACKEND_STARTING' ||
        upperCode == 'NETWORK_ERROR' ||
        statusCode == 503 ||
        statusCode == 502 ||
        statusCode == 504 ||
        lowerMsg.contains('starting server') ||
        lowerMsg.contains('sandbox_not_running') ||
        lowerMsg.contains('starting up');
  }

  @override
  String toString() => message;
}

class _CachedResponseEntry {
  _CachedResponseEntry({
    required this.data,
    required this.cachedAt,
    required this.ttl,
  });

  final dynamic data;
  final DateTime cachedAt;
  final Duration ttl;

  bool get isFresh => DateTime.now().difference(cachedAt) < ttl;
}

class Fd53ApiClient {
  Fd53ApiClient({
    required SecureTokenStorage tokenStorage,
    void Function()? onUnauthorized,
  })  : _tokenStorage = tokenStorage,
        _onUnauthorized = onUnauthorized {
    _dio = Dio(
      BaseOptions(
        baseUrl: EnvConfig.resolvedApiBaseUrl,
        connectTimeout: const Duration(seconds: 15),
        receiveTimeout: const Duration(seconds: 20),
        headers: const {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
        },
      ),
    );

    _refreshDio = Dio(
      BaseOptions(
        baseUrl: EnvConfig.resolvedApiBaseUrl,
        connectTimeout: const Duration(seconds: 12),
        receiveTimeout: const Duration(seconds: 15),
        headers: const {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
        },
      ),
    );

    _dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) async {
          final token = await _tokenStorage.getAccessToken();
          if (token != null && token.isNotEmpty) {
            options.headers['Authorization'] = 'Bearer $token';
          }
          final countryCode = await _tokenStorage.getCountryCode();
          final currencyCode = await _tokenStorage.getCurrencyCode();
          final activeProfileId = await _tokenStorage.getActiveProfileId();
          if (countryCode != null && countryCode.isNotEmpty) {
            options.headers['x-nyvora-country'] = countryCode;
          }
          if (currencyCode != null && currencyCode.isNotEmpty) {
            options.headers['x-nyvora-currency'] = currencyCode;
          }
          if (activeProfileId != null && activeProfileId.isNotEmpty) {
            options.headers['x-nyvora-profile'] = activeProfileId;
          }
          options.headers['x-nyvora-screen'] = _currentScreen;
          handler.next(options);
        },
        onResponse: (response, handler) {
          final rawData = response.data;
          if (rawData is String) {
            final trimmed = rawData.trim();
            if (trimmed.isNotEmpty) {
              try {
                response.data = jsonDecode(trimmed);
              } catch (_) {
                logDiagnosticOnce('FD53:${response.requestOptions.path}', trimmed);
                final isHtml = isHtmlLikeResponse(trimmed);
                handler.reject(
                  DioException(
                    requestOptions: response.requestOptions,
                    response: response,
                    type: DioExceptionType.badResponse,
                    error: ApiException(
                      message: isHtml
                          ? 'Server returned HTML instead of JSON (HTTP ${response.statusCode}).'
                          : 'Server returned invalid non-JSON response (HTTP ${response.statusCode}).',
                      statusCode: response.statusCode,
                      code: isHtml ? 'upstream_html_response' : 'upstream_non_json',
                      isFormatError: true,
                    ),
                  ),
                );
                return;
              }
            }
          }
          if (response.data is Map) {
            final map = Map<String, dynamic>.from(response.data as Map);
            if (map['ok'] == false || map['success'] == false) {
              final extracted = extractMessageAndCode(map, response.statusCode);
              handler.reject(
                DioException(
                  requestOptions: response.requestOptions,
                  response: response,
                  type: DioExceptionType.badResponse,
                  error: ApiException(
                    message: extracted.$1,
                    statusCode: response.statusCode ?? 400,
                    code: extracted.$2,
                  ),
                ),
              );
              return;
            }
          }
          handler.next(response);
        },
        onError: (error, handler) async {
          final reqPath = error.requestOptions.path;
          final status = error.response?.statusCode;

          if (status == 429) {
            final retryAfterHeader =
                error.response?.headers.value('retry-after');
            final parsedRetry = int.tryParse(retryAfterHeader ?? '') ?? 15;
            final cappedRetry = parsedRetry.clamp(3, 45);
            _rateLimitCooldownUntil =
                DateTime.now().add(Duration(seconds: cappedRetry));
            debugPrint(
              '[Nyvora Traffic] 429 rate_limited endpoint=$reqPath screen=$_currentScreen retryAfter=${cappedRetry}s',
            );
          }

          final isAuthCredentialRoute = reqPath.contains('/auth/login') ||
              reqPath.contains('/auth/signup') ||
              reqPath.contains('/auth/register') ||
              reqPath.contains('/auth/refresh') ||
              reqPath.contains('/auth/google');

          final alreadyRetried = error.requestOptions.extra['_retriedAuth'] == true;
          if (status == 401 && !isAuthCredentialRoute && !alreadyRetried) {
            final refreshStatus = await _tryRefreshSessionDetailed();
            if (refreshStatus == 1) {
              final nextToken = await _tokenStorage.getAccessToken();
              final cloneOptions = error.requestOptions;
              cloneOptions.extra['_retriedAuth'] = true;
              if (nextToken != null && nextToken.isNotEmpty) {
                cloneOptions.headers['Authorization'] = 'Bearer $nextToken';
              }
              try {
                final retryResponse = await _dio.fetch<dynamic>(cloneOptions);
                handler.resolve(retryResponse);
                return;
              } catch (retryErr) {
                if (retryErr is DioException) {
                  handler.next(retryErr);
                  return;
                }
              }
            } else if (refreshStatus == -1) {
              await _tokenStorage.clearTokens();
              clearReadCache();
              _onUnauthorized?.call();
            }
          } else if (status == 401 && !isAuthCredentialRoute && alreadyRetried) {
            await _tokenStorage.clearTokens();
            clearReadCache();
            _onUnauthorized?.call();
          }
          handler.next(error);
        },
      ),
    );
  }

  late final Dio _dio;
  late final Dio _refreshDio;
  final SecureTokenStorage _tokenStorage;
  final void Function()? _onUnauthorized;

  static String _currentScreen = 'App';
  static void setScreenName(String screen) {
    if (screen.trim().isNotEmpty) {
      _currentScreen = screen.trim();
    }
  }

  static final Set<String> _loggedSnippets = <String>{};
  final Map<String, Future<dynamic>> _inFlightGets = <String, Future<dynamic>>{};
  final Map<String, _CachedResponseEntry> _readCache = <String, _CachedResponseEntry>{};
  Future<bool>? _refreshFuture;
  DateTime? _rateLimitCooldownUntil;
  DateTime? _lastRateLimitNoticeAt;

  void clearReadCache() {
    _readCache.clear();
  }

  bool get isInRateLimitCooldown {
    final until = _rateLimitCooldownUntil;
    if (until == null) return false;
    return DateTime.now().isBefore(until);
  }

  bool shouldShowRateLimitNotice() {
    final now = DateTime.now();
    if (_lastRateLimitNoticeAt != null &&
        now.difference(_lastRateLimitNoticeAt!) < const Duration(seconds: 15)) {
      return false;
    }
    _lastRateLimitNoticeAt = now;
    return true;
  }

  Duration _ttlForPath(String path) {
    if (path.startsWith('/config') ||
        path == '/cards' ||
        path.startsWith('/winners') ||
        path.startsWith('/profiles')) {
      return const Duration(seconds: 6);
    }
    return const Duration(milliseconds: 2500);
  }

  Future<bool> checkBackendReady() async {
    try {
      final response = await _refreshDio.get<dynamic>('/readyz');
      final raw = response.data is String
          ? jsonDecode(response.data as String)
          : response.data;
      if (raw is Map) {
        return raw['ready'] == true || raw['ok'] == true;
      }
      return response.statusCode == 200;
    } catch (_) {
      return false;
    }
  }

  /// Returns 1 on success, -1 on definitive rejection (401/403), 0 on sleeping/network transient failure.
  Future<int> _tryRefreshSessionDetailed() async {
    try {
      final refreshToken = await _tokenStorage.getRefreshToken();
      if (refreshToken == null || refreshToken.trim().isEmpty) {
        return -1;
      }
      final response = await _refreshDio.post<dynamic>(
        '/auth/refresh',
        data: {'refreshToken': refreshToken.trim()},
      );
      final raw = response.data is String
          ? jsonDecode(response.data as String)
          : response.data;
      if (raw is! Map) return 0;
      final map = Map<String, dynamic>.from(raw);
      if (map['ok'] == false) return -1;
      final nextToken = (map['token'] ?? map['accessToken'] ?? '').toString().trim();
      final nextRefresh = (map['refreshToken'] ?? '').toString().trim();
      if (nextToken.isEmpty) return -1;
      await _tokenStorage.saveTokens(
        accessToken: nextToken,
        refreshToken: nextRefresh.isNotEmpty ? nextRefresh : refreshToken,
      );
      if (map['user'] is Map) {
        await _tokenStorage.saveCachedUserJson(jsonEncode(map['user']));
      }
      clearReadCache();
      return 1;
    } on DioException catch (e) {
      final sc = e.response?.statusCode;
      if (sc == 401 || sc == 403) return -1;
      return 0;
    } catch (e) {
      debugPrint('[Nyvora Auth] Refresh attempt failed: $e');
      return 0;
    }
  }

  Future<bool> tryRefreshSession() {
    final active = _refreshFuture;
    if (active != null) return active;

    final future = () async {
      try {
        return await _tryRefreshSessionDetailed() == 1;
      } finally {
        _refreshFuture = null;
      }
    }();

    _refreshFuture = future;
    return future;
  }

  static bool isHtmlLikeResponse(String raw) {
    final lower = raw.trim().toLowerCase();
    return lower.startsWith('<!doctype') ||
        lower.startsWith('<html') ||
        lower.contains('<html') ||
        lower.contains('</html>');
  }

  static String sanitizeSnippet(String raw, {int maxLen = 220}) {
    final collapsed = raw.replaceAll(RegExp(r'\s+'), ' ').trim();
    if (collapsed.length <= maxLen) return collapsed;
    return '${collapsed.substring(0, maxLen)}...';
  }

  static void logDiagnosticOnce(String scope, String raw) {
    final snippet = sanitizeSnippet(raw);
    final key = '$scope:${snippet.length > 100 ? snippet.substring(0, 100) : snippet}';
    if (_loggedSnippets.contains(key)) return;
    _loggedSnippets.add(key);
    debugPrint('[$scope] Invalid/non-JSON response snippet: $snippet');
  }

  Future<T> get<T>(
    String path, {
    Map<String, dynamic>? queryParameters,
    T Function(dynamic data)? parser,
    bool forceRefresh = false,
  }) async {
    final country = await _tokenStorage.getCountryCode() ?? '';
    final currency = await _tokenStorage.getCurrencyCode() ?? '';
    final profile = await _tokenStorage.getActiveProfileId() ?? '';
    final sortedQuery = queryParameters == null
        ? ''
        : (queryParameters.entries.toList()
              ..sort((a, b) => a.key.compareTo(b.key)))
            .map((e) => '${e.key}=${e.value}')
            .join('&');
    final cacheKey = '$path?$sortedQuery|$country|$currency|$profile';

    final cached = _readCache[cacheKey];
    if (!forceRefresh && cached != null && cached.isFresh) {
      return parser != null ? parser(cached.data) : cached.data as T;
    }

    if (isInRateLimitCooldown && cached != null) {
      return parser != null ? parser(cached.data) : cached.data as T;
    }

    if (isInRateLimitCooldown && cached == null) {
      final secs = _rateLimitCooldownUntil!
          .difference(DateTime.now())
          .inSeconds
          .clamp(1, 45);
      final show = shouldShowRateLimitNotice();
      throw ApiException(
        message: 'Too many requests. Please wait ${secs}s before retrying.',
        statusCode: 429,
        code: 'rate_limited',
        retryAfterSeconds: secs,
        suppressNotice: !show,
      );
    }

    final existing = _inFlightGets[cacheKey];
    if (existing != null) {
      final data = await existing;
      return parser != null ? parser(data) : data as T;
    }

    final reqFuture = () async {
      try {
        final response = await _dio.get<dynamic>(
          path,
          queryParameters: queryParameters,
        );
        _readCache[cacheKey] = _CachedResponseEntry(
          data: response.data,
          cachedAt: DateTime.now(),
          ttl: _ttlForPath(path),
        );
        return response.data;
      } on DioException catch (e) {
        if (e.response?.statusCode == 429 && cached != null) {
          return cached.data;
        }
        throw _mapError(e);
      } finally {
        _inFlightGets.remove(cacheKey);
      }
    }();

    _inFlightGets[cacheKey] = reqFuture;
    final data = await reqFuture;
    return parser != null ? parser(data) : data as T;
  }

  Future<T> post<T>(
    String path, {
    Object? data,
    T Function(dynamic data)? parser,
  }) async {
    try {
      final response = await _dio.post<dynamic>(path, data: data);
      clearReadCache();
      return parser != null ? parser(response.data) : response.data as T;
    } on DioException catch (e) {
      throw _mapError(e);
    }
  }

  Future<T> patch<T>(
    String path, {
    Object? data,
    T Function(dynamic data)? parser,
  }) async {
    try {
      final response = await _dio.patch<dynamic>(path, data: data);
      clearReadCache();
      return parser != null ? parser(response.data) : response.data as T;
    } on DioException catch (e) {
      throw _mapError(e);
    }
  }

  ApiException _mapError(DioException e) {
    if (e.error is ApiException) {
      return e.error as ApiException;
    }
    if (e.type == DioExceptionType.connectionTimeout ||
        e.type == DioExceptionType.receiveTimeout ||
        e.type == DioExceptionType.connectionError) {
      return ApiException(
        message: 'Unable to reach Nyvora servers. Check your connection.',
        code: 'NETWORK_ERROR',
      );
    }
    final status = e.response?.statusCode;
    final body = e.response?.data;
    final parsed = extractMessageAndCode(body, status);
    final is429 = status == 429 || parsed.$2 == 'rate_limited';
    return ApiException(
      message: parsed.$1,
      statusCode: status,
      code: parsed.$2,
      isFormatError: parsed.$3,
      suppressNotice: is429 ? !shouldShowRateLimitNotice() : false,
    );
  }

  static (String, String?, bool) extractMessageAndCode(dynamic body, int? status) {
    if (body is String && body.trim().isNotEmpty) {
      final trimmed = body.trim();
      try {
        final decoded = jsonDecode(trimmed);
        if (decoded is Map) {
          return extractMessageAndCode(decoded, status);
        }
      } catch (_) {
        // non-JSON plain text or HTML
      }
      logDiagnosticOnce('FD53Error:$status', trimmed);
      if (isHtmlLikeResponse(trimmed)) {
        return (
          'Server returned an unexpected HTML page (HTTP ${status ?? 502}).',
          'upstream_html_response',
          true,
        );
      }
      return (sanitizeSnippet(trimmed), null, false);
    }
    if (body is! Map) {
      return ('Request failed (HTTP ${status ?? 'network'})', null, false);
    }

    final parts = <String>[];
    String? code = body['code']?.toString();
    final err = body['error'];
    if (err is String && err.trim().isNotEmpty) {
      parts.add(err.trim());
    } else if (err is Map) {
      code = err['code']?.toString() ?? code;
      final msg = err['message']?.toString() ?? err['msg']?.toString() ?? err['detail']?.toString();
      if (msg != null && msg.trim().isNotEmpty) {
        parts.add(msg.trim());
      } else if (code != null && code.isNotEmpty) {
        parts.add(code);
      }
      for (final key in ['details', 'errors', 'issues']) {
        final list = err[key];
        if (list is List) {
          for (final item in list) {
            final text = item is Map
                ? (item['message']?.toString() ?? jsonEncode(item))
                : item.toString();
            if (text.trim().isNotEmpty && !parts.contains(text.trim())) {
              parts.add(text.trim());
            }
          }
        }
      }
      final fieldErrors = err['fieldErrors'];
      if (fieldErrors is Map) {
        fieldErrors.forEach((k, v) {
          parts.add('$k: ${v is List ? v.join(', ') : v}');
        });
      }
    }

    for (final field in ['message', 'detail', 'error_description', 'reason']) {
      if (parts.isEmpty && body[field] != null && body[field].toString().trim().isNotEmpty) {
        parts.add(body[field].toString().trim());
      }
    }

    if (parts.isEmpty) {
      parts.add('Request failed (HTTP ${status ?? 400})');
    }
    return (parts.join(' — '), code, false);
  }
}
