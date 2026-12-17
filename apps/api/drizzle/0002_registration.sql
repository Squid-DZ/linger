-- 旧账号继续使用验证码，未设置密码时不允许密码登录。
ALTER TABLE users ADD COLUMN nickname text, ADD COLUMN password_hash text;
UPDATE users SET nickname = email;
ALTER TABLE users ALTER COLUMN nickname SET NOT NULL;

-- 保留旧邀请记录供核对，未核销的旧邀请需重新签发。
ALTER TABLE invitations ALTER COLUMN email DROP NOT NULL,
  ADD COLUMN code_digest text UNIQUE,
  ADD COLUMN accepted_by uuid REFERENCES users(id);
UPDATE invitations SET status = 'revoked', revoked_at = now(), updated_at = now()
WHERE status = 'issued';

ALTER TABLE email_verification_challenges
  ADD COLUMN purpose text NOT NULL DEFAULT 'login' CHECK (purpose IN ('login','register'));
UPDATE email_verification_challenges SET consumed_at = now() WHERE consumed_at IS NULL;

CREATE TABLE registration_verifications (
  token_digest text PRIMARY KEY,
  email text NOT NULL,
  invitation_id uuid NOT NULL REFERENCES invitations(id),
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz
);
