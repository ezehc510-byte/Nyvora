import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/theme/nyvora_theme.dart';
import '../../../models/notification_model.dart';
import '../../../state/app_providers.dart';

class SupportScreen extends ConsumerStatefulWidget {
  const SupportScreen({super.key});

  @override
  ConsumerState<SupportScreen> createState() => _SupportScreenState();
}

class _SupportScreenState extends ConsumerState<SupportScreen> {
  final _formKey = GlobalKey<FormState>();
  final _subjectCtrl = TextEditingController();
  final _messageCtrl = TextEditingController();
  final _replyCtrl = TextEditingController();
  List<SupportTicketModel> _tickets = [];
  String? _activeTicketId;
  List<SupportMessageModel> _activeMessages = [];
  bool _loadingThread = false;
  bool _submitting = false;
  bool _sendingReply = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _loadTickets();
  }

  Future<void> _loadTickets() async {
    try {
      final list = await ref.read(notificationServiceProvider).fetchTickets();
      if (mounted) setState(() => _tickets = list);
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    }
  }

  Future<void> _toggleTicketThread(String ticketId) async {
    if (_activeTicketId == ticketId) {
      setState(() => _activeTicketId = null);
      return;
    }
    setState(() {
      _activeTicketId = ticketId;
      _loadingThread = true;
      _error = null;
    });
    try {
      final msgs = await ref.read(notificationServiceProvider).fetchTicketMessages(ticketId);
      if (mounted) {
        setState(() {
          _activeMessages = msgs;
          _loadingThread = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _loadingThread = false;
          _error = e.toString();
        });
      }
    }
  }

  @override
  void dispose() {
    _subjectCtrl.dispose();
    _messageCtrl.dispose();
    _replyCtrl.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;
    setState(() {
      _submitting = true;
      _error = null;
    });
    try {
      final created = await ref.read(notificationServiceProvider).submitTicket(
            subject: _subjectCtrl.text,
            message: _messageCtrl.text,
          );
      _subjectCtrl.clear();
      _messageCtrl.clear();
      setState(() {
        _tickets = [created, ..._tickets];
        _submitting = false;
      });
      await _toggleTicketThread(created.id);
    } catch (e) {
      if (mounted) {
        setState(() {
          _submitting = false;
          _error = e.toString();
        });
      }
    }
  }

  Future<void> _sendReply(String ticketId) async {
    final text = _replyCtrl.text.trim();
    if (text.isEmpty || _sendingReply) return;
    setState(() {
      _sendingReply = true;
      _error = null;
    });
    try {
      final msg = await ref.read(notificationServiceProvider).sendTicketReply(
            ticketId: ticketId,
            message: text,
          );
      _replyCtrl.clear();
      if (mounted) {
        setState(() {
          _activeMessages = [..._activeMessages, msg];
          _sendingReply = false;
        });
      }
      await _loadTickets();
    } catch (e) {
      if (mounted) {
        setState(() {
          _sendingReply = false;
          _error = e.toString();
        });
      }
    }
  }

  Future<void> _toggleStatus(SupportTicketModel t) async {
    final nextStatus = t.status == 'closed' ? 'open' : 'closed';
    try {
      await ref.read(notificationServiceProvider).updateTicketStatus(
            ticketId: t.id,
            status: nextStatus,
          );
      await _loadTickets();
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Help Center')),
      body: RefreshIndicator(
        onRefresh: _loadTickets,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            if (_error != null) ...[
              Container(
                padding: const EdgeInsets.all(10),
                margin: const EdgeInsets.only(bottom: 12),
                decoration: BoxDecoration(
                  color: NyvoraColors.danger.withValues(alpha: 0.14),
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Text(_error!, style: const TextStyle(color: NyvoraColors.danger, fontSize: 12)),
              ),
            ],
            Form(
              key: _formKey,
              child: Column(
                children: [
                  TextFormField(
                    controller: _subjectCtrl,
                    decoration: const InputDecoration(labelText: 'Subject'),
                    validator: (v) => (v == null || v.trim().length < 3)
                        ? 'Enter a subject'
                        : null,
                  ),
                  const SizedBox(height: 12),
                  TextFormField(
                    controller: _messageCtrl,
                    maxLines: 4,
                    decoration: const InputDecoration(labelText: 'How can we help?'),
                    validator: (v) => (v == null || v.trim().length < 5)
                        ? 'Provide at least 5 characters'
                        : null,
                  ),
                  const SizedBox(height: 16),
                  ElevatedButton(
                    onPressed: _submitting ? null : _submit,
                    child: Text(_submitting ? 'Sending...' : 'Send Support Request'),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 28),
            Text('Your Tickets (${_tickets.length})', style: Theme.of(context).textTheme.titleMedium),
            const SizedBox(height: 10),
            ..._tickets.map(
              (t) {
                final isOpen = _activeTicketId == t.id;
                return Container(
                  margin: const EdgeInsets.only(bottom: 10),
                  decoration: BoxDecoration(
                    color: NyvoraColors.surface,
                    borderRadius: BorderRadius.circular(14),
                    border: Border.all(
                      color: isOpen ? NyvoraColors.accent : NyvoraColors.border,
                    ),
                  ),
                  child: Column(
                    children: [
                      ListTile(
                        onTap: () => _toggleTicketThread(t.id),
                        title: Row(
                          children: [
                            Expanded(child: Text(t.subject, style: const TextStyle(fontWeight: FontWeight.w700))),
                            if (t.unreadCount > 0)
                              Container(
                                margin: const EdgeInsets.only(right: 6),
                                padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                                decoration: BoxDecoration(
                                  color: NyvoraColors.accent,
                                  borderRadius: BorderRadius.circular(8),
                                ),
                                child: Text(
                                  '${t.unreadCount} new',
                                  style: const TextStyle(
                                    color: NyvoraColors.background,
                                    fontSize: 9,
                                    fontWeight: FontWeight.w800,
                                  ),
                                ),
                              ),
                          ],
                        ),
                        subtitle: Text('${t.message}\n${t.messagesCount} message(s)'),
                        trailing: Text(
                          t.status.toUpperCase(),
                          style: const TextStyle(
                            color: NyvoraColors.accent,
                            fontSize: 11,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                      ),
                      if (isOpen) ...[
                        const Divider(height: 1),
                        Padding(
                          padding: const EdgeInsets.all(12),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              if (_loadingThread)
                                const Center(child: Padding(padding: EdgeInsets.all(8), child: CircularProgressIndicator()))
                              else
                                ..._activeMessages.map((m) {
                                  final fromOwner = m.senderRole == 'owner';
                                  return Container(
                                    margin: const EdgeInsets.only(bottom: 8),
                                    padding: const EdgeInsets.all(10),
                                    decoration: BoxDecoration(
                                      color: fromOwner
                                          ? NyvoraColors.accent.withValues(alpha: 0.12)
                                          : NyvoraColors.surfaceElevated,
                                      borderRadius: BorderRadius.circular(10),
                                      border: Border.all(
                                        color: fromOwner
                                            ? NyvoraColors.accent.withValues(alpha: 0.4)
                                            : NyvoraColors.border,
                                      ),
                                    ),
                                    child: Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        Text(
                                          fromOwner ? 'Nyvora Support' : m.senderName,
                                          style: const TextStyle(
                                            fontSize: 10,
                                            fontWeight: FontWeight.w800,
                                            color: NyvoraColors.accent,
                                          ),
                                        ),
                                        const SizedBox(height: 3),
                                        Text(m.body, style: const TextStyle(fontSize: 12)),
                                        if ((m.attachmentUrl ?? '').isNotEmpty) ...[
                                          const SizedBox(height: 6),
                                          ClipRRect(
                                            borderRadius: BorderRadius.circular(8),
                                            child: Image.network(m.attachmentUrl!, height: 110, fit: BoxFit.cover),
                                          ),
                                        ],
                                      ],
                                    ),
                                  );
                                }),
                              const SizedBox(height: 6),
                              Row(
                                children: [
                                  Expanded(
                                    child: TextField(
                                      controller: _replyCtrl,
                                      decoration: const InputDecoration(
                                        hintText: 'Write a reply...',
                                        isDense: true,
                                      ),
                                    ),
                                  ),
                                  const SizedBox(width: 8),
                                  FilledButton(
                                    onPressed: _sendingReply ? null : () => _sendReply(t.id),
                                    child: const Text('Send'),
                                  ),
                                ],
                              ),
                              Align(
                                alignment: Alignment.centerRight,
                                child: TextButton(
                                  onPressed: () => _toggleStatus(t),
                                  child: Text(t.status == 'closed' ? 'Reopen Ticket' : 'Close Ticket'),
                                ),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ],
                  ),
                );
              },
            ),
          ],
        ),
      ),
    );
  }
}
