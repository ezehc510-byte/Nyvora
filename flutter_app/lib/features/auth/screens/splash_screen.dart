import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/theme/nyvora_theme.dart';
import '../../../core/widgets/nyvora_logo.dart';
import '../../../state/app_providers.dart';

class SplashScreen extends ConsumerStatefulWidget {
  const SplashScreen({super.key});

  @override
  ConsumerState<SplashScreen> createState() => _SplashScreenState();
}

class _SplashScreenState extends ConsumerState<SplashScreen> {
  @override
  void initState() {
    super.initState();
    Future.microtask(() => ref.read(authStateProvider.notifier).bootstrap());
  }

  @override
  Widget build(BuildContext context) {
    final authState = ref.watch(authStateProvider);
    final isDelayed = authState.splashDelayed;

    return Scaffold(
      backgroundColor: NyvoraColors.background,
      body: Center(
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const NyvoraLogoWidget(
                size: 116,
                showWordmark: true,
                alignCenter: true,
                animateSplash: true,
                wordmarkFontSize: 30,
              ),
              const SizedBox(height: 32),
              const SizedBox(
                width: 24,
                height: 24,
                child: CircularProgressIndicator(
                  strokeWidth: 2.5,
                  color: NyvoraColors.accent,
                ),
              ),
              const SizedBox(height: 14),
              Text(
                isDelayed
                    ? 'Nyvora services are starting. Please wait a moment.'
                    : 'Starting secure services...',
                textAlign: TextAlign.center,
                style: const TextStyle(
                  color: NyvoraColors.textSecondary,
                  fontSize: 13,
                  fontWeight: FontWeight.w500,
                ),
              ),
              if (isDelayed) ...[
                const SizedBox(height: 16),
                ElevatedButton.icon(
                  onPressed: () =>
                      ref.read(authStateProvider.notifier).bootstrap(),
                  style: ElevatedButton.styleFrom(
                    minimumSize: const Size(140, 44),
                  ),
                  icon: const Icon(Icons.refresh_rounded, size: 18),
                  label: const Text('Retry'),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}
