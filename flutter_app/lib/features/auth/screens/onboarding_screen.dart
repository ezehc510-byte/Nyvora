import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/theme/nyvora_theme.dart';
import '../../../core/widgets/country_currency_sheet.dart';
import '../../../state/app_providers.dart';

class OnboardingScreen extends ConsumerStatefulWidget {
  const OnboardingScreen({super.key});

  @override
  ConsumerState<OnboardingScreen> createState() => _OnboardingScreenState();
}

class _OnboardingScreenState extends ConsumerState<OnboardingScreen> {
  final _controller = PageController();
  int _page = 0;

  static const _slides = [
    (
      preview: '1 💐',
      title: '1–100 Global Number Cards',
      body:
          'Every card displays prices and prizes in your local currency with live backend FX conversion and canonical NGN settlement.',
    ),
    (
      preview: '🏆 MEGA',
      title: 'Win ₦1B + 2013 Lexus RX 350',
      body:
          'Enter the 600,000-number Mega Jackpot for 3 winners: 1st cash jackpot, 2nd cash runner-up, and 3rd prize Foreign-used 2013 Lexus RX 350.',
    ),
    (
      preview: '🔒 💬',
      title: 'Hidden Draws & Live Chat',
      body:
          'Winning numbers stay hidden on FD53 until every slot fills. Discuss progress in card chatrooms with instant draw alerts.',
    ),
  ];

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final configAsync = ref.watch(configProvider);
    final activeOption = configAsync.valueOrNull?.activeCountryOption;

    return Scaffold(
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  OutlinedButton.icon(
                    onPressed: () => showCountryCurrencyPicker(context, ref),
                    style: OutlinedButton.styleFrom(
                      side: const BorderSide(color: NyvoraColors.border),
                      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                    ),
                    icon: Text(activeOption?.flag ?? '🌍'),
                    label: Text(
                      activeOption != null
                          ? '${activeOption.countryCode} · ${activeOption.currencyCode}'
                          : 'Detecting Region...',
                      style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700),
                    ),
                  ),
                  TextButton(
                    onPressed: () =>
                        ref.read(authStateProvider.notifier).completeOnboarding(),
                    child: const Text('Skip'),
                  ),
                ],
              ),
              Expanded(
                child: PageView.builder(
                  controller: _controller,
                  onPageChanged: (i) => setState(() => _page = i),
                  itemCount: _slides.length,
                  itemBuilder: (_, index) {
                    final item = _slides[index];
                    return Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Container(
                          width: 190,
                          height: 210,
                          decoration: BoxDecoration(
                            color: NyvoraColors.surface,
                            borderRadius: BorderRadius.circular(28),
                            border: Border.all(color: NyvoraColors.border),
                          ),
                          alignment: Alignment.center,
                          child: Text(
                            item.preview,
                            textAlign: TextAlign.center,
                            style: const TextStyle(
                              fontSize: 44,
                              fontWeight: FontWeight.w800,
                            ),
                          ),
                        ),
                        const SizedBox(height: 36),
                        Text(
                          item.title,
                          textAlign: TextAlign.center,
                          style: Theme.of(context).textTheme.headlineMedium,
                        ),
                        const SizedBox(height: 12),
                        Text(
                          item.body,
                          textAlign: TextAlign.center,
                          style: Theme.of(context).textTheme.bodyMedium,
                        ),
                      ],
                    );
                  },
                ),
              ),
              Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: List.generate(
                  _slides.length,
                  (i) => AnimatedContainer(
                    duration: const Duration(milliseconds: 200),
                    margin: const EdgeInsets.symmetric(horizontal: 4),
                    height: 6,
                    width: _page == i ? 24 : 6,
                    decoration: BoxDecoration(
                      color: _page == i
                          ? NyvoraColors.accent
                          : NyvoraColors.border,
                      borderRadius: BorderRadius.circular(99),
                    ),
                  ),
                ),
              ),
              const SizedBox(height: 24),
              ElevatedButton(
                onPressed: () {
                  if (_page < _slides.length - 1) {
                    _controller.nextPage(
                      duration: const Duration(milliseconds: 260),
                      curve: Curves.easeOutCubic,
                    );
                  } else {
                    ref.read(authStateProvider.notifier).completeOnboarding();
                  }
                },
                child: Text(_page == _slides.length - 1 ? 'Get Started' : 'Next'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
