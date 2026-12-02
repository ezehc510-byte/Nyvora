import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../core/network/fd53_api_client.dart';
import '../core/network/ws_client.dart';
import '../core/storage/secure_token_storage.dart';
import '../models/card_model.dart';
import '../models/chat_message_model.dart';
import '../models/config_model.dart';
import '../models/notification_model.dart';
import '../models/user_model.dart';
import '../models/wallet_model.dart';
import '../services/auth_service.dart';
import '../services/chat_service.dart';
import '../services/game_service.dart';
import '../services/push_and_admin_service.dart';
import '../services/wallet_service.dart';

final tokenStorageProvider = Provider<SecureTokenStorage>((ref) {
  return SecureTokenStorage();
});

final apiClientProvider = Provider<Fd53ApiClient>((ref) {
  return Fd53ApiClient(
    tokenStorage: ref.watch(tokenStorageProvider),
    onUnauthorized: () {
      ref.read(authStateProvider.notifier).clearSession();
    },
  );
});

final wsClientProvider = Provider<WsClient>((ref) {
  final client = WsClient(tokenStorage: ref.watch(tokenStorageProvider));
  ref.onDispose(() => client.dispose());
  return client;
});

final authServiceProvider = Provider<AuthService>((ref) {
  return AuthService(
    apiClient: ref.watch(apiClientProvider),
    tokenStorage: ref.watch(tokenStorageProvider),
  );
});

final gameServiceProvider = Provider<GameService>((ref) {
  return GameService(apiClient: ref.watch(apiClientProvider));
});

final walletServiceProvider = Provider<WalletService>((ref) {
  return WalletService(apiClient: ref.watch(apiClientProvider));
});

final chatServiceProvider = Provider<ChatService>((ref) {
  return ChatService(apiClient: ref.watch(apiClientProvider));
});

final notificationServiceProvider = Provider<NotificationService>((ref) {
  return NotificationService(apiClient: ref.watch(apiClientProvider));
});

final pushServiceProvider = Provider<PushNotificationService>((ref) {
  return PushNotificationService(apiClient: ref.watch(apiClientProvider));
});

final adminServiceProvider = Provider<AdminService>((ref) {
  return AdminService(apiClient: ref.watch(apiClientProvider));
});

final connectivityStreamProvider = StreamProvider<bool>((ref) async* {
  final connectivity = Connectivity();
  final initial = await connectivity.checkConnectivity();
  yield !initial.contains(ConnectivityResult.none);
  await for (final results in connectivity.onConnectivityChanged) {
    yield !results.contains(ConnectivityResult.none);
  }
});

enum AuthStatus { unknown, onboarding, newUser, unauthenticated, authenticated }

class AuthState {
  const AuthState({
    required this.status,
    this.user,
    this.error,
    this.errorCode,
    this.isLoading = false,
    this.splashDelayed = false,
  });

  final AuthStatus status;
  final UserModel? user;
  final String? error;
  final String? errorCode;
  final bool isLoading;
  final bool splashDelayed;

  AuthState copyWith({
    AuthStatus? status,
    UserModel? user,
    String? error,
    String? errorCode,
    bool? isLoading,
    bool? splashDelayed,
  }) {
    return AuthState(
      status: status ?? this.status,
      user: user ?? this.user,
      error: error,
      errorCode: errorCode,
      isLoading: isLoading ?? this.isLoading,
      splashDelayed: splashDelayed ?? this.splashDelayed,
    );
  }
}

class AuthNotifier extends StateNotifier<AuthState> {
  AuthNotifier(
    this._authService,
    this._storage,
    this._pushService,
    this._apiClient,
  ) : super(const AuthState(status: AuthStatus.unknown));

  final AuthService _authService;
  final SecureTokenStorage _storage;
  final PushNotificationService _pushService;
  final Fd53ApiClient _apiClient;
  String? _lastEmittedErrorKey;
  bool _bootstrapping = false;

  void clearError() {
    _lastEmittedErrorKey = null;
    if (state.error != null || state.errorCode != null) {
      state = state.copyWith(error: null, errorCode: null);
    }
  }

  Future<void> bootstrap() async {
    if (_bootstrapping) return;
    _bootstrapping = true;
    state = const AuthState(status: AuthStatus.unknown, splashDelayed: false);
    try {
      var attempts = 0;
      while (true) {
        final ready = await _apiClient.checkBackendReady();
        if (!ready) {
          attempts += 1;
          if (attempts >= 6 && !state.splashDelayed) {
            state = const AuthState(
              status: AuthStatus.unknown,
              splashDelayed: true,
            );
          }
          await Future<void>.delayed(const Duration(seconds: 4));
          continue;
        }

        try {
          final seenOnboarding = await _storage.hasSeenOnboarding();
          final user = await _authService.restoreSession();
          if (user != null) {
            _lastEmittedErrorKey = null;
            state = AuthState(status: AuthStatus.authenticated, user: user);
            await _pushService.initialize();
            return;
          }
          state = AuthState(
            status: seenOnboarding
                ? AuthStatus.unauthenticated
                : AuthStatus.newUser,
          );
          return;
        } on ApiException catch (e) {
          if (e.isSleepingBackend) {
            attempts += 1;
            if (attempts >= 6 && !state.splashDelayed) {
              state = const AuthState(
                status: AuthStatus.unknown,
                splashDelayed: true,
              );
            }
            await Future<void>.delayed(const Duration(seconds: 4));
            continue;
          }
          final seenOnboarding = await _storage.hasSeenOnboarding();
          state = AuthState(
            status: seenOnboarding
                ? AuthStatus.unauthenticated
                : AuthStatus.newUser,
          );
          return;
        }
      }
    } finally {
      _bootstrapping = false;
    }
  }

  Future<void> completeOnboarding() async {
    await _storage.setOnboardingSeen();
    state = const AuthState(status: AuthStatus.unauthenticated);
  }

  Future<bool> login(String email, String password) async {
    if (state.isLoading) return false;
    final attemptKey = 'login:${email.trim().toLowerCase()}:${password.length}';
    state = state.copyWith(isLoading: true, error: state.error, errorCode: state.errorCode);
    try {
      final session = await _authService.login(email: email, password: password);
      _lastEmittedErrorKey = null;
      state = AuthState(status: AuthStatus.authenticated, user: session.user);
      await _pushService.initialize();
      return true;
    } catch (e) {
      final msg = e is ApiException ? e.message : e.toString();
      final code = e is ApiException ? e.code : null;
      final dedupKey = '$attemptKey::$msg';
      if (_lastEmittedErrorKey == dedupKey && state.error == msg) {
        state = state.copyWith(isLoading: false, error: state.error, errorCode: code);
      } else {
        _lastEmittedErrorKey = dedupKey;
        state = state.copyWith(isLoading: false, error: msg, errorCode: code);
      }
      return false;
    }
  }

  Future<bool> signUp({
    required String username,
    required String email,
    required String password,
    String? phone,
    String? countryCode,
    bool ageVerified = false,
  }) async {
    if (state.isLoading) return false;
    final attemptKey = 'signup:${email.trim().toLowerCase()}:${username.trim()}';
    state = state.copyWith(isLoading: true, error: state.error, errorCode: state.errorCode);
    try {
      final session = await _authService.signUp(
        username: username,
        email: email,
        password: password,
        phone: phone,
        countryCode: countryCode,
        ageVerified: ageVerified,
      );
      _lastEmittedErrorKey = null;
      state = AuthState(status: AuthStatus.authenticated, user: session.user);
      await _pushService.initialize();
      return true;
    } catch (e) {
      final msg = e is ApiException ? e.message : e.toString();
      final code = e is ApiException ? e.code : null;
      final dedupKey = '$attemptKey::$msg';
      if (_lastEmittedErrorKey == dedupKey && state.error == msg) {
        state = state.copyWith(isLoading: false, error: state.error, errorCode: code);
      } else {
        _lastEmittedErrorKey = dedupKey;
        state = state.copyWith(isLoading: false, error: msg, errorCode: code);
      }
      return false;
    }
  }

  Future<bool> exchangeGoogleHandoff(String handoffCode) async {
    if (state.isLoading) return false;
    state = state.copyWith(isLoading: true, error: null, errorCode: null);
    try {
      final session = await _authService.exchangeGoogleHandoff(handoffCode);
      _lastEmittedErrorKey = null;
      state = AuthState(status: AuthStatus.authenticated, user: session.user);
      await _pushService.initialize();
      return true;
    } catch (e) {
      final msg = e is ApiException ? e.message : e.toString();
      final code = e is ApiException ? e.code : null;
      state = state.copyWith(isLoading: false, error: msg, errorCode: code);
      return false;
    }
  }

  Future<bool> signInWithGoogleIdToken(String idToken) async {
    if (state.isLoading) return false;
    state = state.copyWith(isLoading: true, error: null, errorCode: null);
    try {
      final session = await _authService.signInWithGoogleIdToken(idToken);
      _lastEmittedErrorKey = null;
      state = AuthState(status: AuthStatus.authenticated, user: session.user);
      await _pushService.initialize();
      return true;
    } catch (e) {
      final msg = e is ApiException ? e.message : e.toString();
      final code = e is ApiException ? e.code : null;
      state = state.copyWith(isLoading: false, error: msg, errorCode: code);
      return false;
    }
  }

  Future<void> refreshProfile() async {
    final user = await _authService.restoreSession();
    if (user != null) {
      state = AuthState(status: AuthStatus.authenticated, user: user);
    }
  }

  Future<void> updateProfile({
    String? username,
    String? phone,
    String? avatarEmoji,
    bool? pushEnabled,
  }) async {
    final updated = await _authService.updateProfile(
      username: username,
      phone: phone,
      avatarEmoji: avatarEmoji,
      pushEnabled: pushEnabled,
    );
    state = AuthState(status: AuthStatus.authenticated, user: updated);
  }

  void updateActiveProfileId(String profileId) {
    final u = state.user;
    if (u == null) return;
    state = AuthState(
      status: AuthStatus.authenticated,
      user: u.copyWith(activeProfileId: profileId),
    );
  }

  Future<void> logout() async {
    _lastEmittedErrorKey = null;
    await _authService.logout();
    state = const AuthState(status: AuthStatus.unauthenticated);
  }

  void clearSession() {
    _lastEmittedErrorKey = null;
    state = const AuthState(status: AuthStatus.unauthenticated);
  }
}

final authStateProvider = StateNotifierProvider<AuthNotifier, AuthState>((ref) {
  return AuthNotifier(
    ref.watch(authServiceProvider),
    ref.watch(tokenStorageProvider),
    ref.watch(pushServiceProvider),
    ref.watch(apiClientProvider),
  );
});

final optimisticLocaleProvider =
    StateProvider<({String countryCode, String currencyCode})?>((ref) => null);

final rawConfigProvider = FutureProvider<PlatformConfigModel>((ref) async {
  return ref.watch(gameServiceProvider).fetchConfig();
});

final configProvider = Provider<AsyncValue<PlatformConfigModel>>((ref) {
  final rawAsync = ref.watch(rawConfigProvider);
  final opt = ref.watch(optimisticLocaleProvider);
  if (opt == null) return rawAsync;
  return rawAsync.whenData((cfg) {
    final targetCountry = cfg.supportedCountries.firstWhere(
      (c) => c.countryCode == opt.countryCode,
      orElse: () => CountryCurrencyOption(
        countryCode: opt.countryCode,
        countryName: opt.countryCode,
        currencyCode: opt.currencyCode,
        currencySymbol: opt.currencyCode,
        locale: 'en-US',
        decimals: 2,
        flag: '🌍',
        regulatoryBody: 'Local Regulator',
        complianceNote: '',
        realMoneyEnabled: false,
        complianceStatus: 'unsupported',
        minAge: 18,
      ),
    );
    return cfg.copyWith(
      activeCountry: opt.countryCode,
      activeCurrency: opt.currencyCode,
      countryRule: CountryRuleModel(
        countryCode: targetCountry.countryCode,
        realMoneyEnabled: targetCountry.realMoneyEnabled,
        complianceStatus: targetCountry.complianceStatus,
        minAge: targetCountry.minAge,
        kycThresholdNgn: targetCountry.kycThresholdNgn ?? cfg.defaultKycThresholdNgn,
        regulatoryBody: targetCountry.regulatoryBody,
        complianceNote: targetCountry.complianceNote,
      ),
    );
  });
});

Future<void> selectCountryCurrencyAndRefresh(
  WidgetRef ref, {
  required String countryCode,
  required String currencyCode,
}) async {
  final cc = countryCode.trim().toUpperCase();
  final cur = currencyCode.trim().toUpperCase();

  // Instant optimistic UI switch across all watching widgets
  ref.read(optimisticLocaleProvider.notifier).state = (
    countryCode: cc,
    currencyCode: cur,
  );
  await ref.read(tokenStorageProvider).saveLocale(
        countryCode: cc,
        currencyCode: cur,
      );
  ref.read(apiClientProvider).clearReadCache();

  final auth = ref.read(authStateProvider);
  if (auth.status == AuthStatus.authenticated) {
    try {
      await ref.read(gameServiceProvider).updatePreferences(
            countryCode: cc,
            currencyCode: cur,
          );
    } catch (_) {
      // Headers still enforce the new country immediately on all requests
    }
  }
  ref.invalidate(rawConfigProvider);
  ref.invalidate(cardsProvider);
  ref.invalidate(walletProvider);
  ref.invalidate(winnersProvider);
  ref.invalidate(profilesProvider);

  // Clear optimistic override once fresh server config resolves
  try {
    await ref.read(rawConfigProvider.future);
  } finally {
    ref.read(optimisticLocaleProvider.notifier).state = null;
  }
}

final profilesProvider = FutureProvider<List<PlayerProfileModel>>((ref) async {
  final auth = ref.watch(authStateProvider);
  if (auth.status != AuthStatus.authenticated) return const [];
  return ref.watch(authServiceProvider).fetchProfiles();
});

Future<void> switchActiveProfileAndRefresh(
  WidgetRef ref, {
  required String profileId,
}) async {
  await ref.read(authServiceProvider).switchProfile(profileId);
  ref.read(authStateProvider.notifier).updateActiveProfileId(profileId);
  ref.invalidate(profilesProvider);
  ref.invalidate(walletProvider);
  ref.invalidate(cardsProvider);
  ref.invalidate(notificationsProvider);
}

final cardsProvider = FutureProvider<List<NyvoraCardModel>>((ref) async {
  return ref.watch(gameServiceProvider).fetchCards();
});

final cardDetailProvider =
    FutureProvider.family<NyvoraCardModel, String>((ref, cardId) async {
  return ref.watch(gameServiceProvider).fetchCardDetail(cardId);
});

final walletProvider = FutureProvider<WalletSummaryModel>((ref) async {
  return ref.watch(walletServiceProvider).fetchWallet();
});

final notificationsProvider =
    FutureProvider<List<NotificationModel>>((ref) async {
  return ref.watch(notificationServiceProvider).fetchNotifications();
});

final ownerMessagesProvider =
    FutureProvider<List<Map<String, dynamic>>>((ref) async {
  final auth = ref.watch(authStateProvider);
  if (auth.status != AuthStatus.authenticated) return const [];
  return ref.watch(adminServiceProvider).fetchOwnerMessages();
});

final winnersProvider = FutureProvider<List<WinnerModel>>((ref) async {
  return ref.watch(gameServiceProvider).fetchWinners();
});

final chatMessagesProvider =
    FutureProvider.family<List<ChatMessageModel>, String>((ref, cardId) async {
  return ref.watch(chatServiceProvider).fetchMessages(cardId);
});

final activeChatAdsProvider = FutureProvider<List<Map<String, dynamic>>>((ref) async {
  return ref.watch(chatServiceProvider).fetchActiveAds();
});

