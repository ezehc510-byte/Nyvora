# Nyvora — Cross-Platform Flutter App (Android & iOS)

## Architecture
- **UI**: `lib/features/<domain>/screens/` + `lib/core/widgets/`
- **State**: `lib/state/app_providers.dart` (Riverpod)
- **Services**: `lib/services/`
- **Models**: `lib/models/`
- **API & Realtime**: `lib/core/network/fd53_api_client.dart` + `ws_client.dart`
- **Utilities & Config**: `lib/core/config/env_config.dart`, `lib/core/storage/`, `lib/core/theme/`

## Running Locally
```bash
cp .env.example .env
flutter pub get
flutter run --dart-define-from-file=.env
```

## Release Builds (Google Play & App Store)
```bash
# Android App Bundle (.aab)
flutter build appbundle --release --dart-define-from-file=.env.prod

# iOS IPA
flutter build ipa --release --dart-define-from-file=.env.prod
```
