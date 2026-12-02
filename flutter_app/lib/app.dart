import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'core/config/env_config.dart';
import 'core/router/app_router.dart';
import 'core/theme/nyvora_theme.dart';

class NyvoraApp extends ConsumerWidget {
  const NyvoraApp({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    if (!EnvConfig.isConfigured) {
      return MaterialApp(
        debugShowCheckedModeBanner: false,
        theme: NyvoraTheme.darkTheme,
        home: const Scaffold(
          body: Center(
            child: Padding(
              padding: EdgeInsets.all(24),
              child: Text(
                'Configuration error: NYVORA_API_BASE_URL must be supplied via --dart-define-from-file=.env',
                textAlign: TextAlign.center,
              ),
            ),
          ),
        ),
      );
    }

    final router = ref.watch(appRouterProvider);
    return MaterialApp.router(
      title: 'Nyvora',
      debugShowCheckedModeBanner: false,
      theme: NyvoraTheme.darkTheme,
      routerConfig: router,
    );
  }
}
