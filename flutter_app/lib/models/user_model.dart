import 'package:equatable/equatable.dart';

class PlayerProfileModel extends Equatable {
  const PlayerProfileModel({
    required this.id,
    required this.profileId,
    required this.userId,
    required this.displayName,
    required this.avatarEmoji,
    this.isPrimary = false,
    this.isActive = false,
    this.countryCode,
    this.currencyCode,
    this.canonicalBalanceNgn = 0,
    this.displayBalance = 0,
    this.displayCurrency = 'NGN',
    this.formattedBalance = '₦0.00',
  });

  final String id;
  final String profileId;
  final String userId;
  final String displayName;
  final String avatarEmoji;
  final bool isPrimary;
  final bool isActive;
  final String? countryCode;
  final String? currencyCode;
  final double canonicalBalanceNgn;
  final double displayBalance;
  final String displayCurrency;
  final String formattedBalance;

  factory PlayerProfileModel.fromJson(Map<String, dynamic> json) {
    final pid = (json['profileId'] ?? json['profileid'] ?? json['id'] ?? '').toString();
    return PlayerProfileModel(
      id: (json['id'] ?? pid).toString(),
      profileId: pid,
      userId: (json['userId'] ?? json['userid'] ?? '').toString(),
      displayName: (json['displayName'] ?? json['displayname'] ?? 'Player').toString(),
      avatarEmoji: (json['avatarEmoji'] ?? json['avataremoji'] ?? '🎮').toString(),
      isPrimary: json['isPrimary'] as bool? ?? json['isprimary'] as bool? ?? false,
      isActive: json['isActive'] as bool? ?? json['isactive'] as bool? ?? false,
      countryCode: (json['countryCode'] ?? json['countrycode'])?.toString(),
      currencyCode: (json['currencyCode'] ?? json['currencycode'])?.toString(),
      canonicalBalanceNgn: (json['canonicalBalanceNgn'] as num? ?? 0).toDouble(),
      displayBalance: (json['displayBalance'] as num? ?? 0).toDouble(),
      displayCurrency: (json['displayCurrency'] ?? 'NGN').toString(),
      formattedBalance: (json['formattedBalance'] ?? '₦0.00').toString(),
    );
  }

  @override
  List<Object?> get props => [
        id,
        profileId,
        displayName,
        avatarEmoji,
        isPrimary,
        isActive,
        canonicalBalanceNgn,
        formattedBalance,
      ];
}

class UserModel extends Equatable {
  const UserModel({
    required this.id,
    required this.username,
    required this.email,
    required this.role,
    this.phone,
    this.avatarEmoji = '✨',
    this.pushEnabled = true,
    this.activeProfileId,
    this.authProvider,
    this.createdAt,
  });

  final String id;
  final String username;
  final String email;
  final String role; // 'player' | 'admin' | 'owner'
  final String? phone;
  final String avatarEmoji;
  final bool pushEnabled;
  final String? activeProfileId;
  final String? authProvider;
  final DateTime? createdAt;

  bool get isOwner => role.toLowerCase() == 'owner';

  bool get isAdmin => isOwner;

  UserModel copyWith({
    String? username,
    String? email,
    String? role,
    String? phone,
    String? avatarEmoji,
    bool? pushEnabled,
    String? activeProfileId,
    String? authProvider,
  }) {
    return UserModel(
      id: id,
      username: username ?? this.username,
      email: email ?? this.email,
      role: role ?? this.role,
      phone: phone ?? this.phone,
      avatarEmoji: avatarEmoji ?? this.avatarEmoji,
      pushEnabled: pushEnabled ?? this.pushEnabled,
      activeProfileId: activeProfileId ?? this.activeProfileId,
      authProvider: authProvider ?? this.authProvider,
      createdAt: createdAt,
    );
  }

  factory UserModel.fromJson(Map<String, dynamic> json) {
    final email = (json['email'] ?? '').toString();
    final rawUsername = (json['username'] ?? json['name'] ?? '').toString();
    final resolvedUsername = rawUsername.isNotEmpty
        ? rawUsername
        : (email.contains('@') ? email.split('@').first : 'Player');
    return UserModel(
      id: json['id'].toString(),
      username: resolvedUsername,
      email: email,
      role: (json['role'] ?? 'player').toString(),
      phone: json['phone']?.toString(),
      avatarEmoji: (json['avatarEmoji'] ?? '✨').toString(),
      pushEnabled: json['pushEnabled'] as bool? ?? true,
      activeProfileId: json['activeProfileId']?.toString(),
      authProvider: json['authProvider']?.toString(),
      createdAt: json['createdAt'] != null
          ? DateTime.tryParse(json['createdAt'].toString())
          : null,
    );
  }

  Map<String, dynamic> toJson() => {
        'id': id,
        'username': username,
        'email': email,
        'role': role,
        'phone': phone,
        'avatarEmoji': avatarEmoji,
        'pushEnabled': pushEnabled,
        if (activeProfileId != null) 'activeProfileId': activeProfileId,
        if (authProvider != null) 'authProvider': authProvider,
      };

  @override
  List<Object?> get props => [
        id,
        username,
        email,
        role,
        phone,
        avatarEmoji,
        pushEnabled,
        activeProfileId,
        authProvider,
      ];
}
