import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../core/theme/nyvora_theme.dart';
import '../../../models/config_model.dart';
import '../../../state/app_providers.dart';

class DepositScreen extends ConsumerStatefulWidget {
  const DepositScreen({super.key});

  @override
  ConsumerState<DepositScreen> createState() => _DepositScreenState();
}

class _DepositScreenState extends ConsumerState<DepositScreen> {
  final _formKey = GlobalKey<FormState>();
  final _amountCtrl = TextEditingController(text: '5000');
  String _method = 'afriex';
  String? _idempotencyKey;
  PaymentIntentModel? _pendingIntent;
  bool _loading = false;
  bool _confirming = false;
  String? _error;

  @override
  void dispose() {
    _amountCtrl.dispose();
    super.dispose();
  }

  String _ensureIdempotencyKey() {
    return _idempotencyKey ??= 'dep_${DateTime.now().microsecondsSinceEpoch}';
  }

  Future<void> _submit(String activeCurrency, String activeCountry) async {
    if (!_formKey.currentState!.validate()) return;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final amount = double.parse(_amountCtrl.text.trim());
      final result = await ref.read(walletServiceProvider).deposit(
            amount: amount,
            currency: activeCurrency,
            method: _method,
            countryCode: activeCountry,
            idempotencyKey: _ensureIdempotencyKey(),
          );
      if (!mounted) return;
      if (result.requiresConfirmation && result.depositIntent != null) {
        setState(() {
          _pendingIntent = result.depositIntent;
          _loading = false;
        });
        return;
      }
      _idempotencyKey = null;
      ref.invalidate(walletProvider);
      ref.invalidate(notificationsProvider);
      context.pop();
    } catch (e) {
      setState(() {
        _error = e.toString();
        _loading = false;
      });
    }
  }

  Future<void> _handleIntentAction(String outcome) async {
    final intent = _pendingIntent;
    if (intent == null) return;
    setState(() {
      _confirming = true;
      _error = null;
    });
    try {
      final wallet = await ref.read(walletServiceProvider).confirmDepositIntent(
            intentId: intent.intentId,
            outcome: outcome,
          );
      if (!mounted) return;
      if (outcome == 'confirm') {
        if (wallet == null) {
          setState(() => _confirming = false);
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(
              content: Text(
                'Deposit still awaiting settlement from live Afriex API. Complete checkout first.',
              ),
            ),
          );
          return;
        }
        _idempotencyKey = null;
        ref.invalidate(walletProvider);
        ref.invalidate(notificationsProvider);
        context.pop();
      } else {
        _idempotencyKey = null;
        ref.invalidate(walletProvider);
        ref.invalidate(notificationsProvider);
        setState(() {
          _pendingIntent = null;
          _confirming = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _error = e.toString();
          _confirming = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final cfg = ref.watch(configProvider).valueOrNull;
    final activeOpt = cfg?.activeCountryOption;
    final activeCountry = cfg?.activeCountry ?? 'NG';
    final currency = cfg?.activeCurrency ?? 'NGN';
    final symbol = activeOpt?.currencySymbol ?? '₦';
    final realMoneyAllowed = cfg?.realMoneyAllowed ?? true;

    final providers = cfg?.paymentProviders
            .where((p) => p.supportsDeposits && p.id != 'wallet')
            .toList() ??
        const <PaymentProviderModel>[];
    final selectedMethod = providers.any((p) => p.id == _method)
        ? _method
        : (providers.any((p) => p.id == 'afriex')
            ? 'afriex'
            : (providers.isNotEmpty ? providers.first.id : 'afriex'));
    final presets = currency == 'NGN'
        ? const ['1000', '2500', '5000', '25000']
        : const ['10', '25', '50', '100'];

    return Scaffold(
      appBar: AppBar(title: Text('Deposit ($currency)')),
      body: Padding(
        padding: const EdgeInsets.all(20),
        child: Form(
          key: _formKey,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              if (!realMoneyAllowed) ...[
                Container(
                  padding: const EdgeInsets.all(12),
                  margin: const EdgeInsets.only(bottom: 14),
                  decoration: BoxDecoration(
                    color: NyvoraColors.danger.withValues(alpha: 0.14),
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(
                        color: NyvoraColors.danger.withValues(alpha: 0.5)),
                  ),
                  child: Text(
                    cfg?.countryRule?.normalizedComplianceStatus == 'unsupported'
                        ? 'Unsupported country (${activeOpt?.countryName ?? activeCountry}): real-money deposits are unavailable.'
                        : 'Real-money deposits are disabled for ${activeOpt?.countryName ?? activeCountry}.',
                    style:
                        const TextStyle(color: NyvoraColors.danger, fontSize: 12),
                  ),
                ),
              ],
              TextFormField(
                controller: _amountCtrl,
                onChanged: (_) => _idempotencyKey = null,
                keyboardType:
                    const TextInputType.numberWithOptions(decimal: true),
                decoration: InputDecoration(
                  labelText: 'Amount ($currency)',
                  prefixText: '$symbol ',
                ),
                validator: (v) {
                  final parsed = double.tryParse(v ?? '');
                  if (parsed == null || parsed <= 0) {
                    return 'Enter an amount greater than 0';
                  }
                  return null;
                },
              ),
              const SizedBox(height: 16),
              Wrap(
                spacing: 8,
                children: presets
                    .map(
                      (preset) => ActionChip(
                        label: Text('$symbol$preset'),
                        backgroundColor: NyvoraColors.surface,
                        onPressed: () {
                          _idempotencyKey = null;
                          _amountCtrl.text = preset;
                        },
                      ),
                    )
                    .toList(),
              ),
              const SizedBox(height: 20),
              DropdownButtonFormField<String>(
                value: selectedMethod,
                decoration:
                    const InputDecoration(labelText: 'Payment Provider'),
                items: providers.isNotEmpty
                    ? providers
                        .map(
                          (p) => DropdownMenuItem(
                            value: p.id,
                            child: Text('${p.name} · ${p.subtitle}'),
                          ),
                        )
                        .toList()
                    : const [
                        DropdownMenuItem(
                            value: 'paystack', child: Text('Paystack')),
                        DropdownMenuItem(
                            value: 'afriex', child: Text('Afriex Global FX')),
                        DropdownMenuItem(value: 'stripe', child: Text('Stripe')),
                      ],
                onChanged: (v) => setState(() {
                  _method = v ?? 'afriex';
                  _idempotencyKey = null;
                  _pendingIntent = null;
                }),
              ),
              const SizedBox(height: 10),
              const Text(
                'Deposits settle in canonical NGN only after external provider confirmation.',
                style: TextStyle(fontSize: 11, color: NyvoraColors.textMuted),
              ),
              if (_pendingIntent != null) ...[
                const SizedBox(height: 14),
                Container(
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(
                    color: const Color(0xFF38BDF8).withValues(alpha: 0.12),
                    borderRadius: BorderRadius.circular(14),
                    border: Border.all(color: const Color(0xFF38BDF8)),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'Pending ${_pendingIntent!.providerName ?? _pendingIntent!.provider.toUpperCase()} Authorization',
                        style: const TextStyle(
                          fontWeight: FontWeight.w800,
                          color: Color(0xFF38BDF8),
                        ),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        'Ref: ${_pendingIntent!.reference} · ${_pendingIntent!.displayCurrency} ${_pendingIntent!.displayAmount.toStringAsFixed(2)}',
                        style: const TextStyle(
                            fontSize: 12, color: NyvoraColors.textSecondary),
                      ),
                      if ((_pendingIntent!.instructions ?? '').isNotEmpty)
                        Padding(
                          padding: const EdgeInsets.only(top: 6),
                          child: Text(
                            _pendingIntent!.instructions!,
                            style: const TextStyle(fontSize: 11),
                          ),
                        ),
                      if ((_pendingIntent!.checkoutUrl ?? '').isNotEmpty)
                        Padding(
                          padding: const EdgeInsets.only(top: 6),
                          child: SelectableText(
                            'Checkout URL: ${_pendingIntent!.checkoutUrl}',
                            style: const TextStyle(
                              fontSize: 11,
                              color: Color(0xFF38BDF8),
                              decoration: TextDecoration.underline,
                            ),
                          ),
                        ),
                      const SizedBox(height: 10),
                      Row(
                        children: [
                          Expanded(
                            child: OutlinedButton(
                              onPressed: _confirming
                                  ? null
                                  : () => _handleIntentAction('cancel'),
                              child: const Text('Cancel'),
                            ),
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: ElevatedButton(
                              onPressed: _confirming
                                  ? null
                                  : () => _handleIntentAction('confirm'),
                              child: _confirming
                                  ? const SizedBox(
                                      width: 18,
                                      height: 18,
                                      child: CircularProgressIndicator(
                                          strokeWidth: 2),
                                    )
                                  : Text(
                                      _pendingIntent!.provider == 'afriex'
                                          ? 'Verify Status'
                                          : 'Confirm Deposit',
                                    ),
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
              ],
              if (_error != null) ...[
                const SizedBox(height: 14),
                Text(_error!, style: const TextStyle(color: NyvoraColors.danger)),
              ],
              const Spacer(),
              ElevatedButton(
                onPressed: (_loading || !realMoneyAllowed || _pendingIntent != null)
                    ? null
                    : () => _submit(currency, activeCountry),
                child: _loading
                    ? const SizedBox(
                        width: 20,
                        height: 20,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : Text(realMoneyAllowed
                        ? 'Initiate Deposit'
                        : 'Deposits Disabled ($activeCountry)'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
