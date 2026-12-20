/** The local mail catcher (Mailpit) of the Supabase stack: every mail lands there. */
const MAILPIT = 'http://127.0.0.1:54324/api/v1';

/**
 * The link of the newest mail to an address. Also used by the integration tests.
 * @param subject - Tells the mails to one address apart.
 */
export async function linkFromMail(email: string, subject: string): Promise<string> {
  const query = encodeURIComponent(`to:"${email}" subject:"${subject}"`);
  for (let attempt = 0; attempt < 50; attempt++) {
    const { messages } = await (await fetch(`${MAILPIT}/search?query=${query}`)).json();
    if (messages.length > 0) {
      const mail = await (await fetch(`${MAILPIT}/message/${messages[0].ID}`)).json();
      const link = /href="([^"]*#token_hash=[^"]*)"/.exec(mail.HTML)?.[1];
      if (!link) throw new Error(`The mail "${subject}" has no link`);
      return link.replaceAll('&amp;', '&');
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(`No mail "${subject}" to ${email}`);
}
