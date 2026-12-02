import 'dart:async';
import 'dart:convert';
import 'package:web_socket_channel/web_socket_channel.dart';
import '../config/env_config.dart';
import '../storage/secure_token_storage.dart';

class WsEvent {
  WsEvent({required this.type, required this.payload});

  final String type;
  final Map<String, dynamic> payload;
}

class WsClient {
  WsClient({required SecureTokenStorage tokenStorage})
      : _tokenStorage = tokenStorage;

  final SecureTokenStorage _tokenStorage;
  WebSocketChannel? _channel;
  StreamSubscription<dynamic>? _subscription;
  final _controller = StreamController<WsEvent>.broadcast();
  Timer? _reconnectTimer;
  String? _activeRoomCardId;
  bool _disposed = false;
  int _retryAttempt = 0;

  Stream<WsEvent> get events => _controller.stream;

  Future<void> connect({String? roomCardId}) async {
    _activeRoomCardId = roomCardId ?? _activeRoomCardId;
    await _closeSocket();
    final token = await _tokenStorage.getAccessToken();
    final uri = Uri.parse(EnvConfig.resolvedWsUrl).replace(
      queryParameters: {
        if (token != null && token.isNotEmpty) 'token': token,
        if (_activeRoomCardId != null) 'cardId': _activeRoomCardId,
      },
    );

    try {
      _channel = WebSocketChannel.connect(uri);
      _retryAttempt = 0;
      _subscription = _channel!.stream.listen(
        (raw) {
          if (raw is String) {
            final decoded = jsonDecode(raw) as Map<String, dynamic>;
            _controller.add(
              WsEvent(
                type: (decoded['type'] ?? '').toString(),
                payload: (decoded['payload'] as Map<String, dynamic>?) ?? {},
              ),
            );
          }
        },
        onError: (_) => _scheduleReconnect(),
        onDone: _scheduleReconnect,
      );
      if (_activeRoomCardId != null) {
        joinCardRoom(_activeRoomCardId!);
      }
    } catch (_) {
      _scheduleReconnect();
    }
  }

  void joinCardRoom(String cardId) {
    _activeRoomCardId = cardId;
    send('room:join', {'cardId': cardId});
  }

  void send(String type, Map<String, dynamic> payload) {
    _channel?.sink.add(jsonEncode({'type': type, 'payload': payload}));
  }

  void _scheduleReconnect() {
    if (_disposed) return;
    _reconnectTimer?.cancel();
    final seconds = (_retryAttempt < 5) ? (1 << _retryAttempt) : 16;
    _retryAttempt++;
    _reconnectTimer = Timer(Duration(seconds: seconds), () {
      connect(roomCardId: _activeRoomCardId);
    });
  }

  Future<void> _closeSocket() async {
    _reconnectTimer?.cancel();
    await _subscription?.cancel();
    await _channel?.sink.close();
    _channel = null;
  }

  Future<void> dispose() async {
    _disposed = true;
    await _closeSocket();
    await _controller.close();
  }
}
