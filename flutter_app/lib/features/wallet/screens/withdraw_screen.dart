import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../core/theme/nyvora_theme.dart';
import '../../../models/config_model.dart';
import '../../../state/app_providers.dart';

class WithdrawScreen extends ConsumerStatefulWidget {
  const WithdrawScreen({super.key});

  @override
  ConsumerState<WithdrawScreen> createState() => _WithdrawScreenState();
}

class _WithdrawScreenState extends ConsumerState<WithdrawScreen> {
  final _formKey = GlobalKey<FormState>();
  final _amountCtrl = TextEditingController();
  final _destinationCtrl = TextEditingController();
  String _method = 'afriex';
  String? _idempotencyKey;
  PaymentIntentModel? _pendingIntent;
  bool _loading = false;
  bool _confirming = false;
  String? _error;

  @override
  void dispose() {
    _amountCtrl.dispose();
    _destinationCtrl.dispose();
    super.dispose();
  }

  String _ensureIdempotencyKey() {
    return _idempotencyKey ??= 'wd_${DateTime.now().microsecondsSinceEpoch}';
  }

  Future<void> _submit(
    String currency,
    String activeCountry,
    String selectedMethod,
  ) async {
    if (!_formKey.currentState!.validate()) return;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final result = await ref.read(walletServiceProvider).withdraw(
            amount: double.parse(_amountCtrl.text.trim()),
            currency: currency,
            destination: _destinationCtrl.text,
            method: selectedMethod,
            countryCode: activeCountry,
            idempotencyKey: _ensureIdempotencyKey(),
          );
      if (!mounted) return;
      if (result.requiresConfirmation && result.withdrawIntent != null) {
        ref.invalidate(walletProvider);
        ref.invalidate(notificationsProvider);
        setState(() {
          _pendingIntent = result.withdrawIntent;
          _loading = false;
        });
        return;
      }
      _idempotencyKey = null;
      ref.invalidate(walletProvider);
      ref.invalidate(notificationsProvider);
      context.pop();
    } catch (e) {
      if (mounted) {
        setState(() {
          _error = e.toString();
          _loading = false;
        });
      }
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
      final wallet = await ref.read(walletServiceProvider).confirmPaymentIntent(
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
                'Payout still processing on live Afriex API. Check status again shortly.',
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
    final wallet = ref.watch(walletProvider).valueOrNull;
    final cfg = ref.watch(configProvider).valueOrNull;
    final activeCountry = cfg?.activeCountry ?? 'NG';
    final balance = wallet?.balance ?? 0;
    final currency = wallet?.currency ?? cfg?.activeCurrency ?? 'NGN';
    final symbol =
        wallet?.currencySymbol ?? cfg?.activeCountryOption.currencySymbol ?? '₦';
    final realMoneyAllowed = cfg?.realMoneyAllowed ?? true;

    final providers = cfg?.paymentProviders
            .where((p) => p.supportsWithdrawals && p.id != 'wallet')
            .toList() ??
        const <PaymentProviderModel>[];
    final selectedMethod = providers.any((p) => p.id == _method)
        ? _method
        : (providers.any((p) => p.id == 'afriex')
            ? 'afriex'
            : (providers.isNotEmpty ? providers.first.id : 'afriex'));

    return Scaffold(
      appBar: AppBar(title: Text('Withdraw ($currency)')),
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
                        ? 'Unsupported country (${cfg?.activeCountryOption.countryName ?? activeCountry}): real-money withdrawals are unavailable.'
                        : 'Real-money withdrawals are disabled for ${cfg?.activeCountryOption.countryName ?? activeCountry}.',
                    style:
                        const TextStyle(color: NyvoraColors.danger, fontSize: 12),
                  ),
                ),
              ],
              Text(
                'Available: ${wallet?.formattedBalance ?? '$symbol${balance.toStringAsFixed(2)}'}',
                style: const TextStyle(
                  color: NyvoraColors.textSecondary,
                  fontWeight: FontWeight.w600,
                ),
              ),
              const SizedBox(height: 16),
              DropdownButtonFormField<String>(
                value: selectedMethod,
                decoration:
                    const InputDecoration(labelText: 'Payout Rail (FD53 Server)'),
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
                            value: 'afriex', child: Text('Afriex Global FX')),
                        DropdownMenuItem(
                            value: 'paystack', child: Text('Paystack')),
                      ],
                onChanged: (v) => setState(() {
                  _method = v ?? 'afriex';
                  _idempotencyKey = null;
                  _pendingIntent = null;
                }),
              ),
              const SizedBox(height: 16),
              TextFormField(
                controller: _amountCtrl,
                onChanged: (_) => _idempotencyKey = null,
                keyboardType:
                    const TextInputType.numberWithOptions(decimal: true),
                decoration: InputDecoration(
                  labelText: 'Withdrawal amount ($currency)',
                  prefixText: '$symbol ',
                ),
                validator: (v) {
                  final parsed = double.tryParse(v ?? '');
                  if (parsed == null || parsed <= 0) {
                    return 'Enter a valid amount';
                  }
                  if (parsed > balance) {
                    return 'Insufficient wallet balance';
                  }
                  return null;
                },
              ),
              const SizedBox(height: 16),
              TextFormField(
                controller: _destinationCtrl,
                onChanged: (_) => _idempotencyKey = null,
                decoration: const InputDecoration(
                  labelText:
                      'Payout destination (Bank / Mobile Money / IBAN)',
                ),
                validator: (v) => (v == null || v.trim().length < 4)
                    ? 'Enter a valid payout destination'
                    : null,
              ),
              const SizedBox(height: 8),
              const Text(
                'Payouts route securely through FD53 backend rails. Failed or cancelled payouts automatically refund your wallet.',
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
                        'Pending ${_pendingIntent!.providerName ?? _pendingIntent!.provider.toUpperCase()} Payout',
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
                      const SizedBox(height: 10),
                      Row(
                        children: [
                          Expanded(
                            child: OutlinedButton(
                              onPressed: _confirming
                                  ? null
                                  : () => _handleIntentAction('cancel'),
                              child: const Text('Cancel & Refund'),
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
                                          ? 'Verify Payout Status'
                                          : 'Confirm Payout',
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
                    : () => _submit(currency, activeCountry, selectedMethod),
                child: _loading
                    ? const SizedBox(
                        width: 20,
                        height: 20,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : Text(realMoneyAllowed
                        ? 'Submit Withdrawal'
                        : 'Withdrawals Disabled ($activeCountry)'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
