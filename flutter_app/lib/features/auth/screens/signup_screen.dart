import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:url_launcher/url_launcher.dart';
import '../../../core/theme/nyvora_theme.dart';
import '../../../core/widgets/country_currency_sheet.dart';
import '../../../core/widgets/nyvora_logo.dart';
import '../../../state/app_providers.dart';

class SignupScreen extends ConsumerStatefulWidget {
  const SignupScreen({super.key});

  @override
  ConsumerState<SignupScreen> createState() => _SignupScreenState();
}

class _SignupScreenState extends ConsumerState<SignupScreen> {
  final _formKey = GlobalKey<FormState>();
  final _usernameCtrl = TextEditingController();
  final _emailCtrl = TextEditingController();
  final _phoneCtrl = TextEditingController();
  final _passwordCtrl = TextEditingController();
  bool _ageVerified = true;
  bool _googleLoading = false;
  String? _localError;

  @override
  void dispose() {
    _usernameCtrl.dispose();
    _emailCtrl.dispose();
    _phoneCtrl.dispose();
    _passwordCtrl.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;
    if (!_ageVerified) {
      setState(() => _localError = 'You must confirm that you are 18+ years old.');
      return;
    }
    setState(() => _localError = null);
    final cfg = ref.read(configProvider).valueOrNull;
    await ref.read(authStateProvider.notifier).signUp(
          username: _usernameCtrl.text,
          email: _emailCtrl.text,
          password: _passwordCtrl.text,
          phone: _phoneCtrl.text,
          countryCode: cfg?.activeCountry,
          ageVerified: _ageVerified,
        );
  }

  Future<void> _continueWithGoogle() async {
    setState(() {
      _googleLoading = true;
      _localError = null;
    });
    try {
      final url =
          await ref.read(authServiceProvider).getGoogleAuthUrl(mode: 'signup');
      final launched = await launchUrl(
        Uri.parse(url),
        mode: LaunchMode.externalApplication,
      );
      if (!launched && mounted) {
        setState(() => _localError = 'Could not open Google sign-in window.');
      }
    } catch (e) {
      if (mounted) setState(() => _localError = e.toString());
    } finally {
      if (mounted) setState(() => _googleLoading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authStateProvider);
    final cfg = ref.watch(configProvider).valueOrNull;
    final activeCountry = cfg?.activeCountryOption;
    final errMsg = _localError ?? auth.error;
    final isDuplicateEmail = auth.errorCode == 'email_already_exists' ||
        (errMsg ?? '').toLowerCase().contains('already registered') ||
        (errMsg ?? '').toLowerCase().contains('already exists');

    return Scaffold(
      appBar: AppBar(title: const Text('Create account')),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(24),
          child: Form(
            key: _formKey,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const NyvoraLogoWidget(size: 40, showWordmark: true),
                const SizedBox(height: 16),
                Text(
                  'Join NyvoraFD53 Global',
                  style: Theme.of(context).textTheme.headlineMedium,
                ),
                const SizedBox(height: 8),
                Text(
                  'Create your player identity and multi-currency wallet on FD53.',
                  style: Theme.of(context).textTheme.bodyMedium,
                ),
                const SizedBox(height: 20),
                if (errMsg != null) ...[
                  Container(
                    width: double.infinity,
                    padding: const EdgeInsets.all(14),
                    decoration: BoxDecoration(
                      color: NyvoraColors.danger.withValues(alpha: 0.14),
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(
                        color: NyvoraColors.danger.withValues(alpha: 0.45),
                      ),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          errMsg,
                          style: const TextStyle(color: NyvoraColors.danger),
                        ),
                        if (isDuplicateEmail) ...[
                          const SizedBox(height: 8),
                          const Text(
                            'One login is used per email. To create another player identity under that email, sign in and add a Sub-Account Profile.',
                            style: TextStyle(
                              fontSize: 11,
                              color: NyvoraColors.textSecondary,
                            ),
                          ),
                          const SizedBox(height: 6),
                          TextButton(
                            onPressed: () {
                              ref.read(authStateProvider.notifier).clearError();
                              context.go('/login');
                            },
                            child: const Text('Sign In to Existing Account →'),
                          ),
                        ],
                      ],
                    ),
                  ),
                  const SizedBox(height: 16),
                ],
                InkWell(
                  onTap: () => showCountryCurrencyPicker(context, ref),
                  borderRadius: BorderRadius.circular(14),
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                    decoration: BoxDecoration(
                      color: NyvoraColors.surface,
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(color: NyvoraColors.border),
                    ),
                    child: Row(
                      children: [
                        Text(activeCountry?.flag ?? '🌍', style: const TextStyle(fontSize: 22)),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              const Text(
                                'Preferred Country & Currency',
                                style: TextStyle(fontSize: 11, color: NyvoraColors.textMuted),
                              ),
                              Text(
                                activeCountry != null
                                    ? '${activeCountry.countryName} (${activeCountry.currencyCode} ${activeCountry.currencySymbol})'
                                    : 'Detecting region...',
                                style: const TextStyle(fontWeight: FontWeight.w700),
                              ),
                            ],
                          ),
                        ),
                        const Text(
                          'Change',
                          style: TextStyle(
                            color: NyvoraColors.accent,
                            fontWeight: FontWeight.w700,
                            fontSize: 12,
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: 14),
                TextFormField(
                  controller: _usernameCtrl,
                  onChanged: (_) {
                    if (_localError != null) setState(() => _localError = null);
                    ref.read(authStateProvider.notifier).clearError();
                  },
                  decoration: const InputDecoration(labelText: 'Username'),
                  validator: (v) => (v == null || v.trim().length < 3)
                      ? 'Minimum 3 characters'
                      : null,
                ),
                const SizedBox(height: 14),
                TextFormField(
                  controller: _emailCtrl,
                  keyboardType: TextInputType.emailAddress,
                  onChanged: (_) {
                    if (_localError != null) setState(() => _localError = null);
                    ref.read(authStateProvider.notifier).clearError();
                  },
                  decoration: const InputDecoration(labelText: 'Email address'),
                  validator: (v) => (v == null || !v.contains('@'))
                      ? 'Enter a valid email'
                      : null,
                ),
                const SizedBox(height: 14),
                TextFormField(
                  controller: _phoneCtrl,
                  keyboardType: TextInputType.phone,
                  onChanged: (_) {
                    if (_localError != null) setState(() => _localError = null);
                    ref.read(authStateProvider.notifier).clearError();
                  },
                  decoration: const InputDecoration(
                    labelText: 'Phone (optional)',
                  ),
                ),
                const SizedBox(height: 14),
                TextFormField(
                  controller: _passwordCtrl,
                  obscureText: true,
                  onChanged: (_) {
                    if (_localError != null) setState(() => _localError = null);
                    ref.read(authStateProvider.notifier).clearError();
                  },
                  decoration: const InputDecoration(
                    labelText: 'Password',
                    hintText: 'Minimum 8 characters',
                  ),
                  validator: (v) => (v == null || v.length < 8)
                      ? 'Minimum 8 characters'
                      : null,
                ),
                const SizedBox(height: 12),
                CheckboxListTile(
                  value: _ageVerified,
                  onChanged: (v) => setState(() => _ageVerified = v ?? false),
                  contentPadding: EdgeInsets.zero,
                  controlAffinity: ListTileControlAffinity.leading,
                  title: Text(
                    'I confirm I am ${activeCountry?.minAge ?? 18}+ years old and accept local regulatory terms.',
                    style: const TextStyle(fontSize: 12),
                  ),
                ),
                const SizedBox(height: 20),
                ElevatedButton(
                  onPressed: auth.isLoading ? null : _submit,
                  child: auth.isLoading
                      ? const SizedBox(
                          width: 22,
                          height: 22,
                          child: CircularProgressIndicator(strokeWidth: 2),
                        )
                      : const Text('Create account'),
                ),
                const SizedBox(height: 12),
                OutlinedButton.icon(
                  onPressed: (auth.isLoading || _googleLoading)
                      ? null
                      : _continueWithGoogle,
                  style: OutlinedButton.styleFrom(
                    minimumSize: const Size(double.infinity, 52),
                    side: const BorderSide(color: NyvoraColors.border),
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(14),
                    ),
                  ),
                  icon: _googleLoading
                      ? const SizedBox(
                          width: 18,
                          height: 18,
                          child: CircularProgressIndicator(strokeWidth: 2),
                        )
                      : const Icon(Icons.g_mobiledata_rounded, size: 26),
                  label: const Text('Continue with Google'),
                ),
                const SizedBox(height: 16),
                Center(
                  child: TextButton(
                    onPressed: () {
                      ref.read(authStateProvider.notifier).clearError();
                      context.go('/login');
                    },
                    child: const Text('Already have an account? Log in'),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
