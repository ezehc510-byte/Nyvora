import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../models/config_model.dart';
import '../../state/app_providers.dart';
import '../theme/nyvora_theme.dart';

Future<void> showCountryCurrencyPicker(
  BuildContext context,
  WidgetRef ref, {
  void Function(CountryCurrencyOption option)? onPicked,
}) async {
  final cfg = await ref.read(rawConfigProvider.future);
  if (!context.mounted) return;

  await showModalBottomSheet<void>(
    context: context,
    backgroundColor: NyvoraColors.surface,
    isScrollControlled: true,
    shape: const RoundedRectangleBorder(
      borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
    ),
    builder: (ctx) => _CountryCurrencySheetBody(
      initialConfig: cfg,
      onPicked: onPicked,
    ),
  );
}

class _CountryCurrencySheetBody extends ConsumerStatefulWidget {
  const _CountryCurrencySheetBody({
    required this.initialConfig,
    this.onPicked,
  });

  final PlatformConfigModel initialConfig;
  final void Function(CountryCurrencyOption option)? onPicked;

  @override
  ConsumerState<_CountryCurrencySheetBody> createState() =>
      _CountryCurrencySheetBodyState();
}

class _CountryCurrencySheetBodyState
    extends ConsumerState<_CountryCurrencySheetBody> {
  final TextEditingController _searchCtrl = TextEditingController();
  String _query = '';
  int _tabIndex = 0; // 0 = Countries (245+), 1 = Live FX Currencies

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final cfg = ref.watch(configProvider).valueOrNull ?? widget.initialConfig;
    final q = _query.trim().toLowerCase();

    final filteredCountries = cfg.supportedCountries.where((c) {
      if (q.isEmpty) return true;
      return c.countryName.toLowerCase().contains(q) ||
          c.countryCode.toLowerCase().contains(q) ||
          c.currencyCode.toLowerCase().contains(q);
    }).toList();

    final filteredCurrencies = cfg.supportedCurrencies.where((cur) {
      if (q.isEmpty) return true;
      return cur.currencyCode.toLowerCase().contains(q) ||
          cur.currencySymbol.toLowerCase().contains(q) ||
          cur.sampleCountries.any((s) => s.toLowerCase().contains(q));
    }).toList();

    return SafeArea(
      child: DraggableScrollableSheet(
        initialChildSize: 0.78,
        minChildSize: 0.5,
        maxChildSize: 0.94,
        expand: false,
        builder: (_, scrollCtrl) => Column(
          children: [
            const SizedBox(height: 10),
            Container(
              width: 40,
              height: 4,
              decoration: BoxDecoration(
                color: NyvoraColors.border,
                borderRadius: BorderRadius.circular(99),
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 14, 20, 6),
              child: Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text(
                          'Global Country & Currency',
                          style: TextStyle(
                            fontSize: 17,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          '${cfg.supportedCountries.length} ISO countries · ${cfg.supportedCurrencies.length} live FX currencies · Canonical NGN',
                          style: const TextStyle(
                            fontSize: 11,
                            color: NyvoraColors.textSecondary,
                          ),
                        ),
                      ],
                    ),
                  ),
                  TextButton.icon(
                    onPressed: () async {
                      await ref
                          .read(gameServiceProvider)
                          .fetchConfig(refreshFx: true);
                      ref.invalidate(rawConfigProvider);
                    },
                    icon: const Icon(Icons.refresh, size: 16),
                    label: const Text('FX'),
                  ),
                ],
              ),
            ),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 20),
              child: Align(
                alignment: Alignment.centerLeft,
                child: Text(
                  'FX Provider: ${cfg.fx.provider} · Updated ${_shortIso(cfg.fx.fetchedAt)}',
                  style: const TextStyle(
                    fontSize: 11,
                    color: NyvoraColors.textMuted,
                  ),
                ),
              ),
            ),
            if (cfg.fx.fallbackApplied && (cfg.fx.fallbackReason ?? '').isNotEmpty)
              Padding(
                padding: const EdgeInsets.fromLTRB(20, 8, 20, 0),
                child: Container(
                  padding: const EdgeInsets.all(10),
                  decoration: BoxDecoration(
                    color: NyvoraColors.accent.withValues(alpha: 0.14),
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(
                      color: NyvoraColors.accent.withValues(alpha: 0.45),
                    ),
                  ),
                  child: Row(
                    children: [
                      const Icon(Icons.info_outline,
                          size: 16, color: NyvoraColors.accent),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          cfg.fx.fallbackReason!,
                          style: const TextStyle(
                            fontSize: 11,
                            color: NyvoraColors.textPrimary,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 10, 16, 8),
              child: TextField(
                controller: _searchCtrl,
                onChanged: (v) => setState(() => _query = v),
                decoration: InputDecoration(
                  hintText: 'Search country, ISO code (NG, JP, BR) or currency (NGN, JPY)...',
                  isDense: true,
                  prefixIcon: const Icon(Icons.search, size: 18),
                  suffixIcon: _query.isNotEmpty
                      ? IconButton(
                          icon: const Icon(Icons.clear, size: 18),
                          onPressed: () {
                            _searchCtrl.clear();
                            setState(() => _query = '');
                          },
                        )
                      : null,
                ),
              ),
            ),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16),
              child: Row(
                children: [
                  Expanded(
                    child: ChoiceChip(
                      label: Center(
                        child: Text('Countries (${filteredCountries.length})'),
                      ),
                      selected: _tabIndex == 0,
                      onSelected: (_) => setState(() => _tabIndex = 0),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: ChoiceChip(
                      label: Center(
                        child: Text('FX Currencies (${filteredCurrencies.length})'),
                      ),
                      selected: _tabIndex == 1,
                      onSelected: (_) => setState(() => _tabIndex = 1),
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 8),
            Expanded(
              child: _tabIndex == 0
                  ? ListView.separated(
                      controller: scrollCtrl,
                      padding: const EdgeInsets.fromLTRB(16, 4, 16, 20),
                      itemCount: filteredCountries.length,
                      separatorBuilder: (_, __) => const SizedBox(height: 8),
                      itemBuilder: (_, idx) {
                        final c = filteredCountries[idx];
                        final selected = c.countryCode == cfg.activeCountry;
                        return ListTile(
                          tileColor: selected
                              ? NyvoraColors.accent.withValues(alpha: 0.14)
                              : NyvoraColors.surfaceElevated,
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(14),
                            side: BorderSide(
                              color: selected
                                  ? NyvoraColors.accent
                                  : NyvoraColors.border,
                            ),
                          ),
                          leading:
                              Text(c.flag, style: const TextStyle(fontSize: 24)),
                          title: Text(
                            '${c.countryName} (${c.currencyCode} ${c.currencySymbol})',
                            style: const TextStyle(
                              fontWeight: FontWeight.w700,
                              fontSize: 14,
                            ),
                          ),
                          subtitle: Text(
                            c.realMoneyEnabled
                                ? '${c.regulatoryBody} · Enabled${c.fxAvailable ? '' : ' · FX Fallback'}'
                                : c.normalizedComplianceStatus == 'blocked'
                                    ? '${c.regulatoryBody} · Blocked'
                                    : c.normalizedComplianceStatus == 'watch_only'
                                        ? '${c.regulatoryBody} · Watch & Browse Only'
                                        : '${c.regulatoryBody} · Compliance Pending',
                            style: TextStyle(
                              fontSize: 11,
                              color: c.realMoneyEnabled
                                  ? NyvoraColors.success
                                  : NyvoraColors.accent,
                            ),
                          ),
                          trailing: selected
                              ? const Icon(Icons.check_circle,
                                  color: NyvoraColors.accent)
                              : const Icon(Icons.chevron_right_rounded),
                          onTap: () async {
                            Navigator.of(context).pop();
                            await selectCountryCurrencyAndRefresh(
                              ref,
                              countryCode: c.countryCode,
                              currencyCode: c.currencyCode,
                            );
                            widget.onPicked?.call(c);
                          },
                        );
                      },
                    )
                  : ListView.separated(
                      controller: scrollCtrl,
                      padding: const EdgeInsets.fromLTRB(16, 4, 16, 20),
                      itemCount: filteredCurrencies.length,
                      separatorBuilder: (_, __) => const SizedBox(height: 8),
                      itemBuilder: (_, idx) {
                        final cur = filteredCurrencies[idx];
                        final selected = cur.currencyCode == cfg.activeCurrency;
                        return ListTile(
                          tileColor: selected
                              ? NyvoraColors.accent.withValues(alpha: 0.14)
                              : NyvoraColors.surfaceElevated,
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(14),
                            side: BorderSide(
                              color: selected
                                  ? NyvoraColors.accent
                                  : NyvoraColors.border,
                            ),
                          ),
                          leading: CircleAvatar(
                            backgroundColor:
                                NyvoraColors.accent.withValues(alpha: 0.18),
                            child: Text(
                              cur.currencySymbol,
                              style: const TextStyle(
                                fontWeight: FontWeight.w800,
                                fontSize: 13,
                                color: NyvoraColors.accent,
                              ),
                            ),
                          ),
                          title: Text(
                            '${cur.currencyCode} (${cur.currencySymbol})',
                            style: const TextStyle(
                              fontWeight: FontWeight.w700,
                              fontSize: 14,
                            ),
                          ),
                          subtitle: Text(
                            '1 NGN = ${cur.fxRateFromNgn.toStringAsPrecision(4)} ${cur.currencyCode}'
                            '${cur.sampleCountries.isNotEmpty ? ' · ${cur.sampleCountries.take(3).join(', ')}' : ''}',
                            style: const TextStyle(
                              fontSize: 11,
                              color: NyvoraColors.textSecondary,
                            ),
                          ),
                          trailing: selected
                              ? const Icon(Icons.check_circle,
                                  color: NyvoraColors.accent)
                              : const Icon(Icons.chevron_right_rounded),
                          onTap: () async {
                            Navigator.of(context).pop();
                            await selectCountryCurrencyAndRefresh(
                              ref,
                              countryCode: cfg.activeCountry,
                              currencyCode: cur.currencyCode,
                            );
                          },
                        );
                      },
                    ),
            ),
          ],
        ),
      ),
    );
  }
}

String _shortIso(String iso) {
  if (iso.isEmpty) return 'Live';
  final parsed = DateTime.tryParse(iso)?.toLocal();
  if (parsed == null) return iso;
  final hh = parsed.hour.toString().padLeft(2, '0');
  final mm = parsed.minute.toString().padLeft(2, '0');
  return '$hh:$mm';
}
