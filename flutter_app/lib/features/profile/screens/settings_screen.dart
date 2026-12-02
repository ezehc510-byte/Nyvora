import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/config/env_config.dart';
import '../../../core/theme/nyvora_theme.dart';
import '../../../core/widgets/country_currency_sheet.dart';
import '../../../core/widgets/nyvora_logo.dart';
import '../../../state/app_providers.dart';

class SettingsScreen extends ConsumerStatefulWidget {
  const SettingsScreen({super.key});

  @override
  ConsumerState<SettingsScreen> createState() => _SettingsScreenState();
}

class _SettingsScreenState extends ConsumerState<SettingsScreen> {
  final _usernameCtrl = TextEditingController();
  final _kycNameCtrl = TextEditingController();
  bool _saving = false;

  @override
  void initState() {
    super.initState();
    _usernameCtrl.text = ref.read(authStateProvider).user?.username ?? '';
    _kycNameCtrl.text = ref.read(configProvider).valueOrNull?.userCompliance?.kycFullName ?? '';
  }

  @override
  void dispose() {
    _usernameCtrl.dispose();
    _kycNameCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final user = ref.watch(authStateProvider).user;
    final cfg = ref.watch(configProvider).valueOrNull;
    final activeCountry = cfg?.activeCountryOption;
    final compliance = cfg?.userCompliance;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Settings & Compliance'),
        actions: const [
          Padding(
            padding: EdgeInsets.only(right: 16),
            child: NyvoraLogoWidget(size: 28, showWordmark: false),
          ),
        ],
      ),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          TextFormField(
            controller: _usernameCtrl,
            decoration: const InputDecoration(labelText: 'Display username'),
          ),
          const SizedBox(height: 14),
          TextFormField(
            controller: _kycNameCtrl,
            decoration: InputDecoration(
              labelText: 'KYC Legal Full Name',
              helperText: 'Required for high-value payouts & 2013 Lexus RX 350 claim (${compliance?.kycStatus ?? 'unverified'})',
            ),
          ),
          const SizedBox(height: 16),
          ListTile(
            tileColor: NyvoraColors.surface,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(16),
              side: const BorderSide(color: NyvoraColors.border),
            ),
            leading: Text(activeCountry?.flag ?? '🌍', style: const TextStyle(fontSize: 22)),
            title: Text(
              activeCountry != null
                  ? '${activeCountry.countryName} (${activeCountry.currencyCode})'
                  : 'Region & Currency',
            ),
            subtitle: Text(
              activeCountry?.realMoneyEnabled == true
                  ? 'Real-money entries enabled'
                  : activeCountry?.normalizedComplianceStatus == 'blocked'
                      ? 'Blocked in this region'
                      : activeCountry?.normalizedComplianceStatus == 'watch_only'
                          ? 'Watch & browse only'
                          : 'Compliance clearance pending',
            ),
            trailing: const Text('Change', style: TextStyle(color: NyvoraColors.accent)),
            onTap: () => showCountryCurrencyPicker(context, ref),
          ),
          const SizedBox(height: 12),
          SwitchListTile(
            tileColor: NyvoraColors.surface,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(16),
              side: const BorderSide(color: NyvoraColors.border),
            ),
            title: Text('Confirm ${activeCountry?.minAge ?? 18}+ Age Eligibility'),
            subtitle: const Text('Required by regional gaming compliance rules'),
            value: compliance?.ageVerified ?? false,
            onChanged: (val) async {
              await ref.read(gameServiceProvider).updatePreferences(
                    ageVerified: val,
                    complianceAccepted: val,
                  );
              ref.invalidate(rawConfigProvider);
            },
          ),
          const SizedBox(height: 12),
          SwitchListTile(
            tileColor: NyvoraColors.surface,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(16),
              side: const BorderSide(color: NyvoraColors.border),
            ),
            title: const Text('Push Notifications'),
            subtitle: const Text('Round opens, card chat mentions, and payouts'),
            value: user?.pushEnabled ?? true,
            onChanged: (val) => ref
                .read(authStateProvider.notifier)
                .updateProfile(pushEnabled: val),
          ),
          const SizedBox(height: 12),
          ListTile(
            tileColor: NyvoraColors.surface,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(16),
              side: const BorderSide(color: NyvoraColors.border),
            ),
            title: const Text('Environment'),
            subtitle: Text(EnvConfig.environment),
          ),
          const SizedBox(height: 24),
          ElevatedButton(
            onPressed: _saving
                ? null
                : () async {
                    setState(() => _saving = true);
                    try {
                      await ref
                          .read(authStateProvider.notifier)
                          .updateProfile(username: _usernameCtrl.text);
                      if (_kycNameCtrl.text.trim().length >= 3) {
                        await ref.read(gameServiceProvider).updatePreferences(
                              kycFullName: _kycNameCtrl.text.trim(),
                            );
                        ref.invalidate(rawConfigProvider);
                      }
                      if (mounted) {
                        ScaffoldMessenger.of(context).showSnackBar(
                          const SnackBar(content: Text('Settings & KYC preferences saved')),
                        );
                      }
                    } finally {
                      if (mounted) setState(() => _saving = false);
                    }
                  },
            child: _saving
                ? const SizedBox(
                    width: 20,
                    height: 20,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  )
                : const Text('Save Changes'),
          ),
          const SizedBox(height: 24),
          Container(
            padding: const EdgeInsets.all(20),
            decoration: BoxDecoration(
              color: NyvoraColors.surface,
              borderRadius: BorderRadius.circular(20),
              border: Border.all(color: NyvoraColors.border),
            ),
            child: const Column(
              children: [
                NyvoraLogoWidget(
                  size: 64,
                  showWordmark: true,
                  alignCenter: true,
                  wordmarkFontSize: 20,
                ),
                SizedBox(height: 8),
                Text(
                  'Version 1.0.0 · Official FD53 Global Platform',
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    fontSize: 12,
                    color: NyvoraColors.textSecondary,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
