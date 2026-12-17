import { describe, expect, it } from 'vitest';

import { authLogRedactionPaths } from '../src/core/http/app.js';

describe('认证日志安全', () => {
  it('覆盖认证头、Cookie、OTP 和秘密字段', () => {
    expect(authLogRedactionPaths).toEqual(
      expect.arrayContaining([
        'req.headers.authorization',
        'req.headers.cookie',
        'code',
        'password',
        'registrationToken',
        'invitationCode',
        'sessionToken',
        'req.body',
        'SMTP_PASSWORD',
      ]),
    );
  });
});
