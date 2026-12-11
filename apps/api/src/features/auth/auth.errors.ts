export type AuthErrorCode =
  | 'invalid_credentials'
  | 'unauthenticated'
  | 'account_disabled'
  | 'privacy_consent_required'
  | 'rate_limited';

export class AuthError extends Error {
  readonly isAuthError = true;
  readonly statusCode: 400 | 401 | 429;

  constructor(
    readonly code: AuthErrorCode,
    readonly status: 400 | 401 | 429,
    readonly title: string,
    readonly detail: string,
  ) {
    super(detail);
    this.name = 'AuthError';
    this.statusCode = status;
  }

  static invalidCredentials(): AuthError {
    return new AuthError(
      'invalid_credentials',
      401,
      '认证失败',
      '验证码无效、已过期或当前邮箱不可用于登录',
    );
  }

  static unauthenticated(): AuthError {
    return new AuthError('unauthenticated', 401, '需要登录', '当前会话无效或已过期');
  }

  static accountDisabled(): AuthError {
    return new AuthError('account_disabled', 401, '账号不可用', '当前账号已被禁用');
  }

  static privacyConsentRequired(): AuthError {
    return new AuthError(
      'privacy_consent_required',
      400,
      '需要接受当前隐私政策',
      '提交的隐私政策版本不是当前要求版本',
    );
  }

  static rateLimited(): AuthError {
    return new AuthError('rate_limited', 429, '请求过于频繁', '请稍后再试');
  }
}
