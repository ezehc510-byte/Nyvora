import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../features/admin/screens/admin_panel_screen.dart';
import '../../features/auth/screens/login_screen.dart';
import '../../features/auth/screens/onboarding_screen.dart';
import '../../features/auth/screens/signup_screen.dart';
import '../../features/auth/screens/splash_screen.dart';
import '../../features/chat/screens/card_chatroom_screen.dart';
import '../../features/games/screens/checkout_screen.dart';
import '../../features/games/screens/game_detail_screen.dart';
import '../../features/games/screens/game_list_screen.dart';
import '../../features/home/screens/home_dashboard_screen.dart';
import '../../features/notifications/screens/notifications_screen.dart';
import '../../features/profile/screens/profile_screen.dart';
import '../../features/profile/screens/settings_screen.dart';
import '../../features/support/screens/support_screen.dart';
import '../../features/wallet/screens/deposit_screen.dart';
import '../../features/wallet/screens/wallet_screen.dart';
import '../../features/wallet/screens/withdraw_screen.dart';
import '../../features/winners/screens/winners_screen.dart';
import '../../state/app_providers.dart';
import '../network/fd53_api_client.dart';
import '../theme/nyvora_theme.dart';
import '../widgets/state_views.dart';

final appRouterProvider = Provider<GoRouter>((ref) {
  final authState = ref.watch(authStateProvider);

  return GoRouter(
    initialLocation: '/splash',
    redirect: (context, state) {
      final loc = state.matchedLocation;
      Fd53ApiClient.setScreenName(loc);
      if (authState.status == AuthStatus.unknown) {
        return loc == '/splash' ? null : '/splash';
      }
      if (authState.status == AuthStatus.onboarding) {
        return loc == '/onboarding' ? null : '/onboarding';
      }
      if (authState.status == AuthStatus.newUser) {
        final isAuthRoute = loc == '/signup' || loc == '/login';
        return isAuthRoute ? null : '/signup';
      }
      if (authState.status == AuthStatus.unauthenticated) {
        final isAuthRoute = loc == '/login' || loc == '/signup';
        return isAuthRoute ? null : '/login';
      }
      if (authState.status == AuthStatus.authenticated) {
        final isPublicRoute = loc == '/splash' ||
            loc == '/onboarding' ||
            loc == '/login' ||
            loc == '/signup';
        if (isPublicRoute) return '/home';
        if (loc == '/admin' && authState.user?.isOwner != true) {
          return '/home';
        }
      }
      return null;
    },
    routes: [
      GoRoute(path: '/splash', builder: (_, __) => const SplashScreen()),
      GoRoute(path: '/onboarding', builder: (_, __) => const OnboardingScreen()),
      GoRoute(path: '/login', builder: (_, __) => const LoginScreen()),
      GoRoute(path: '/signup', builder: (_, __) => const SignupScreen()),
      ShellRoute(
        builder: (context, state, child) => _MainShellScaffold(
          location: state.matchedLocation,
          child: child,
        ),
        routes: [
          GoRoute(path: '/home', builder: (_, __) => const HomeDashboardScreen()),
          GoRoute(path: '/games', builder: (_, __) => const GameListScreen()),
          GoRoute(path: '/wallet', builder: (_, __) => const WalletScreen()),
          GoRoute(path: '/winners', builder: (_, __) => const WinnersScreen()),
          GoRoute(path: '/profile', builder: (_, __) => const ProfileScreen()),
        ],
      ),
      GoRoute(
        path: '/cards/:cardId',
        builder: (_, state) =>
            GameDetailScreen(cardId: state.pathParameters['cardId']!),
      ),
      GoRoute(
        path: '/cards/:cardId/checkout',
        builder: (_, state) =>
            CheckoutScreen(cardId: state.pathParameters['cardId']!),
      ),
      GoRoute(
        path: '/cards/:cardId/chat',
        builder: (_, state) =>
            CardChatroomScreen(cardId: state.pathParameters['cardId']!),
      ),
      GoRoute(path: '/wallet/deposit', builder: (_, __) => const DepositScreen()),
      GoRoute(path: '/wallet/withdraw', builder: (_, __) => const WithdrawScreen()),
      GoRoute(
        path: '/notifications',
        builder: (_, __) => const NotificationsScreen(),
      ),
      GoRoute(path: '/settings', builder: (_, __) => const SettingsScreen()),
      GoRoute(path: '/support', builder: (_, __) => const SupportScreen()),
      GoRoute(path: '/admin', builder: (_, __) => const AdminPanelScreen()),
    ],
  );
});

class _MainShellScaffold extends ConsumerWidget {
  const _MainShellScaffold({
    required this.location,
    required this.child,
  });

  final String location;
  final Widget child;

  int get _currentIndex {
    if (location.startsWith('/games')) return 1;
    if (location.startsWith('/wallet')) return 2;
    if (location.startsWith('/winners')) return 3;
    if (location.startsWith('/profile')) return 4;
    return 0;
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final isOnline = ref.watch(connectivityStreamProvider).valueOrNull ?? true;

    return Scaffold(
      body: Column(
        children: [
          if (!isOnline) const SafeArea(bottom: false, child: OfflineBanner()),
          Expanded(child: child),
        ],
      ),
      bottomNavigationBar: NavigationBar(
        backgroundColor: NyvoraColors.surface,
        indicatorColor: NyvoraColors.accentSoft,
        selectedIndex: _currentIndex,
        onDestinationSelected: (index) {
          switch (index) {
            case 0:
              context.go('/home');
              break;
            case 1:
              context.go('/games');
              break;
            case 2:
              context.go('/wallet');
              break;
            case 3:
              context.go('/winners');
              break;
            case 4:
              context.go('/profile');
              break;
          }
        },
        destinations: const [
          NavigationDestination(
            icon: Icon(Icons.home_outlined),
            selectedIcon: Icon(Icons.home_rounded, color: NyvoraColors.accent),
            label: 'Home',
          ),
          NavigationDestination(
            icon: Icon(Icons.grid_view_outlined),
            selectedIcon: Icon(Icons.grid_view_rounded, color: NyvoraColors.accent),
            label: 'Cards',
          ),
          NavigationDestination(
            icon: Icon(Icons.account_balance_wallet_outlined),
            selectedIcon: Icon(
              Icons.account_balance_wallet_rounded,
              color: NyvoraColors.accent,
            ),
            label: 'Wallet',
          ),
          NavigationDestination(
            icon: Icon(Icons.emoji_events_outlined),
            selectedIcon: Icon(Icons.emoji_events_rounded, color: NyvoraColors.accent),
            label: 'Winners',
          ),
          NavigationDestination(
            icon: Icon(Icons.person_outline_rounded),
            selectedIcon: Icon(Icons.person_rounded, color: NyvoraColors.accent),
            label: 'Profile',
          ),
        ],
      ),
    );
  }
}
