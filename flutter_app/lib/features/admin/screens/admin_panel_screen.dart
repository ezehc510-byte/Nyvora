import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/theme/nyvora_theme.dart';
import '../../../state/app_providers.dart';

class AdminPanelScreen extends ConsumerStatefulWidget {
  const AdminPanelScreen({super.key});

  @override
  ConsumerState<AdminPanelScreen> createState() => _AdminPanelScreenState();
}

class _AdminPanelScreenState extends ConsumerState<AdminPanelScreen>
    with SingleTickerProviderStateMixin {
  late final TabController _tabController;

  // Game creation & future game types
  final _numCtrl = TextEditingController();
  final _emojiCtrl = TextEditingController();
  final _titleCtrl = TextEditingController();
  final _priceCtrl = TextEditingController(text: '1000');
  final _totalSlotsCtrl = TextEditingController(text: '100');
  final _winnersCountCtrl = TextEditingController(text: '1');
  final _prizeTiersCtrl = TextEditingController();
  final _gameTypeCtrl = TextEditingController(text: 'standard_100');
  final _photoUrlCtrl = TextEditingController();
  final _prizeTitleCtrl = TextEditingController();
  final _prizeBrandCtrl = TextEditingController();
  final _prizeModelCtrl = TextEditingController();
  final _prizeYearCtrl = TextEditingController(text: '2022');
  final _prizeTrimCtrl = TextEditingController();
  final _prizeColorCtrl = TextEditingController();
  final _prizeConditionCtrl = TextEditingController(text: 'Foreign Used');
  final _prizeMileageCtrl = TextEditingController();
  final _prizeSpecsCtrl = TextEditingController();
  final _prizeValueCtrl = TextEditingController();
  final _prizeDescCtrl = TextEditingController();
  String _prizeType = 'car';
  String _showcaseStyle = 'standard';
  bool _autoRenew = true;
  final List<String> _prizePhotos = [];

  final _gtKeyCtrl = TextEditingController();
  final _gtNameCtrl = TextEditingController();
  final _gtDescCtrl = TextEditingController();

  // Global Rules & Lexus config
  final _commissionCtrl = TextEditingController(text: '10');
  final _resTimeoutCtrl = TextEditingController(text: '600');
  final _maxResCtrl = TextEditingController(text: '20');
  final _kycThreshCtrl = TextEditingController(text: '500000');
  final _countrySearchCtrl = TextEditingController();
  final _lexusValCtrl = TextEditingController(text: '26000000');
  final _lexusMileageCtrl = TextEditingController(text: '82,000 km');
  final _lexusInspectionCtrl = TextEditingController();
  final _lexusVinCtrl = TextEditingController();
  final _megaFirstPrizeCtrl = TextEditingController(text: '1000000000');
  final _megaSecondPrizeCtrl = TextEditingController(text: '30000000');

  // Searches & module creation
  final _userSearchCtrl = TextEditingController();
  final _paymentSearchCtrl = TextEditingController();
  final _numberSearchCtrl = TextEditingController();
  final _modTitleCtrl = TextEditingController();
  final _modDescCtrl = TextEditingController();
  final _modRecTitleCtrl = TextEditingController();

  Map<String, dynamic>? _dashboard;
  Map<String, dynamic>? _adminCfg;
  String _countryQuery = '';
  String _userQuery = '';
  String _paymentQuery = '';
  String _paymentStatusFilter = 'all';
  String _numberQuery = '';
  String _activeModuleKey = 'help_centre';
  bool _loading = true;
  bool _savingConfig = false;
  String? _loadError;

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 7, vsync: this);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (ref.read(authStateProvider).user?.isOwner == true) {
        _load();
      } else {
        setState(() => _loading = false);
      }
    });
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _loadError = null;
    });
    try {
      final svc = ref.read(adminServiceProvider);
      final dash = await svc.fetchOwnerDashboard();
      final cfg = Map<String, dynamic>.from(
        (dash['config'] as Map?) ?? const <String, dynamic>{},
      );
      final bps = (cfg['commissionBps'] as num? ?? 1000).toDouble();
      _commissionCtrl.text = (bps / 100).toStringAsFixed(2);
      _resTimeoutCtrl.text = '${cfg['reservationTimeoutSec'] ?? 600}';
      _maxResCtrl.text = '${cfg['maxReservationsPerUser'] ?? 20}';
      _kycThreshCtrl.text = '${cfg['defaultKycThresholdNgn'] ?? 500000}';
      _lexusValCtrl.text = '${cfg['lexusMarketValueNgn'] ?? 26000000}';
      _lexusMileageCtrl.text = (cfg['lexusMileage'] ?? '82,000 km').toString();
      _lexusInspectionCtrl.text = (cfg['lexusInspection'] ?? '').toString();
      _lexusVinCtrl.text = (cfg['lexusVin'] ?? '').toString();
      _megaFirstPrizeCtrl.text = '${cfg['megaFirstPrizeNgn'] ?? 1000000000}';
      _megaSecondPrizeCtrl.text = '${cfg['megaSecondPrizeNgn'] ?? 30000000}';

      final modules = (dash['workModules'] as List<dynamic>? ?? const [])
          .map((e) => Map<String, dynamic>.from(e as Map))
          .toList();
      if (modules.isNotEmpty &&
          !modules.any((m) => m['moduleKey'] == _activeModuleKey)) {
        _activeModuleKey = modules.first['moduleKey'].toString();
      }

      if (mounted) {
        setState(() {
          _dashboard = dash;
          _adminCfg = cfg;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() => _loadError = e.toString());
      }
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  void dispose() {
    _tabController.dispose();
    _numCtrl.dispose();
    _emojiCtrl.dispose();
    _titleCtrl.dispose();
    _priceCtrl.dispose();
    _totalSlotsCtrl.dispose();
    _winnersCountCtrl.dispose();
    _prizeTiersCtrl.dispose();
    _gameTypeCtrl.dispose();
    _photoUrlCtrl.dispose();
    _prizeTitleCtrl.dispose();
    _prizeBrandCtrl.dispose();
    _prizeModelCtrl.dispose();
    _prizeYearCtrl.dispose();
    _prizeTrimCtrl.dispose();
    _prizeColorCtrl.dispose();
    _prizeConditionCtrl.dispose();
    _prizeMileageCtrl.dispose();
    _prizeSpecsCtrl.dispose();
    _prizeValueCtrl.dispose();
    _prizeDescCtrl.dispose();
    _gtKeyCtrl.dispose();
    _gtNameCtrl.dispose();
    _gtDescCtrl.dispose();
    _commissionCtrl.dispose();
    _resTimeoutCtrl.dispose();
    _maxResCtrl.dispose();
    _kycThreshCtrl.dispose();
    _countrySearchCtrl.dispose();
    _lexusValCtrl.dispose();
    _lexusMileageCtrl.dispose();
    _lexusInspectionCtrl.dispose();
    _lexusVinCtrl.dispose();
    _megaFirstPrizeCtrl.dispose();
    _megaSecondPrizeCtrl.dispose();
    _userSearchCtrl.dispose();
    _paymentSearchCtrl.dispose();
    _numberSearchCtrl.dispose();
    _modTitleCtrl.dispose();
    _modDescCtrl.dispose();
    _modRecTitleCtrl.dispose();
    super.dispose();
  }

  void _toast(String msg) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(msg)));
  }

  Future<void> _saveGlobalConfig() async {
    setState(() => _savingConfig = true);
    try {
      await ref.read(adminServiceProvider).updateAdminConfig(
            commissionPercent: double.tryParse(_commissionCtrl.text.trim()),
            reservationTimeoutSec: int.tryParse(_resTimeoutCtrl.text.trim()),
            maxReservationsPerUser: int.tryParse(_maxResCtrl.text.trim()),
            defaultKycThresholdNgn: double.tryParse(_kycThreshCtrl.text.trim()),
            megaFirstPrizeNgn: double.tryParse(_megaFirstPrizeCtrl.text.trim()),
            megaSecondPrizeNgn: double.tryParse(_megaSecondPrizeCtrl.text.trim()),
            lexusMarketValueNgn: double.tryParse(_lexusValCtrl.text.trim()),
            lexusMileage: _lexusMileageCtrl.text.trim(),
            lexusInspection: _lexusInspectionCtrl.text.trim(),
            lexusVin: _lexusVinCtrl.text.trim(),
          );
      ref.invalidate(rawConfigProvider);
      ref.invalidate(cardsProvider);
      await _load();
      _toast('Owner rules & configuration saved to FD53');
    } catch (e) {
      _toast(e.toString());
    } finally {
      if (mounted) setState(() => _savingConfig = false);
    }
  }

  Future<void> _setCountryStatus(String countryCode, String status) async {
    final enabled = status == 'real_money_enabled';
    await ref.read(adminServiceProvider).updateAdminConfig(
      countryRules: {
        countryCode: {
          'realMoneyEnabled': enabled,
          'complianceStatus': status,
        },
      },
    );
    ref.invalidate(rawConfigProvider);
    await _load();
    _toast('Updated $countryCode -> $status');
  }

  Future<void> _showMessageDialog(Map<String, dynamic> targetUser) async {
    final subjCtrl = TextEditingController(text: 'Notice from Nyvora Owner');
    final bodyCtrl = TextEditingController();
    await showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: NyvoraColors.surface,
        title: Text('Message ${targetUser['username']}'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(
              controller: subjCtrl,
              decoration: const InputDecoration(labelText: 'Subject'),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: bodyCtrl,
              maxLines: 3,
              decoration: const InputDecoration(labelText: 'Message Body'),
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () async {
              if (bodyCtrl.text.trim().length < 3) return;
              await ref.read(adminServiceProvider).messageUser(
                    userId: targetUser['id'].toString(),
                    subject: subjCtrl.text,
                    body: bodyCtrl.text,
                  );
              if (ctx.mounted) Navigator.of(ctx).pop();
              await _load();
              _toast('Direct message delivered to ${targetUser['username']}');
            },
            child: const Text('Send'),
          ),
        ],
      ),
    );
    subjCtrl.dispose();
    bodyCtrl.dispose();
  }

  Future<void> _showUserActivityDialog(Map<String, dynamic> targetUser) async {
    final data = await ref
        .read(adminServiceProvider)
        .fetchUserActivity(targetUser['id'].toString());
    if (!mounted) return;
    final txs = (data['wallet']?['transactions'] as List<dynamic>? ?? const []);
    final tickets = (data['tickets'] as List<dynamic>? ?? const []);
    await showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: NyvoraColors.surface,
        title: Text('Activity · ${targetUser['username']}'),
        content: SizedBox(
          width: double.maxFinite,
          child: SingleChildScrollView(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Email: ${targetUser['email']}'),
                Text('Balance: ${targetUser['balanceFormatted']}'),
                const SizedBox(height: 10),
                Text(
                  'Recent Numbers (${tickets.length})',
                  style: const TextStyle(fontWeight: FontWeight.w700),
                ),
                ...tickets.take(8).map(
                      (t) => Text(
                        '#${t['number']} · Round ${t['roundNumber']} · Card ${t['cardId']}',
                        style: const TextStyle(fontSize: 12),
                      ),
                    ),
                const SizedBox(height: 10),
                Text(
                  'Recent Wallet Entries (${txs.length})',
                  style: const TextStyle(fontWeight: FontWeight.w700),
                ),
                ...txs.take(8).map(
                      (tx) => Text(
                        '${tx['type']} · ${tx['formattedAmount']} · ${tx['description']}',
                        style: const TextStyle(fontSize: 12),
                      ),
                    ),
              ],
            ),
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(),
            child: const Text('Close'),
          ),
        ],
      ),
    );
  }

  Future<void> _createCard() async {
    final prizeTiers = _prizeTiersCtrl.text
        .split(',')
        .map((s) => double.tryParse(s.trim()))
        .whereType<double>()
        .where((v) => v > 0)
        .toList();

    final photosPayload = _prizePhotos
        .asMap()
        .entries
        .map((e) => {'imageUrl': e.value, 'source': 'upload', 'isPrimary': e.key == 0})
        .toList();

    final isCar = _prizeType == 'car';
    final isNonCash = _prizeType != 'cash';
    final extraPrizeFields = <String, dynamic>{
      if (isNonCash && _prizeTitleCtrl.text.trim().isNotEmpty)
        'prizeTitle': _prizeTitleCtrl.text.trim(),
      if (isNonCash && _prizeValueCtrl.text.trim().isNotEmpty)
        'prizeEstimatedValueNgn': double.tryParse(_prizeValueCtrl.text.trim()),
      if (isNonCash && _prizeDescCtrl.text.trim().isNotEmpty)
        'prizeDescription': _prizeDescCtrl.text.trim(),
      if (isCar) ...{
        if (_prizeBrandCtrl.text.trim().isNotEmpty) 'carBrand': _prizeBrandCtrl.text.trim(),
        if (_prizeModelCtrl.text.trim().isNotEmpty) 'carModel': _prizeModelCtrl.text.trim(),
        if (_prizeYearCtrl.text.trim().isNotEmpty) 'carYear': int.tryParse(_prizeYearCtrl.text.trim()),
        if (_prizeTrimCtrl.text.trim().isNotEmpty) 'carTrim': _prizeTrimCtrl.text.trim(),
        if (_prizeColorCtrl.text.trim().isNotEmpty) 'carColor': _prizeColorCtrl.text.trim(),
        if (_prizeConditionCtrl.text.trim().isNotEmpty) 'carCondition': _prizeConditionCtrl.text.trim(),
        if (_prizeMileageCtrl.text.trim().isNotEmpty) 'carMileage': _prizeMileageCtrl.text.trim(),
        if (_prizeValueCtrl.text.trim().isNotEmpty) 'carEstimatedValueNgn': double.tryParse(_prizeValueCtrl.text.trim()),
        if (_prizeDescCtrl.text.trim().isNotEmpty) 'carDescription': _prizeDescCtrl.text.trim(),
      } else if (isNonCash) ...{
        if (_prizeBrandCtrl.text.trim().isNotEmpty) 'prizeBrand': _prizeBrandCtrl.text.trim(),
        if (_prizeModelCtrl.text.trim().isNotEmpty) 'prizeModel': _prizeModelCtrl.text.trim(),
        if (_prizeColorCtrl.text.trim().isNotEmpty) 'prizeColor': _prizeColorCtrl.text.trim(),
        if (_prizeConditionCtrl.text.trim().isNotEmpty) 'prizeCondition': _prizeConditionCtrl.text.trim(),
        if (_prizeSpecsCtrl.text.trim().isNotEmpty) 'prizeSpecs': _prizeSpecsCtrl.text.trim(),
      },
    };

    await ref.read(adminServiceProvider).createCard(
          cardNumber: int.tryParse(_numCtrl.text.trim()) ?? 7,
          emoji: _emojiCtrl.text.trim().isEmpty ? (isCar ? '🚗' : '👑') : _emojiCtrl.text.trim(),
          title:
              _titleCtrl.text.trim().isEmpty ? 'VIP Card' : _titleCtrl.text.trim(),
          entryPriceNgn: double.tryParse(_priceCtrl.text.trim()) ?? 1000,
          totalSlots: int.tryParse(_totalSlotsCtrl.text.trim()),
          winnersCount: int.tryParse(_winnersCountCtrl.text.trim()),
          gameType: _gameTypeCtrl.text.trim(),
          showcaseStyle: _showcaseStyle,
          autoRenew: _autoRenew,
          prizeType: _prizeType,
          extraPrizeFields: extraPrizeFields,
          prizeImages: photosPayload.isNotEmpty ? photosPayload : null,
          prizeAmountsNgn: prizeTiers.isNotEmpty ? prizeTiers : null,
        );
    ref.invalidate(cardsProvider);
    _numCtrl.clear();
    _emojiCtrl.clear();
    _titleCtrl.clear();
    _prizeTiersCtrl.clear();
    _photoUrlCtrl.clear();
    _prizeTitleCtrl.clear();
    _prizeBrandCtrl.clear();
    _prizeModelCtrl.clear();
    _prizeTrimCtrl.clear();
    _prizeColorCtrl.clear();
    _prizeMileageCtrl.clear();
    _prizeSpecsCtrl.clear();
    _prizeValueCtrl.clear();
    _prizeDescCtrl.clear();
    setState(() {
      _prizePhotos.clear();
      _showcaseStyle = 'standard';
      _autoRenew = true;
    });
    await _load();
    _toast('Card published to FD53');
  }

  @override
  Widget build(BuildContext context) {
    final user = ref.watch(authStateProvider).user;
    if (user?.isOwner != true) {
      return Scaffold(
        appBar: AppBar(title: const Text('403 Restricted')),
        body: Center(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Icon(
                  Icons.lock_outline_rounded,
                  size: 56,
                  color: NyvoraColors.danger,
                ),
                const SizedBox(height: 12),
                const Text(
                  '403 Forbidden — Owner Only',
                  style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800),
                ),
                const SizedBox(height: 6),
                const Text(
                  'This private control center is locked on FD53 exclusively for the verified platform owner.',
                  textAlign: TextAlign.center,
                  style: TextStyle(color: NyvoraColors.textSecondary),
                ),
                const SizedBox(height: 16),
                FilledButton(
                  onPressed: () => Navigator.of(context).maybePop(),
                  child: const Text('Back'),
                ),
              ],
            ),
          ),
        ),
      );
    }

    final metrics = (_dashboard?['metrics'] as Map<String, dynamic>?) ?? const {};
    final users = (_dashboard?['users'] as List<dynamic>? ?? const [])
        .map((e) => Map<String, dynamic>.from(e as Map))
        .toList();
    final payments = (_dashboard?['paymentHistory'] as List<dynamic>? ?? const [])
        .map((e) => Map<String, dynamic>.from(e as Map))
        .toList();
    final purchases =
        (_dashboard?['numberPurchases'] as List<dynamic>? ?? const [])
            .map((e) => Map<String, dynamic>.from(e as Map))
            .toList();
    final winners = (_dashboard?['gameWinners'] as List<dynamic>? ?? const [])
        .map((e) => Map<String, dynamic>.from(e as Map))
        .toList();
    final suspicious =
        (_dashboard?['suspiciousActivity'] as List<dynamic>? ?? const [])
            .map((e) => Map<String, dynamic>.from(e as Map))
            .toList();
    final gameTypes = (_dashboard?['gameTypes'] as List<dynamic>? ?? const [])
        .map((e) => Map<String, dynamic>.from(e as Map))
        .toList();
    final workModules =
        (_dashboard?['workModules'] as List<dynamic>? ?? const [])
            .map((e) => Map<String, dynamic>.from(e as Map))
            .toList();
    final moduleRecords =
        (_dashboard?['workModuleRecords'] as List<dynamic>? ?? const [])
            .map((e) => Map<String, dynamic>.from(e as Map))
            .toList();
    final supportTickets =
        (_dashboard?['supportTickets'] as List<dynamic>? ?? const [])
            .map((e) => Map<String, dynamic>.from(e as Map))
            .toList();
    final awards = (_dashboard?['awards'] as List<dynamic>? ?? const [])
        .map((e) => Map<String, dynamic>.from(e as Map))
        .toList();
    final auditLogs = (_dashboard?['auditLogs'] as List<dynamic>? ?? const [])
        .map((e) => Map<String, dynamic>.from(e as Map))
        .toList();
    final fxHistory = (_dashboard?['fxHistory'] as List<dynamic>? ?? const [])
        .map((e) => Map<String, dynamic>.from(e as Map))
        .toList();

    final cards = ref.watch(cardsProvider).valueOrNull ?? const [];
    final cfg = ref.watch(configProvider).valueOrNull;
    final rulesMap =
        (_adminCfg?['countryRules'] as Map<String, dynamic>?) ?? const {};

    final filteredUsers = users.where((u) {
      final q = _userQuery.trim().toLowerCase();
      if (q.isEmpty) return true;
      return u['username'].toString().toLowerCase().contains(q) ||
          u['email'].toString().toLowerCase().contains(q);
    }).toList();

    final filteredPayments = payments.where((p) {
      if (_paymentStatusFilter != 'all' &&
          p['status'].toString().toLowerCase() != _paymentStatusFilter) {
        return false;
      }
      final q = _paymentQuery.trim().toLowerCase();
      if (q.isEmpty) return true;
      return p['username'].toString().toLowerCase().contains(q) ||
          p['reference'].toString().toLowerCase().contains(q) ||
          p['provider'].toString().toLowerCase().contains(q);
    }).toList();

    final filteredPurchases = purchases.where((n) {
      final q = _numberQuery.trim().toLowerCase();
      if (q.isEmpty) return true;
      return n['cardTitle'].toString().toLowerCase().contains(q) ||
          n['username'].toString().toLowerCase().contains(q) ||
          n['number'].toString().contains(q);
    }).toList();

    final filteredCountries = (cfg?.supportedCountries ?? const []).where((c) {
      final q = _countryQuery.trim().toLowerCase();
      if (q.isEmpty) return true;
      return c.countryName.toLowerCase().contains(q) ||
          c.countryCode.toLowerCase().contains(q) ||
          c.currencyCode.toLowerCase().contains(q);
    }).toList();

    return Scaffold(
      appBar: AppBar(
        title: const Text('Owner Control Center'),
        actions: [
          IconButton(
            tooltip: 'Refresh FD53 Data',
            onPressed: _load,
            icon: const Icon(Icons.refresh_rounded),
          ),
        ],
        bottom: TabBar(
          controller: _tabController,
          isScrollable: true,
          tabs: const [
            Tab(text: 'Overview'),
            Tab(text: 'Users'),
            Tab(text: 'Payments'),
            Tab(text: 'Numbers'),
            Tab(text: 'Games'),
            Tab(text: 'Modules'),
            Tab(text: 'Rules & Audit'),
          ],
        ),
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _loadError != null
              ? Center(
                  child: Padding(
                    padding: const EdgeInsets.all(20),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(_loadError!,
                            style: const TextStyle(color: NyvoraColors.danger)),
                        const SizedBox(height: 12),
                        ElevatedButton(
                          onPressed: _load,
                          child: const Text('Retry'),
                        ),
                      ],
                    ),
                  ),
                )
              : TabBarView(
                  controller: _tabController,
                  children: [
                    // 1. OVERVIEW TAB
                    ListView(
                      padding: const EdgeInsets.all(16),
                      children: [
                        Row(
                          children: [
                            _StatCard(
                              label: 'Total Users',
                              value: '${metrics['totalUsers'] ?? 0}',
                            ),
                            const SizedBox(width: 8),
                            _StatCard(
                              label: 'Active Users',
                              value: '${metrics['activeUsers'] ?? 0}',
                            ),
                            const SizedBox(width: 8),
                            _StatCard(
                              label: 'New Today',
                              value: '${metrics['newUsersToday'] ?? 0}',
                            ),
                          ],
                        ),
                        const SizedBox(height: 10),
                        Row(
                          children: [
                            _StatCard(
                              label: 'Wallet Balances',
                              value:
                                  '${metrics['totalWalletBalanceFormatted'] ?? '₦0'}',
                            ),
                            const SizedBox(width: 8),
                            _StatCard(
                              label: 'Deposits',
                              value: '${metrics['totalDepositsFormatted'] ?? '₦0'}',
                            ),
                            const SizedBox(width: 8),
                            _StatCard(
                              label: 'Withdrawals',
                              value:
                                  '${metrics['totalWithdrawalsFormatted'] ?? '₦0'}',
                            ),
                          ],
                        ),
                        const SizedBox(height: 14),
                        Container(
                          padding: const EdgeInsets.all(14),
                          decoration: BoxDecoration(
                            color: NyvoraColors.surface,
                            borderRadius: BorderRadius.circular(16),
                            border: Border.all(color: NyvoraColors.border),
                          ),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              const Text(
                                'Afriex FD53 Server Integration',
                                style: TextStyle(fontWeight: FontWeight.w800),
                              ),
                              const SizedBox(height: 6),
                              Text(
                                'API Key Configured on FD53: ${metrics['afriexConfigured'] == true ? 'YES (Live Server Rail)' : 'Sandbox Mode (Set AFRIEX_API_KEY on FD53)'}',
                                style: const TextStyle(fontSize: 12),
                              ),
                              Text(
                                'Webhook HMAC Secret: ${metrics['afriexWebhookSecretConfigured'] == true ? 'Configured' : 'Fallback Dev Check'}',
                                style: const TextStyle(
                                  fontSize: 12,
                                  color: NyvoraColors.textSecondary,
                                ),
                              ),
                              const SizedBox(height: 4),
                              const Text(
                                'Keys are strictly stored on FD53 and never exposed to web or Flutter.',
                                style: TextStyle(
                                  fontSize: 11,
                                  color: NyvoraColors.textMuted,
                                ),
                              ),
                            ],
                          ),
                        ),
                        const SizedBox(height: 16),
                        Text(
                          'Suspicious Behavior & Risk Signals (${suspicious.length})',
                          style: Theme.of(context).textTheme.titleMedium,
                        ),
                        const SizedBox(height: 8),
                        if (suspicious.isEmpty)
                          const Text(
                            'No suspicious activity detected.',
                            style: TextStyle(color: NyvoraColors.textMuted),
                          )
                        else
                          ...suspicious.map(
                            (s) => ListTile(
                              contentPadding: EdgeInsets.zero,
                              leading: Icon(
                                Icons.warning_amber_rounded,
                                color: s['severity'] == 'high'
                                    ? NyvoraColors.danger
                                    : NyvoraColors.accent,
                              ),
                              title: Text('${s['username']} · ${s['category']}'),
                              subtitle: Text('${s['summary']}'),
                            ),
                          ),
                      ],
                    ),

                    // 2. USERS TAB
                    ListView(
                      padding: const EdgeInsets.all(16),
                      children: [
                        TextField(
                          controller: _userSearchCtrl,
                          onChanged: (v) => setState(() => _userQuery = v),
                          decoration: const InputDecoration(
                            hintText: 'Search users by username or email',
                            prefixIcon: Icon(Icons.search),
                          ),
                        ),
                        const SizedBox(height: 12),
                        ...filteredUsers.map((u) {
                          final isBanned = u['banned'] == true;
                          final isOwnerUser =
                              u['role'].toString().toLowerCase() == 'owner';
                          return Container(
                            margin: const EdgeInsets.only(bottom: 10),
                            padding: const EdgeInsets.all(12),
                            decoration: BoxDecoration(
                              color: NyvoraColors.surface,
                              borderRadius: BorderRadius.circular(14),
                              border: Border.all(
                                color: isBanned
                                    ? NyvoraColors.danger
                                    : NyvoraColors.border,
                              ),
                            ),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Row(
                                  children: [
                                    Expanded(
                                      child: Text(
                                        '${u['username']} (${u['role']})',
                                        style: const TextStyle(
                                            fontWeight: FontWeight.w800),
                                      ),
                                    ),
                                    Text(
                                      '${u['balanceFormatted']}',
                                      style: const TextStyle(
                                        fontWeight: FontWeight.w800,
                                        color: NyvoraColors.success,
                                      ),
                                    ),
                                  ],
                                ),
                                Text(
                                  '${u['email']} · Tickets: ${u['ticketsBought']} · Wins: ${u['winsCount']}',
                                  style: const TextStyle(
                                    fontSize: 12,
                                    color: NyvoraColors.textSecondary,
                                  ),
                                ),
                                if (isBanned)
                                  Text(
                                    'BANNED: ${u['banReason'] ?? 'Owner restriction'}',
                                    style: const TextStyle(
                                      fontSize: 11,
                                      color: NyvoraColors.danger,
                                    ),
                                  ),
                                const SizedBox(height: 8),
                                Wrap(
                                  spacing: 8,
                                  children: [
                                    OutlinedButton(
                                      onPressed: () =>
                                          _showUserActivityDialog(u),
                                      child: const Text('Activity'),
                                    ),
                                    OutlinedButton(
                                      onPressed: () => _showMessageDialog(u),
                                      child: const Text('Message'),
                                    ),
                                    if (!isOwnerUser)
                                      TextButton(
                                        onPressed: () async {
                                          if (isBanned) {
                                            await ref
                                                .read(adminServiceProvider)
                                                .unbanUser(u['id'].toString());
                                          } else {
                                            await ref
                                                .read(adminServiceProvider)
                                                .banUser(
                                                  userId: u['id'].toString(),
                                                  reason:
                                                      'Restricted by platform owner',
                                                );
                                          }
                                          await _load();
                                        },
                                        child: Text(
                                          isBanned ? 'Unban' : 'Ban',
                                          style: TextStyle(
                                            color: isBanned
                                                ? NyvoraColors.success
                                                : NyvoraColors.danger,
                                          ),
                                        ),
                                      ),
                                  ],
                                ),
                              ],
                            ),
                          );
                        }),
                      ],
                    ),

                    // 3. PAYMENTS TAB
                    ListView(
                      padding: const EdgeInsets.all(16),
                      children: [
                        TextField(
                          controller: _paymentSearchCtrl,
                          onChanged: (v) => setState(() => _paymentQuery = v),
                          decoration: const InputDecoration(
                            hintText: 'Search by user, reference, or provider',
                            prefixIcon: Icon(Icons.search),
                          ),
                        ),
                        const SizedBox(height: 8),
                        Wrap(
                          spacing: 6,
                          children: ['all', 'pending', 'settled', 'failed', 'reversed']
                              .map(
                                (st) => ChoiceChip(
                                  label: Text(st.toUpperCase()),
                                  selected: _paymentStatusFilter == st,
                                  onSelected: (_) =>
                                      setState(() => _paymentStatusFilter = st),
                                ),
                              )
                              .toList(),
                        ),
                        const SizedBox(height: 10),
                        ...filteredPayments.map(
                          (p) => Container(
                            margin: const EdgeInsets.only(bottom: 10),
                            padding: const EdgeInsets.all(12),
                            decoration: BoxDecoration(
                              color: NyvoraColors.surface,
                              borderRadius: BorderRadius.circular(14),
                              border: Border.all(color: NyvoraColors.border),
                            ),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Row(
                                  children: [
                                    Expanded(
                                      child: Text(
                                        '${p['purpose'].toString().toUpperCase()} · ${p['provider'].toString().toUpperCase()} · ${p['status']}',
                                        style: const TextStyle(
                                            fontWeight: FontWeight.w800),
                                      ),
                                    ),
                                    Text(
                                      '₦${p['canonicalAmountNgn']}',
                                      style: const TextStyle(
                                          fontWeight: FontWeight.w800),
                                    ),
                                  ],
                                ),
                                Text(
                                  '${p['username']} · Ref: ${p['reference']}',
                                  style: const TextStyle(
                                    fontSize: 12,
                                    color: NyvoraColors.textSecondary,
                                  ),
                                ),
                                if (p['status'] == 'pending') ...[
                                  const SizedBox(height: 8),
                                  Wrap(
                                    spacing: 8,
                                    children: [
                                      FilledButton(
                                        onPressed: () async {
                                          await ref
                                              .read(adminServiceProvider)
                                              .reconcilePayment(
                                                intentId: p['intentId'].toString(),
                                                status: 'settled',
                                              );
                                          await _load();
                                        },
                                        child: const Text('Mark Settled'),
                                      ),
                                      OutlinedButton(
                                        onPressed: () async {
                                          await ref
                                              .read(adminServiceProvider)
                                              .reconcilePayment(
                                                intentId: p['intentId'].toString(),
                                                status: 'reversed',
                                              );
                                          await _load();
                                        },
                                        child: const Text('Reverse / Refund'),
                                      ),
                                    ],
                                  ),
                                ],
                              ],
                            ),
                          ),
                        ),
                      ],
                    ),

                    // 4. NUMBERS & WINNERS TAB
                    ListView(
                      padding: const EdgeInsets.all(16),
                      children: [
                        TextField(
                          controller: _numberSearchCtrl,
                          onChanged: (v) => setState(() => _numberQuery = v),
                          decoration: const InputDecoration(
                            hintText: 'Search number buyers by card, user, or #',
                            prefixIcon: Icon(Icons.search),
                          ),
                        ),
                        const SizedBox(height: 12),
                        Text(
                          'Who Bought Which Number (${filteredPurchases.length})',
                          style: Theme.of(context).textTheme.titleMedium,
                        ),
                        const SizedBox(height: 8),
                        ...filteredPurchases.take(50).map(
                              (n) => ListTile(
                                contentPadding: EdgeInsets.zero,
                                dense: true,
                                title: Text(
                                    '#${n['number']} ${n['symbol'] ?? ''} · ${n['cardTitle']} (R${n['roundNumber']})'),
                                subtitle: Text(
                                    'Buyer: ${n['username']} · Paid ₦${n['amountPaidNgn']}'),
                              ),
                            ),
                        const Divider(height: 28),
                        Text(
                          'Who Won Each Game (${winners.length})',
                          style: Theme.of(context).textTheme.titleMedium,
                        ),
                        const SizedBox(height: 8),
                        ...winners.map(
                          (w) => ListTile(
                            contentPadding: EdgeInsets.zero,
                            dense: true,
                            title: Text(
                                '${w['cardTitle']} R${w['roundNumber']} · Winner #${w['winningNumber']}'),
                            subtitle: Text(
                                '${w['winnerUsername']} (${w['winnerEmail']}) · Payout ₦${w['payoutNgn']}'),
                          ),
                        ),
                      ],
                    ),

                    // 5. GAMES & FUTURE TYPES TAB
                    ListView(
                      padding: const EdgeInsets.all(16),
                      children: [
                        Text(
                          'Create Configurable Game Card',
                          style: Theme.of(context).textTheme.titleMedium,
                        ),
                        const SizedBox(height: 8),
                        Row(
                          children: [
                            Expanded(
                              child: TextField(
                                controller: _numCtrl,
                                keyboardType: TextInputType.number,
                                decoration:
                                    const InputDecoration(labelText: 'Number'),
                              ),
                            ),
                            const SizedBox(width: 8),
                            Expanded(
                              child: TextField(
                                controller: _emojiCtrl,
                                decoration:
                                    const InputDecoration(labelText: 'Emoji'),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 8),
                        TextField(
                          controller: _titleCtrl,
                          decoration:
                              const InputDecoration(labelText: 'Card Title'),
                        ),
                        const SizedBox(height: 8),
                        Row(
                          children: [
                            Expanded(
                              child: TextField(
                                controller: _priceCtrl,
                                keyboardType: TextInputType.number,
                                decoration: const InputDecoration(
                                    labelText: 'Entry Price (NGN)'),
                              ),
                            ),
                            const SizedBox(width: 8),
                            Expanded(
                              child: TextField(
                                controller: _totalSlotsCtrl,
                                keyboardType: TextInputType.number,
                                decoration: const InputDecoration(
                                    labelText: 'Total Slots'),
                              ),
                            ),
                            const SizedBox(width: 8),
                            Expanded(
                              child: TextField(
                                controller: _winnersCountCtrl,
                                keyboardType: TextInputType.number,
                                decoration:
                                    const InputDecoration(labelText: 'Winners'),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 8),
                        TextField(
                          controller: _gameTypeCtrl,
                          decoration: const InputDecoration(
                            labelText: 'Game Type Key (e.g. standard_100)',
                          ),
                        ),
                        const SizedBox(height: 8),
                        TextField(
                          controller: _prizeTiersCtrl,
                          decoration: const InputDecoration(
                            labelText: 'Cash Tiers NGN (comma separated)',
                          ),
                        ),
                        const SizedBox(height: 8),
                        DropdownButtonFormField<String>(
                          value: _prizeType,
                          decoration: const InputDecoration(
                            labelText: 'Prize Type',
                          ),
                          items: const [
                            DropdownMenuItem(value: 'car', child: Text('Car Prize')),
                            DropdownMenuItem(value: 'cash', child: Text('Cash Prize')),
                            DropdownMenuItem(value: 'phone', child: Text('Phone')),
                            DropdownMenuItem(value: 'laptop', child: Text('Laptop')),
                            DropdownMenuItem(value: 'gadget', child: Text('Gadget')),
                            DropdownMenuItem(value: 'motorcycle', child: Text('Motorcycle')),
                            DropdownMenuItem(value: 'house', child: Text('House')),
                            DropdownMenuItem(value: 'land', child: Text('Land')),
                            DropdownMenuItem(value: 'custom', child: Text('Other Item')),
                          ],
                          onChanged: (v) {
                            if (v != null) setState(() => _prizeType = v);
                          },
                        ),
                        if (_prizeType != 'cash') ...[
                          const SizedBox(height: 8),
                          TextField(
                            controller: _prizeTitleCtrl,
                            decoration: const InputDecoration(labelText: 'Prize Name / Title'),
                          ),
                          const SizedBox(height: 8),
                          Row(
                            children: [
                              Expanded(
                                child: TextField(
                                  controller: _prizeBrandCtrl,
                                  decoration: const InputDecoration(labelText: 'Brand'),
                                ),
                              ),
                              const SizedBox(width: 8),
                              Expanded(
                                child: TextField(
                                  controller: _prizeModelCtrl,
                                  decoration: const InputDecoration(labelText: 'Model'),
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 8),
                          Row(
                            children: [
                              if (_prizeType == 'car') ...[
                                Expanded(
                                  child: TextField(
                                    controller: _prizeYearCtrl,
                                    keyboardType: TextInputType.number,
                                    decoration: const InputDecoration(labelText: 'Year'),
                                  ),
                                ),
                                const SizedBox(width: 8),
                                Expanded(
                                  child: TextField(
                                    controller: _prizeTrimCtrl,
                                    decoration: const InputDecoration(labelText: 'Trim'),
                                  ),
                                ),
                                const SizedBox(width: 8),
                              ],
                              Expanded(
                                child: TextField(
                                  controller: _prizeColorCtrl,
                                  decoration: const InputDecoration(labelText: 'Color'),
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 8),
                          Row(
                            children: [
                              Expanded(
                                child: TextField(
                                  controller: _prizeConditionCtrl,
                                  decoration: const InputDecoration(labelText: 'Condition'),
                                ),
                              ),
                              const SizedBox(width: 8),
                              Expanded(
                                child: TextField(
                                  controller: _prizeType == 'car' ? _prizeMileageCtrl : _prizeSpecsCtrl,
                                  decoration: InputDecoration(
                                    labelText: _prizeType == 'car' ? 'Mileage' : 'Specs',
                                  ),
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 8),
                          TextField(
                            controller: _prizeValueCtrl,
                            keyboardType: TextInputType.number,
                            decoration: const InputDecoration(labelText: 'Estimated Value (NGN)'),
                          ),
                          const SizedBox(height: 8),
                          TextField(
                            controller: _prizeDescCtrl,
                            maxLines: 2,
                            decoration: const InputDecoration(labelText: 'Prize Description'),
                          ),
                        ],
                        const SizedBox(height: 8),
                        DropdownButtonFormField<String>(
                          value: _showcaseStyle,
                          decoration: const InputDecoration(
                            labelText: 'Card Display Style',
                          ),
                          items: const [
                            DropdownMenuItem(
                              value: 'standard',
                              child: Text('Standard Game Card'),
                            ),
                            DropdownMenuItem(
                              value: 'mega_showcase',
                              child: Text('Mega / Billion / Luxury Showcase'),
                            ),
                          ],
                          onChanged: (v) {
                            if (v != null) setState(() => _showcaseStyle = v);
                          },
                        ),
                        SwitchListTile(
                          contentPadding: EdgeInsets.zero,
                          title: const Text('Auto-Renew Round After Full',
                              style: TextStyle(fontSize: 13)),
                          value: _autoRenew,
                          onChanged: (v) => setState(() => _autoRenew = v),
                        ),
                        Row(
                          children: [
                            Expanded(
                              child: TextField(
                                controller: _photoUrlCtrl,
                                decoration: InputDecoration(
                                  labelText: 'Prize Photo URL (${_prizePhotos.length}/16)',
                                ),
                              ),
                            ),
                            const SizedBox(width: 8),
                            OutlinedButton(
                              onPressed: () {
                                final url = _photoUrlCtrl.text.trim();
                                if (url.isNotEmpty && _prizePhotos.length < 16) {
                                  setState(() {
                                    _prizePhotos.add(url);
                                    _photoUrlCtrl.clear();
                                  });
                                }
                              },
                              child: const Text('Add Photo'),
                            ),
                          ],
                        ),
                        if (_prizePhotos.isNotEmpty) ...[
                          const SizedBox(height: 8),
                          Wrap(
                            spacing: 6,
                            runSpacing: 6,
                            children: _prizePhotos.asMap().entries.map((entry) {
                              return Chip(
                                label: Text(
                                  entry.key == 0 ? 'Cover #1' : 'Photo #${entry.key + 1}',
                                  style: const TextStyle(fontSize: 11),
                                ),
                                onDeleted: () => setState(() => _prizePhotos.removeAt(entry.key)),
                              );
                            }).toList(),
                          ),
                        ],
                        const SizedBox(height: 10),
                        ElevatedButton(
                          onPressed: _createCard,
                          child: const Text('Publish Card to FD53'),
                        ),
                        const Divider(height: 28),
                        Text(
                          'Future Game Types Registry (${gameTypes.length})',
                          style: Theme.of(context).textTheme.titleMedium,
                        ),
                        const SizedBox(height: 8),
                        ...gameTypes.map(
                          (gt) => ListTile(
                            contentPadding: EdgeInsets.zero,
                            dense: true,
                            title: Text('${gt['name']} (${gt['typeKey']})'),
                            subtitle: Text(
                                '${gt['description']} · Slots ${gt['minSlots']}-${gt['maxSlots']}'),
                          ),
                        ),
                        const SizedBox(height: 8),
                        TextField(
                          controller: _gtKeyCtrl,
                          decoration: const InputDecoration(
                              labelText: 'New Type Key (e.g. weekly_500)'),
                        ),
                        const SizedBox(height: 8),
                        TextField(
                          controller: _gtNameCtrl,
                          decoration:
                              const InputDecoration(labelText: 'Type Name'),
                        ),
                        const SizedBox(height: 8),
                        TextField(
                          controller: _gtDescCtrl,
                          decoration:
                              const InputDecoration(labelText: 'Description'),
                        ),
                        const SizedBox(height: 8),
                        OutlinedButton(
                          onPressed: () async {
                            if (_gtKeyCtrl.text.trim().isEmpty ||
                                _gtNameCtrl.text.trim().isEmpty) {
                              return;
                            }
                            await ref.read(adminServiceProvider).createGameType(
                                  typeKey: _gtKeyCtrl.text,
                                  name: _gtNameCtrl.text,
                                  description: _gtDescCtrl.text,
                                );
                            _gtKeyCtrl.clear();
                            _gtNameCtrl.clear();
                            _gtDescCtrl.clear();
                            await _load();
                            _toast('Future game type added');
                          },
                          child: const Text('Register Game Type'),
                        ),
                        const Divider(height: 28),
                        Text(
                          'Active Cards Control',
                          style: Theme.of(context).textTheme.titleMedium,
                        ),
                        ...cards.map(
                          (c) => Container(
                            margin: const EdgeInsets.only(bottom: 10),
                            padding: const EdgeInsets.all(10),
                            decoration: BoxDecoration(
                              color: NyvoraColors.surface,
                              borderRadius: BorderRadius.circular(14),
                              border: Border.all(color: NyvoraColors.border),
                            ),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Row(
                                  children: [
                                    if (c.primaryImageUrl != null && c.primaryImageUrl!.isNotEmpty)
                                      Padding(
                                        padding: const EdgeInsets.only(right: 10),
                                        child: ClipRRect(
                                          borderRadius: BorderRadius.circular(8),
                                          child: Image.network(
                                            c.primaryImageUrl!,
                                            width: 44,
                                            height: 44,
                                            fit: BoxFit.cover,
                                          ),
                                        ),
                                      ),
                                    Expanded(
                                      child: Column(
                                        crossAxisAlignment: CrossAxisAlignment.start,
                                        children: [
                                          Text(
                                            '${c.centeredLabel} · ${c.title}',
                                            style: const TextStyle(fontWeight: FontWeight.w700),
                                          ),
                                          Text(
                                            '${c.filledSlots}/${c.totalSlots} filled · R${c.roundNumber} · ${c.status} · ${c.entryPriceDisplay.formatted}',
                                            style: const TextStyle(
                                              fontSize: 11,
                                              color: NyvoraColors.textSecondary,
                                            ),
                                          ),
                                        ],
                                      ),
                                    ),
                                  ],
                                ),
                                const SizedBox(height: 6),
                                Wrap(
                                  spacing: 8,
                                  children: [
                                    OutlinedButton(
                                      onPressed: () async {
                                        await ref
                                            .read(adminServiceProvider)
                                            .updateCard(
                                              cardId: c.id,
                                              autoRenew: !c.autoRenew,
                                            );
                                        ref.invalidate(cardsProvider);
                                        await _load();
                                      },
                                      child: Text(
                                        'Auto-Renew: ${c.autoRenew ? 'ON' : 'OFF'}',
                                        style: TextStyle(
                                          color: c.autoRenew
                                              ? NyvoraColors.success
                                              : NyvoraColors.danger,
                                        ),
                                      ),
                                    ),
                                    TextButton(
                                      onPressed: () async {
                                        final nextStatus =
                                            c.status == 'paused' ? 'open' : 'paused';
                                        await ref
                                            .read(adminServiceProvider)
                                            .updateCard(
                                              cardId: c.id,
                                              status: nextStatus,
                                            );
                                        ref.invalidate(cardsProvider);
                                        await _load();
                                      },
                                      child: Text(
                                          c.status == 'paused' ? 'Open' : 'Pause'),
                                    ),
                                    TextButton(
                                      onPressed: () async {
                                        await ref
                                            .read(adminServiceProvider)
                                            .triggerManualRound(c.id);
                                        ref.invalidate(cardsProvider);
                                        ref.invalidate(winnersProvider);
                                        await _load();
                                      },
                                      child: const Text('Draw (AI Open)'),
                                    ),
                                  ],
                                ),
                              ],
                            ),
                          ),
                        ),
                      ],
                    ),

                    // 6. WORK MODULES TAB
                    ListView(
                      padding: const EdgeInsets.all(16),
                      children: [
                        Text(
                          'Work Modules & Admin Tools',
                          style: Theme.of(context).textTheme.titleMedium,
                        ),
                        const SizedBox(height: 8),
                        Wrap(
                          spacing: 8,
                          runSpacing: 6,
                          children: workModules.map((m) {
                            final key = m['moduleKey'].toString();
                            return ChoiceChip(
                              label: Text(m['title'].toString()),
                              selected: _activeModuleKey == key,
                              onSelected: (_) =>
                                  setState(() => _activeModuleKey = key),
                            );
                          }).toList(),
                        ),
                        const SizedBox(height: 12),
                        TextField(
                          controller: _modRecTitleCtrl,
                          decoration: const InputDecoration(
                            labelText: 'Add Record / Task / Shift / Article',
                          ),
                        ),
                        const SizedBox(height: 8),
                        ElevatedButton(
                          onPressed: () async {
                            if (_modRecTitleCtrl.text.trim().length < 2) return;
                            await ref
                                .read(adminServiceProvider)
                                .createModuleRecord(
                                  moduleKey: _activeModuleKey,
                                  title: _modRecTitleCtrl.text,
                                );
                            _modRecTitleCtrl.clear();
                            await _load();
                          },
                          child: const Text('Add Record to Active Module'),
                        ),
                        const SizedBox(height: 12),
                        ...moduleRecords
                            .where((r) => r['moduleKey'] == _activeModuleKey)
                            .map((r) {
                          final status = (r['status'] ?? 'open').toString();
                          return ListTile(
                            contentPadding: EdgeInsets.zero,
                            title: Text('${r['title']}'),
                            subtitle: Text(
                                '${r['priority']} · $status · ${r['assignedTo'] ?? 'unassigned'}'),
                            trailing: DropdownButton<String>(
                              value: const [
                                'open',
                                'in_progress',
                                'completed',
                                'archived',
                              ].contains(status)
                                  ? status
                                  : 'open',
                              items: const [
                                DropdownMenuItem(value: 'open', child: Text('open')),
                                DropdownMenuItem(
                                    value: 'in_progress',
                                    child: Text('in_progress')),
                                DropdownMenuItem(
                                    value: 'completed', child: Text('completed')),
                                DropdownMenuItem(
                                    value: 'archived', child: Text('archived')),
                              ],
                              onChanged: (next) async {
                                if (next == null) return;
                                await ref
                                    .read(adminServiceProvider)
                                    .updateModuleRecord(
                                      moduleKey: _activeModuleKey,
                                      recordId: r['recordId'].toString(),
                                      status: next,
                                    );
                                await _load();
                              },
                            ),
                          );
                        }),
                        const Divider(height: 28),
                        Text(
                          'Support Tickets (${supportTickets.length}) · Unread ${metrics['unreadSupportCount'] ?? 0}',
                          style: Theme.of(context).textTheme.titleMedium,
                        ),
                        ...supportTickets.map(
                          (t) {
                            final msgs = (t['messages'] as List<dynamic>? ?? const []);
                            return Card(
                              color: NyvoraColors.surface,
                              margin: const EdgeInsets.only(top: 8),
                              child: ListTile(
                                title: Text('${t['subject']} (${t['status']})'),
                                subtitle: Text(
                                  '${t['username']} · ${t['message']}\n${msgs.length} message(s)${(t['unreadCount'] ?? 0) > 0 ? ' · ${t['unreadCount']} unread' : ''}',
                                ),
                                trailing: TextButton(
                                  onPressed: () async {
                                    final replyCtrl = TextEditingController();
                                    String chosenStatus = (t['status'] ?? 'pending').toString();
                                    await showDialog<void>(
                                      context: context,
                                      builder: (ctx) => StatefulBuilder(
                                        builder: (ctx, setDlgState) => AlertDialog(
                                          backgroundColor: NyvoraColors.surface,
                                          title: Text('Reply: ${t['subject']}'),
                                          content: Column(
                                            mainAxisSize: MainAxisSize.min,
                                            children: [
                                              DropdownButtonFormField<String>(
                                                value: const ['open', 'pending', 'resolved', 'closed'].contains(chosenStatus)
                                                    ? chosenStatus
                                                    : 'pending',
                                                items: const [
                                                  DropdownMenuItem(value: 'open', child: Text('open')),
                                                  DropdownMenuItem(value: 'pending', child: Text('pending')),
                                                  DropdownMenuItem(value: 'resolved', child: Text('resolved')),
                                                  DropdownMenuItem(value: 'closed', child: Text('closed')),
                                                ],
                                                onChanged: (v) {
                                                  if (v != null) setDlgState(() => chosenStatus = v);
                                                },
                                              ),
                                              const SizedBox(height: 10),
                                              TextField(
                                                controller: replyCtrl,
                                                maxLines: 3,
                                                decoration: const InputDecoration(labelText: 'Reply message'),
                                              ),
                                            ],
                                          ),
                                          actions: [
                                            TextButton(
                                              onPressed: () => Navigator.of(ctx).pop(),
                                              child: const Text('Cancel'),
                                            ),
                                            FilledButton(
                                              onPressed: () async {
                                                await ref.read(adminServiceProvider).replySupportTicket(
                                                      ticketId: t['id'].toString(),
                                                      status: chosenStatus,
                                                      ownerReply: replyCtrl.text.trim(),
                                                    );
                                                if (ctx.mounted) Navigator.of(ctx).pop();
                                                await _load();
                                              },
                                              child: const Text('Save & Reply'),
                                            ),
                                          ],
                                        ),
                                      ),
                                    );
                                    replyCtrl.dispose();
                                  },
                                  child: const Text('Reply / Status'),
                                ),
                              ),
                            );
                          },
                        ),
                        const Divider(height: 28),
                        const Text(
                          'Register Custom Work Module',
                          style: TextStyle(fontWeight: FontWeight.w700),
                        ),
                        const SizedBox(height: 8),
                        TextField(
                          controller: _modTitleCtrl,
                          decoration:
                              const InputDecoration(labelText: 'Module Title'),
                        ),
                        const SizedBox(height: 8),
                        TextField(
                          controller: _modDescCtrl,
                          decoration:
                              const InputDecoration(labelText: 'Description'),
                        ),
                        const SizedBox(height: 8),
                        OutlinedButton(
                          onPressed: () async {
                            if (_modTitleCtrl.text.trim().length < 2) return;
                            await ref.read(adminServiceProvider).createWorkModule(
                                  title: _modTitleCtrl.text,
                                  description: _modDescCtrl.text,
                                );
                            _modTitleCtrl.clear();
                            _modDescCtrl.clear();
                            await _load();
                            _toast('Custom module created');
                          },
                          child: const Text('Create Work Module'),
                        ),
                      ],
                    ),

                    // 7. RULES, COMPLIANCE, AWARDS & AUDIT TAB
                    ListView(
                      padding: const EdgeInsets.all(16),
                      children: [
                        Text(
                          'Global Rules, Reservation Limits & Lexus Config',
                          style: Theme.of(context).textTheme.titleMedium,
                        ),
                        const SizedBox(height: 10),
                        Row(
                          children: [
                            Expanded(
                              child: TextField(
                                controller: _commissionCtrl,
                                keyboardType: const TextInputType.numberWithOptions(
                                    decimal: true),
                                decoration: const InputDecoration(
                                    labelText: 'Commission %'),
                              ),
                            ),
                            const SizedBox(width: 10),
                            Expanded(
                              child: TextField(
                                controller: _resTimeoutCtrl,
                                keyboardType: TextInputType.number,
                                decoration: const InputDecoration(
                                    labelText: 'Hold TTL (seconds)'),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 10),
                        Row(
                          children: [
                            Expanded(
                              child: TextField(
                                controller: _maxResCtrl,
                                keyboardType: TextInputType.number,
                                decoration: const InputDecoration(
                                    labelText: 'Max Held Numbers / User'),
                              ),
                            ),
                            const SizedBox(width: 10),
                            Expanded(
                              child: TextField(
                                controller: _kycThreshCtrl,
                                keyboardType: TextInputType.number,
                                decoration: const InputDecoration(
                                    labelText: 'KYC Threshold (NGN)'),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 10),
                        Row(
                          children: [
                            Expanded(
                              child: TextField(
                                controller: _lexusValCtrl,
                                keyboardType: TextInputType.number,
                                decoration: const InputDecoration(
                                    labelText: 'Lexus Value (NGN)'),
                              ),
                            ),
                            const SizedBox(width: 10),
                            Expanded(
                              child: TextField(
                                controller: _lexusMileageCtrl,
                                decoration:
                                    const InputDecoration(labelText: 'Mileage'),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 10),
                        Row(
                          children: [
                            Expanded(
                              child: TextField(
                                controller: _lexusVinCtrl,
                                decoration:
                                    const InputDecoration(labelText: 'VIN'),
                              ),
                            ),
                            const SizedBox(width: 10),
                            Expanded(
                              child: TextField(
                                controller: _lexusInspectionCtrl,
                                decoration: const InputDecoration(
                                    labelText: 'Inspection Status'),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 10),
                        Row(
                          children: [
                            Expanded(
                              child: TextField(
                                controller: _megaFirstPrizeCtrl,
                                keyboardType: TextInputType.number,
                                decoration: const InputDecoration(
                                    labelText: 'Mega 1st Prize (NGN)'),
                              ),
                            ),
                            const SizedBox(width: 10),
                            Expanded(
                              child: TextField(
                                controller: _megaSecondPrizeCtrl,
                                keyboardType: TextInputType.number,
                                decoration: const InputDecoration(
                                    labelText: 'Mega 2nd Prize (NGN)'),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 12),
                        ElevatedButton(
                          onPressed: _savingConfig ? null : _saveGlobalConfig,
                          child: _savingConfig
                              ? const SizedBox(
                                  width: 20,
                                  height: 20,
                                  child: CircularProgressIndicator(
                                      strokeWidth: 2),
                                )
                              : const Text('Save Global Config'),
                        ),
                        const SizedBox(height: 10),
                        OutlinedButton(
                          onPressed: () async {
                            final res = await ref
                                .read(adminServiceProvider)
                                .triggerBackup();
                            _toast(
                                'Backup created: ${res['backup']?['fileName'] ?? 'OK'}');
                          },
                          child: const Text('Create FD53 Backup Snapshot'),
                        ),
                        const SizedBox(height: 20),
                        Text(
                          'ISO Countries Compliance (${filteredCountries.length})',
                          style: Theme.of(context).textTheme.titleMedium,
                        ),
                        const SizedBox(height: 8),
                        TextField(
                          controller: _countrySearchCtrl,
                          onChanged: (v) => setState(() => _countryQuery = v),
                          decoration: const InputDecoration(
                            hintText: 'Filter ISO countries (NG, US, GB, ZA)',
                            isDense: true,
                            prefixIcon: Icon(Icons.search, size: 18),
                          ),
                        ),
                        ...filteredCountries.take(15).map((c) {
                          final override =
                              rulesMap[c.countryCode] as Map<String, dynamic>?;
                          final rawStatus = (override?['complianceStatus'] ??
                                  c.normalizedComplianceStatus)
                              .toString();
                          final normalized = const [
                            'real_money_enabled',
                            'compliance_pending',
                            'watch_only',
                            'blocked',
                          ].contains(rawStatus)
                              ? rawStatus
                              : (c.realMoneyEnabled
                                  ? 'real_money_enabled'
                                  : 'compliance_pending');
                          return ListTile(
                            contentPadding: EdgeInsets.zero,
                            title: Text(
                                '${c.flag} ${c.countryName} (${c.countryCode} · ${c.currencyCode})'),
                            trailing: DropdownButton<String>(
                              value: normalized,
                              items: const [
                                DropdownMenuItem(
                                    value: 'real_money_enabled',
                                    child: Text('Enabled')),
                                DropdownMenuItem(
                                    value: 'compliance_pending',
                                    child: Text('Pending')),
                                DropdownMenuItem(
                                    value: 'watch_only',
                                    child: Text('Watch Only')),
                                DropdownMenuItem(
                                    value: 'blocked', child: Text('Blocked')),
                              ],
                              onChanged: (v) {
                                if (v != null) {
                                  _setCountryStatus(c.countryCode, v);
                                }
                              },
                            ),
                          );
                        }),
                        if (awards.isNotEmpty) ...[
                          const Divider(height: 24),
                          Text(
                            'Vehicle & Prize Fulfillment (${awards.length})',
                            style: Theme.of(context).textTheme.titleMedium,
                          ),
                          ...awards.map((a) {
                            final status =
                                (a['claimstatus'] ?? 'pending_kyc').toString();
                            return ListTile(
                              contentPadding: EdgeInsets.zero,
                              title: Text(
                                  '#${a['rank']} ${a['winnerusername']} · ${a['vehiclemodel'] ?? a['prizetype']}'),
                              trailing: DropdownButton<String>(
                                value: const [
                                  'pending_kyc',
                                  'approved',
                                  'inspection_verified',
                                  'dispatched',
                                  'delivered',
                                ].contains(status)
                                    ? status
                                    : 'pending_kyc',
                                items: const [
                                  DropdownMenuItem(
                                      value: 'pending_kyc',
                                      child: Text('pending_kyc')),
                                  DropdownMenuItem(
                                      value: 'approved',
                                      child: Text('approved')),
                                  DropdownMenuItem(
                                      value: 'inspection_verified',
                                      child: Text('inspection_verified')),
                                  DropdownMenuItem(
                                      value: 'dispatched',
                                      child: Text('dispatched')),
                                  DropdownMenuItem(
                                      value: 'delivered',
                                      child: Text('delivered')),
                                ],
                                onChanged: (val) async {
                                  if (val == null || a['id'] == null) return;
                                  await ref
                                      .read(adminServiceProvider)
                                      .updateAwardStatus(
                                        awardId: a['id'].toString(),
                                        claimStatus: val,
                                      );
                                  await _load();
                                },
                              ),
                            );
                          }),
                        ],
                        if (auditLogs.isNotEmpty) ...[
                          const Divider(height: 24),
                          Text(
                            'Financial & Security Audit Logs',
                            style: Theme.of(context).textTheme.titleMedium,
                          ),
                          ...auditLogs.take(15).map(
                                (log) => ListTile(
                                  contentPadding: EdgeInsets.zero,
                                  dense: true,
                                  title: Text(
                                      '${log['eventType'] ?? 'event'} · ${log['status'] ?? ''}'),
                                  subtitle: Text(
                                    '${log['details'] ?? ''} · ${log['createdAt'] ?? ''}',
                                    maxLines: 2,
                                    overflow: TextOverflow.ellipsis,
                                  ),
                                ),
                              ),
                        ],
                        if (fxHistory.isNotEmpty) ...[
                          const Divider(height: 24),
                          Text(
                            'FX Snapshot Audit History',
                            style: Theme.of(context).textTheme.titleMedium,
                          ),
                          ...fxHistory.take(5).map(
                                (fx) => ListTile(
                                  contentPadding: EdgeInsets.zero,
                                  dense: true,
                                  title: Text(
                                      '${fx['provider'] ?? 'FX'} · ${fx['ratesCount'] ?? 0} currencies'),
                                  subtitle: Text('${fx['fetchedAt'] ?? ''}'),
                                ),
                              ),
                        ],
                      ],
                    ),
                  ],
                ),
    );
  }
}

class _StatCard extends StatelessWidget {
  const _StatCard({required this.label, required this.value});
  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: NyvoraColors.surface,
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: NyvoraColors.border),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              label,
              style: const TextStyle(
                fontSize: 11,
                color: NyvoraColors.textSecondary,
              ),
            ),
            const SizedBox(height: 4),
            Text(
              value,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w800),
            ),
          ],
        ),
      ),
    );
  }
}
