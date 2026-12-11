CREATE TABLE users (
  id uuid PRIMARY KEY,
  email text NOT NULL UNIQUE CHECK (email = lower(btrim(email))),
  status text NOT NULL CHECK (status IN ('active', 'disabled')),
  privacy_consent_version text NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL
);

CREATE TABLE invitations (
  id uuid PRIMARY KEY,
  email text NOT NULL CHECK (email = lower(btrim(email))),
  source text NOT NULL,
  status text NOT NULL CHECK (status IN ('issued', 'accepted', 'revoked', 'expired')),
  expires_at timestamptz NOT NULL,
  accepted_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL
);

CREATE UNIQUE INDEX invitations_one_issued_email
  ON invitations (email)
  WHERE status = 'issued';

CREATE INDEX invitations_email_created_at_idx
  ON invitations (email, created_at DESC);

CREATE TABLE email_verification_challenges (
  id uuid PRIMARY KEY,
  email text NOT NULL CHECK (email = lower(btrim(email))),
  invitation_id uuid REFERENCES invitations (id) ON DELETE SET NULL,
  otp_digest text NOT NULL,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL
);

CREATE INDEX email_verification_challenges_email_created_at_idx
  ON email_verification_challenges (email, created_at DESC);

CREATE INDEX email_verification_challenges_expires_at_idx
  ON email_verification_challenges (expires_at);

CREATE TABLE sessions (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  token_digest text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  last_seen_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL
);

CREATE INDEX sessions_user_id_idx ON sessions (user_id);
CREATE INDEX sessions_expires_at_idx ON sessions (expires_at);
