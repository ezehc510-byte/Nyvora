import 'package:flutter/material.dart';
import '../../models/card_model.dart';
import '../theme/nyvora_theme.dart';

/// Displays a Nyvora game card with uploaded prize imagery (when configured),
/// card number + symbol/emoji, round progress, and localized currency formatting.
class NyvoraCardTile extends StatelessWidget {
  const NyvoraCardTile({
    super.key,
    required this.card,
    required this.onTap,
    this.onInspect,
  });

  final NyvoraCardModel card;
  final VoidCallback onTap;
  final VoidCallback? onInspect;

  @override
  Widget build(BuildContext context) {
    final isMega = card.isMegaJackpot || card.isShowcase;
    final isOpening = card.isOpening;
    final isRoundActive = card.status == 'active_round' || card.status == 'open';
    final statusColor = isOpening
        ? NyvoraColors.accent
        : isMega
            ? NyvoraColors.accent
            : isRoundActive
                ? NyvoraColors.success
                : NyvoraColors.accent;
    final statusText = isOpening
        ? 'Opening AI'
        : card.winnersCount > 1
            ? '${card.winnersCount} Winners'
            : '${card.remainingSlots} left';

    final primaryImg = card.primaryImageUrl;
    final hasImage = primaryImg != null && primaryImg.isNotEmpty;
    final photoCount = card.galleryImages.length;

    return Material(
      color: NyvoraColors.surface,
      borderRadius: BorderRadius.circular(22),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(22),
        child: Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(22),
            border: Border.all(
              color: isMega
                  ? NyvoraColors.accent.withValues(alpha: 0.65)
                  : isOpening
                      ? NyvoraColors.accent.withValues(alpha: 0.8)
                      : NyvoraColors.border,
            ),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Expanded(
                    child: Text(
                      card.title,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: Theme.of(context).textTheme.titleSmall?.copyWith(
                            color: NyvoraColors.textSecondary,
                            fontWeight: FontWeight.w600,
                          ),
                    ),
                  ),
                  const SizedBox(width: 6),
                  Text(
                    statusText,
                    style: TextStyle(
                      color: statusColor,
                      fontSize: 10,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              if (hasImage)
                Expanded(
                  child: Stack(
                    fit: StackFit.expand,
                    children: [
                      ClipRRect(
                        borderRadius: BorderRadius.circular(14),
                        child: Image.network(
                          primaryImg,
                          fit: BoxFit.cover,
                          errorBuilder: (_, __, ___) => Center(
                            child: Text(
                              card.centeredLabel,
                              style: const TextStyle(
                                fontSize: 30,
                                fontWeight: FontWeight.w800,
                              ),
                            ),
                          ),
                        ),
                      ),
                      Positioned(
                        left: 6,
                        bottom: 6,
                        child: Container(
                          padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 3),
                          decoration: BoxDecoration(
                            color: Colors.black.withValues(alpha: 0.72),
                            borderRadius: BorderRadius.circular(8),
                          ),
                          child: Text(
                            card.centeredLabel,
                            style: const TextStyle(
                              fontSize: 11,
                              fontWeight: FontWeight.w800,
                              color: Colors.white,
                            ),
                          ),
                        ),
                      ),
                      if (photoCount > 1)
                        Positioned(
                          right: 6,
                          top: 6,
                          child: Container(
                            padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                            decoration: BoxDecoration(
                              color: Colors.black.withValues(alpha: 0.7),
                              borderRadius: BorderRadius.circular(8),
                            ),
                            child: Text(
                              '$photoCount photos',
                              style: const TextStyle(
                                fontSize: 9,
                                fontWeight: FontWeight.w700,
                                color: NyvoraColors.accent,
                              ),
                            ),
                          ),
                        ),
                    ],
                  ),
                )
              else
                Expanded(
                  child: Center(
                    child: Text(
                      card.centeredLabel,
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        fontSize: isMega ? 26 : 36,
                        fontWeight: FontWeight.w800,
                        color: NyvoraColors.textPrimary,
                        letterSpacing: -0.5,
                        height: 1.1,
                      ),
                    ),
                  ),
                ),
              const SizedBox(height: 8),
              Text(
                'Round #${card.roundNumber} · ${card.entryPriceDisplay.formatted}',
                textAlign: TextAlign.center,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(
                  fontSize: 11,
                  color: NyvoraColors.textMuted,
                  fontWeight: FontWeight.w600,
                ),
              ),
              const SizedBox(height: 2),
              Text(
                card.isMegaJackpot
                    ? '1st ${card.megaPrizes?.firstPrizeDisplay.formatted ?? card.prizePoolDisplay.formatted} + RX 350'
                    : (card.prizeSpec != null && card.prizeType != 'cash' && card.prizeSpec!.title.isNotEmpty)
                        ? '${card.prizeSpec!.title} · ${card.prizePoolDisplay.formatted}'
                        : 'Pool ${card.prizePoolDisplay.formatted}',
                textAlign: TextAlign.center,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(
                  fontSize: 11,
                  color: NyvoraColors.success,
                  fontWeight: FontWeight.w700,
                ),
              ),
              const SizedBox(height: 8),
              ClipRRect(
                borderRadius: BorderRadius.circular(99),
                child: LinearProgressIndicator(
                  value: card.fillProgress,
                  minHeight: 6,
                  backgroundColor: NyvoraColors.surfaceElevated,
                  valueColor: AlwaysStoppedAnimation<Color>(statusColor),
                ),
              ),
              const SizedBox(height: 8),
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Flexible(
                    child: Text(
                      '${card.filledSlots}/${card.totalSlots}',
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontSize: 11,
                        color: NyvoraColors.textSecondary,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ),
                  if (onInspect != null)
                    GestureDetector(
                      onTap: onInspect,
                      child: Text(
                        card.usesPaginatedPicker ? 'Pick # →' : 'Buy Slot →',
                        style: const TextStyle(
                          fontSize: 12,
                          color: NyvoraColors.accent,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    )
                  else
                    Text(
                      card.prizePoolDisplay.formatted,
                      style: const TextStyle(
                        fontSize: 12,
                        color: NyvoraColors.textPrimary,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}
