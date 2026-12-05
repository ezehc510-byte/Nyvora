import 'package:flutter/material.dart';
import 'package:nyvora/services/wallet_service.dart';

// Simplified withdrawal screen scaffold for Paystack flow
// bank -> account number -> auto-resolve account name -> submit
class WithdrawScreen extends StatefulWidget {
  final WalletService walletService;
  const WithdrawScreen({super.key, required this.walletService});

  @override
  State<WithdrawScreen> createState() => _WithdrawScreenState();
}

enum _Step { bank, accountNumber, resolve, submit }

class _WithdrawScreenState extends State<WithdrawScreen> {
  final TextEditingController _accountNumberController = TextEditingController();
  String? _selectedBankCode;
  String? _resolvedAccountName;
  double _amount = 0;
  bool _loading = false;
  String? _error;

  Future<void> _resolveAccountName() async {
    if (_selectedBankCode == null || _accountNumberController.text.length < 10) return;
    setState(() => _loading = true);
    // call resolve-account endpoint
    setState(() => _loading = false);
    setState(() => _resolvedAccountName = 'Resolved Account Name');
  }

  Future<void> _submit() async {
    if (_selectedBankCode == null || _resolvedAccountName == null) return;
    setState(() => _loading = true);
    try {
      await widget.walletService.initiateWithdrawal(
        accountNumber: _accountNumberController.text,
        bankCode: _selectedBankCode!,
        amount: _amount,
        method: 'paystack',
      );
      if (mounted) Navigator.of(context).pop();
    } catch (e) {
      setState(() => _error = e.toString());
    } finally {
      setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Withdraw')),
      body: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          children: [
            DropdownButton<String>(
              hint: const Text('Select bank'),
              value: _selectedBankCode,
              items: const [],
              onChanged: (v) => setState(() => _selectedBankCode = v),
            ),
            TextField(
              controller: _accountNumberController,
              decoration: const InputDecoration(labelText: 'Account number'),
              onChanged: (_) => _resolveAccountName(),
            ),
            if (_resolvedAccountName != null) Text('Account name: $_resolvedAccountName'),
            TextField(
              decoration: const InputDecoration(labelText: 'Amount'),
              onChanged: (v) => _amount = double.tryParse(v) ?? 0,
            ),
            ElevatedButton(
              onPressed: _loading ? null : _submit,
              child: Text(_loading ? 'Processing...' : 'Submit withdrawal'),
            ),
            if (_error != null) Text(_error!, style: const TextStyle(color: Colors.red)),
          ],
        ),
      ),
    );
  }
}
