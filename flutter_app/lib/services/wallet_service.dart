import 'package:http/http.dart' as http;
import 'dart:convert';

class WalletService {
  final String baseUrl;
  WalletService({required this.baseUrl});

  Future<Map<String, dynamic>> initiateWithdrawal({
    required String accountNumber,
    required String bankCode,
    required double amount,
    String method = 'paystack',
  }) async {
    final res = await http.post(
      Uri.parse('$baseUrl/api/v1/wallet/withdraw'),
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({
        'accountNumber': accountNumber,
        'bankCode': bankCode,
        'amount': amount,
        'method': method,
      }),
    );
    return jsonDecode(res.body);
  }
}
