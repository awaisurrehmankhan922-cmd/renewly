import nodemailer from 'nodemailer';

export interface Email {
  to: string[];
  subject: string;
  text: string;
  html: string;
}

export interface Mailer {
  send(email: Email): Promise<void>;
}

/** Sends through Gmail with an app password (free, no domain needed). */
export class SmtpMailer implements Mailer {
  private readonly transport;
  constructor(
    private readonly user: string,
    appPassword: string,
    private readonly fromName = 'Renewly',
  ) {
    this.transport = nodemailer.createTransport({
      host: 'smtp.gmail.com',
      port: 465,
      secure: true,
      // Google shows app passwords in groups of four with spaces; the spaces aren't part of it.
      auth: { user, pass: appPassword.replace(/\s+/g, '') },
    });
  }
  async send(email: Email): Promise<void> {
    // Recipients go in BCC so people at the same company don't see each other's addresses.
    await this.transport.sendMail({
      from: `"${this.fromName}" <${this.user}>`,
      to: this.user,
      bcc: email.to,
      subject: email.subject,
      text: email.text,
      html: email.html,
    });
  }
}

/** Collects emails in memory. Used in development and tests. */
export class MemoryMailer implements Mailer {
  readonly sent: Email[] = [];
  async send(email: Email): Promise<void> {
    this.sent.push(email);
  }
}
