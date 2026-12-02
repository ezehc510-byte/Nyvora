import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import '../../../core/theme/nyvora_theme.dart';
import '../../../core/widgets/state_views.dart';
import '../../../state/app_providers.dart';

class NotificationsScreen extends ConsumerWidget {
  const NotificationsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final notifAsync = ref.watch(notificationsProvider);
    final ownerMessages = ref.watch(ownerMessagesProvider).valueOrNull ?? const [];

    return Scaffold(
      appBar: AppBar(
        title: const Text('Notifications & Messages'),
        actions: [
          TextButton(
            onPressed: () async {
              await ref.read(notificationServiceProvider).markAllRead();
              ref.invalidate(notificationsProvider);
              ref.invalidate(ownerMessagesProvider);
            },
            child: const Text('Mark all read'),
          ),
        ],
      ),
      body: notifAsync.when(
        data: (items) {
          if (items.isEmpty && ownerMessages.isEmpty) {
            return const EmptyStateView(
              icon: Icons.notifications_none_rounded,
              title: 'All caught up',
              subtitle: 'Round triggers, chat alerts, and owner notices appear here.',
            );
          }
          return ListView(
            padding: const EdgeInsets.all(16),
            children: [
              if (ownerMessages.isNotEmpty) ...[
                const Text(
                  'Direct Messages from Nyvora',
                  style: TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.w800,
                    color: NyvoraColors.accent,
                  ),
                ),
                const SizedBox(height: 8),
                ...ownerMessages.map((msg) {
                  final isRead = msg['isRead'] == true;
                  final msgId = (msg['messageId'] ?? msg['id'] ?? '').toString();
                  final createdAt = DateTime.tryParse((msg['createdAt'] ?? '').toString());
                  return Container(
                    margin: const EdgeInsets.only(bottom: 10),
                    padding: const EdgeInsets.all(14),
                    decoration: BoxDecoration(
                      color: NyvoraColors.surface,
                      borderRadius: BorderRadius.circular(16),
                      border: Border.all(
                        color: isRead
                            ? NyvoraColors.border
                            : NyvoraColors.accent.withValues(alpha: 0.7),
                      ),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Expanded(
                              child: Text(
                                (msg['subject'] ?? 'Owner Notice').toString(),
                                style: const TextStyle(fontWeight: FontWeight.w800),
                              ),
                            ),
                            if (!isRead && msgId.isNotEmpty)
                              TextButton(
                                onPressed: () async {
                                  await ref
                                      .read(adminServiceProvider)
                                      .markOwnerMessageRead(msgId);
                                  ref.invalidate(ownerMessagesProvider);
                                },
                                child: const Text('Mark read'),
                              ),
                          ],
                        ),
                        const SizedBox(height: 4),
                        Text((msg['body'] ?? '').toString()),
                        if (createdAt != null) ...[
                          const SizedBox(height: 4),
                          Text(
                            DateFormat.MMMd().add_jm().format(createdAt),
                            style: const TextStyle(
                              fontSize: 11,
                              color: NyvoraColors.textMuted,
                            ),
                          ),
                        ],
                      ],
                    ),
                  );
                }),
                const SizedBox(height: 12),
              ],
              ...items.map(
                (item) => Padding(
                  padding: const EdgeInsets.only(bottom: 10),
                  child: ListTile(
                    tileColor: NyvoraColors.surface,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(16),
                      side: BorderSide(
                        color: item.isRead
                            ? NyvoraColors.border
                            : NyvoraColors.accent.withValues(alpha: 0.45),
                      ),
                    ),
                    title: Text(
                      item.title,
                      style: const TextStyle(fontWeight: FontWeight.w700),
                    ),
                    subtitle: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const SizedBox(height: 4),
                        Text(item.body),
                        const SizedBox(height: 4),
                        Text(
                          DateFormat.MMMd().add_jm().format(item.createdAt),
                          style: const TextStyle(
                            fontSize: 11,
                            color: NyvoraColors.textMuted,
                          ),
                        ),
                      ],
                    ),
                    onTap: item.cardId != null
                        ? () => context.push('/cards/${item.cardId}/chat')
                        : null,
                  ),
                ),
              ),
            ],
          );
        },
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (err, _) => ErrorStateView(
          message: err.toString(),
          onRetry: () {
            ref.invalidate(notificationsProvider);
            ref.invalidate(ownerMessagesProvider);
          },
        ),
      ),
    );
  }
}
