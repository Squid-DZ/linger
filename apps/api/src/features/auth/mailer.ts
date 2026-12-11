import nodemailer, { type Transporter } from 'nodemailer';

import type { AuthConfig } from '../../core/config/env.js';

export interface VerificationCodeMail {
  to: string;
  code: string;
  expiresAt: Date;
}

export interface Mailer {
  sendVerificationCode(mail: VerificationCodeMail): Promise<void>;
}

export class SmtpMailer implements Mailer {
  private readonly transporter: Transporter;
  private readonly from: string;

  constructor(config: AuthConfig) {
    this.from = config.MAIL_FROM;
    this.transporter = nodemailer.createTransport({
      host: config.SMTP_HOST,
      port: config.SMTP_PORT,
      secure: config.SMTP_SECURE,
      ...(config.SMTP_USER
        ? {
            auth: {
              user: config.SMTP_USER,
              pass: config.SMTP_PASSWORD ?? '',
            },
          }
        : {}),
    });
  }

  async sendVerificationCode(mail: VerificationCodeMail): Promise<void> {
    await this.transporter.sendMail({
      from: this.from,
      to: mail.to,
      subject: 'Linger 登录验证码',
      text: [
        '你的 Linger 登录验证码是：',
        '',
        mail.code,
        '',
        `验证码将在 ${mail.expiresAt.toISOString()} 失效。`,
        '如果不是你本人操作，请忽略此邮件。',
      ].join('\n'),
    });
  }
}

export class MemoryMailer implements Mailer {
  readonly messages: VerificationCodeMail[] = [];

  async sendVerificationCode(mail: VerificationCodeMail): Promise<void> {
    this.messages.push(mail);
  }
}
