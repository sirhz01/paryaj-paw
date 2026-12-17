import { AppConfig } from '../config';
import { emailSender } from './auth.module';
import { ConsoleEmailSender, DisabledEmailSender, ResendEmailSender } from './email';

describe('passerelle e-mail', () => {
  const config = (over: Partial<AppConfig>) => ({ env: 'production', resendApiKey: '', smtpUser: '', smtpPass: '', ...over }) as AppConfig;

  it('en production sans passerelle, le serveur démarre mais refuse d’envoyer un code', async () => {
    const sender = emailSender(config({}));
    expect(sender).toBeInstanceOf(DisabledEmailSender);
    await expect(sender.send('joueur@exemple.ht', 'Code', '123456')).rejects.toMatchObject({ code: 'EMAIL_UNAVAILABLE' });
  });

  it('n’écrit jamais les codes dans les journaux en production', () => {
    expect(() => new ConsoleEmailSender(config({}))).toThrow();
    expect(emailSender(config({ env: 'development' }))).toBeInstanceOf(ConsoleEmailSender);
  });

  it('utilise Resend dès que la clé est fournie', () => {
    expect(emailSender(config({ resendApiKey: 're_x' }))).toBeInstanceOf(ResendEmailSender);
  });
});
