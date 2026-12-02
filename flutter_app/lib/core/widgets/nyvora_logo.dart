import 'package:flutter/material.dart';
import '../theme/nyvora_theme.dart';

class NyvoraLogoWidget extends StatefulWidget {
  const NyvoraLogoWidget({
    super.key,
    this.size = 48,
    this.showWordmark = true,
    this.alignCenter = false,
    this.animateSplash = false,
    this.wordmarkFontSize,
  });

  final double size;
  final bool showWordmark;
  final bool alignCenter;
  final bool animateSplash;
  final double? wordmarkFontSize;

  @override
  State<NyvoraLogoWidget> createState() => _NyvoraLogoWidgetState();
}

class _NyvoraLogoWidgetState extends State<NyvoraLogoWidget>
    with TickerProviderStateMixin {
  AnimationController? _fadeController;
  AnimationController? _pulseController;
  Animation<double>? _fadeAnim;
  Animation<double>? _pulseAnim;

  @override
  void initState() {
    super.initState();
    if (widget.animateSplash) {
      _fadeController = AnimationController(
        vsync: this,
        duration: const Duration(milliseconds: 550),
      );
      _fadeAnim = CurvedAnimation(
        parent: _fadeController!,
        curve: Curves.easeOutCubic,
      );

      _pulseController = AnimationController(
        vsync: this,
        duration: const Duration(milliseconds: 1400),
      );
      _pulseAnim = Tween<double>(begin: 1.0, end: 1.04).animate(
        CurvedAnimation(
          parent: _pulseController!,
          curve: Curves.easeInOut,
        ),
      );

      _fadeController!.forward().then((_) {
        if (mounted) {
          _pulseController!.repeat(reverse: true);
        }
      });
    }
  }

  @override
  void dispose() {
    _fadeController?.dispose();
    _pulseController?.dispose();
    super.dispose();
  }

  Widget _buildImage() {
    Widget img = SizedBox(
      width: widget.size,
      height: widget.size,
      child: Image.asset(
        'assets/images/nyvorafd53_logo.png',
        fit: BoxFit.contain,
        filterQuality: FilterQuality.high,
      ),
    );

    if (widget.animateSplash && _fadeAnim != null && _pulseAnim != null) {
      img = FadeTransition(
        opacity: _fadeAnim!,
        child: ScaleTransition(
          scale: _pulseAnim!,
          child: img,
        ),
      );
    }
    return img;
  }

  Widget _buildWordmark(BuildContext context) {
    final fontSize = widget.wordmarkFontSize ?? (widget.alignCenter ? 28.0 : 19.0);
    return RichText(
      text: TextSpan(
        style: Theme.of(context).textTheme.titleLarge?.copyWith(
              fontSize: fontSize,
              fontWeight: FontWeight.w800,
              letterSpacing: -0.4,
            ) ??
            TextStyle(
              fontSize: fontSize,
              fontWeight: FontWeight.w800,
              letterSpacing: -0.4,
            ),
        children: const [
          TextSpan(text: 'Nyvora', style: TextStyle(color: Colors.white)),
          TextSpan(text: 'FD53', style: TextStyle(color: NyvoraColors.accent)),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    if (widget.alignCenter) {
      return Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          _buildImage(),
          if (widget.showWordmark) ...[
            const SizedBox(height: 16),
            _buildWordmark(context),
          ],
        ],
      );
    }

    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        _buildImage(),
        if (widget.showWordmark) ...[
          const SizedBox(width: 10),
          _buildWordmark(context),
        ],
      ],
    );
  }
}
