import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../core/theme/nyvora_theme.dart';
import '../../../core/widgets/country_currency_sheet.dart';
import '../../../core/widgets/nyvora_logo.dart';
import '../../../state/app_providers.dart';

class ProfileScreen extends ConsumerStatefulWidget {
  const ProfileScreen({super.key});

  @override
  ConsumerState<ProfileScreen> createState() => _ProfileScreenState();
}

class _ProfileScreenState extends ConsumerState<ProfileScreen> {
  final _nameCtrl = TextEditingController();
  String _selectedEmoji = '🎮';
  bool _creating = false;
  bool _switching = false;

  @override
  void dispose() {
    _nameCtrl.dispose();
    super.dispose();
  }

  Future<void> _showCreateProfileDialog() async {
    _nameCtrl.clear();
    _selectedEmoji = '🎮';
    await showDialog<void>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => AlertDialog(
          backgroundColor: NyvoraColors.surface,
          title: const Text('Create Player Sub-Profile'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text(
                'Each sub-profile keeps its own isolated wallet balance and ledger under your single login.',
                style: TextStyle(fontSize: 12, color: NyvoraColors.textSecondary),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _nameCtrl,
                decoration: const InputDecoration(
                  labelText: 'Profile Name',
                  hintText: 'e.g. High Roller, Syndicate B',
                ),
              ),
              const SizedBox(height: 12),
              Wrap(
                spacing: 8,
                children: ['🎮', '👑', '🐯', '💐', '🚀', '💎']
                    .map(
                      (em) => ChoiceChip(
                        label: Text(em),
                        selected: _selectedEmoji == em,
                        onSelected: (_) => setDialogState(() => _selectedEmoji = em),
                      ),
                    )
                    .toList(),
              ),
            ],
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(ctx).pop(),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: _creating
                  ? null
                  : () async {
                      final name = _nameCtrl.text.trim();
                      if (name.length < 2) return;
                      setDialogState(() => _creating = true);
                      try {
                        await ref.read(authServiceProvider).createProfile(
                              displayName: name,
                              avatarEmoji: _selectedEmoji,
                            );
                        ref.invalidate(profilesProvider);
                        if (ctx.mounted) Navigator.of(ctx).pop();
                      } finally {
                        if (mounted) setState(() => _creating = false);
                      }
                    },
              child: const Text('Create'),
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final user = ref.watch(authStateProvider).user;
    final cfg = ref.watch(configProvider).valueOrNull;
    final profilesAsync = ref.watch(profilesProvider);
    final countryOpt = cfg?.activeCountryOption;
    final compliance = cfg?.userCompliance;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Profile & Sub-Accounts'),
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
          Container(
            padding: const EdgeInsets.all(20),
            decoration: BoxDecoration(
              color: NyvoraColors.surface,
              borderRadius: BorderRadius.circular(22),
              border: Border.all(color: NyvoraColors.border),
            ),
            child: Row(
              children: [
                CircleAvatar(
                  radius: 28,
                  backgroundColor: NyvoraColors.surfaceElevated,
                  child: Text(
                    user?.avatarEmoji ?? '✨',
                    style: const TextStyle(fontSize: 26),
                  ),
                ),
                const SizedBox(width: 16),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        user?.username ?? 'Player',
                        style: Theme.of(context).textTheme.titleLarge,
                      ),
                      const SizedBox(height: 2),
                      Text(
                        user?.email ?? '',
                        style: const TextStyle(color: NyvoraColors.textSecondary),
                      ),
                      const SizedBox(height: 6),
                      Text(
                        '${countryOpt?.flag ?? '🌍'} ${countryOpt?.countryName ?? 'Global'} (${cfg?.activeCurrency ?? 'NGN'}) · ${compliance?.ageVerified == true ? '18+ Verified' : 'Age Unconfirmed'} · KYC: ${compliance?.kycStatus ?? 'unverified'}',
                        style: const TextStyle(
                          fontSize: 11,
                          color: NyvoraColors.accent,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 18),
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text(
                'Player Profiles (Isolated Wallets)',
                style: Theme.of(context).textTheme.titleMedium,
              ),
              TextButton.icon(
                onPressed: _showCreateProfileDialog,
                icon: const Icon(Icons.add, size: 18),
                label: const Text('Add Profile'),
              ),
            ],
          ),
          const SizedBox(height: 6),
          profilesAsync.when(
            data: (profiles) => Column(
              children: profiles.map((p) {
                final isCurrent = p.isActive || p.profileId == user?.activeProfileId;
                return Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: ListTile(
                    tileColor: isCurrent
                        ? NyvoraColors.accent.withValues(alpha: 0.12)
                        : NyvoraColors.surface,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(16),
                      side: BorderSide(
                        color: isCurrent ? NyvoraColors.accent : NyvoraColors.border,
                      ),
                    ),
                    leading: CircleAvatar(
                      backgroundColor: NyvoraColors.surfaceElevated,
                      child: Text(p.avatarEmoji),
                    ),
                    title: Text(
                      '${p.displayName}${p.isPrimary ? ' (Primary)' : ''}',
                      style: const TextStyle(fontWeight: FontWeight.w700),
                    ),
                    subtitle: Text(
                      'Wallet: ${p.formattedBalance}',
                      style: const TextStyle(fontSize: 12, color: NyvoraColors.success),
                    ),
                    trailing: isCurrent
                        ? const Text(
                            'Active',
                            style: TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w800,
                              color: NyvoraColors.accent,
                            ),
                          )
                        : OutlinedButton(
                            onPressed: _switching
                                ? null
                                : () async {
                                    setState(() => _switching = true);
                                    try {
                                      await switchActiveProfileAndRefresh(
                                        ref,
                                        profileId: p.profileId,
                                      );
                                    } finally {
                                      if (mounted) setState(() => _switching = false);
                                    }
                                  },
                            child: const Text('Switch'),
                          ),
                  ),
                );
              }).toList(),
            ),
            loading: () => const Padding(
              padding: EdgeInsets.all(12),
              child: LinearProgressIndicator(),
            ),
            error: (_, __) => const SizedBox.shrink(),
          ),
          const SizedBox(height: 12),
          _MenuTile(
            icon: Icons.currency_exchange_rounded,
            title: 'Country & Local Currency (${cfg?.activeCurrency ?? 'NGN'})',
            onTap: () => showCountryCurrencyPicker(context, ref),
          ),
          _MenuTile(
            icon: Icons.notifications_none_rounded,
            title: 'Notifications',
            onTap: () => context.push('/notifications'),
          ),
          _MenuTile(
            icon: Icons.settings_outlined,
            title: 'Settings, Age & KYC',
            onTap: () => context.push('/settings'),
          ),
          _MenuTile(
            icon: Icons.support_agent_outlined,
            title: 'Support & Help',
            onTap: () => context.push('/support'),
          ),
          if (user?.isOwner == true)
            _MenuTile(
              icon: Icons.admin_panel_settings_outlined,
              title: 'Owner Control Center',
              onTap: () => context.push('/admin'),
            ),
          const SizedBox(height: 16),
          OutlinedButton(
            onPressed: () => ref.read(authStateProvider.notifier).logout(),
            style: OutlinedButton.styleFrom(
              minimumSize: const Size(double.infinity, 52),
              foregroundColor: NyvoraColors.danger,
              side: BorderSide(color: NyvoraColors.danger.withValues(alpha: 0.45)),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(14),
              ),
            ),
            child: const Text('Log out'),
          ),
        ],
      ),
    );
  }
}

class _MenuTile extends StatelessWidget {
  const _MenuTile({
    required this.icon,
    required this.title,
    required this.onTap,
  });

  final IconData icon;
  final String title;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: ListTile(
        tileColor: NyvoraColors.surface,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(16),
          side: const BorderSide(color: NyvoraColors.border),
        ),
        leading: Icon(icon, color: NyvoraColors.accent),
        title: Text(title, style: const TextStyle(fontWeight: FontWeight.w600)),
        trailing: const Icon(Icons.chevron_right_rounded),
        onTap: onTap,
      ),
    );
  }
}
