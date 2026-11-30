import {parse} from 'node-html-parser';

export type MailSummary = {
  id: string;
  subject: string;
  sender: string;
  unread: boolean;
};

export type MailMessage = Pick<MailSummary, 'subject' | 'sender'> & {
  text: string;
  attachments: string[];
};

export const parseInbox = (html: string): MailSummary[] => {
  const page = parse(html);
  if (!page.querySelector('input[name="X-OWA-CANARY"]') ||
      (!page.querySelector('a.lnkFldr') && !page.querySelector('input[name="chkmsg"]'))) {
    throw new Error('Unrecognized inbox');
  }
  const messages = new Map<string, MailSummary>();
  for (const input of page.querySelectorAll('input[name="chkmsg"]')) {
    const id = input.getAttribute('value');
    const row = input.closest('tr');
    if (!id || !row) continue;
    const subject = row.querySelector('a[onclick*="onClkRdMsg"]');
    if (!subject) continue;
    const sender = row.querySelectorAll('td').find(cell =>
      !cell.querySelector('a, input, img') && cell.text.trim() &&
      !/^\d|^\d+[.,]\d+/.test(cell.text.trim()),
    );
    messages.set(id, {
      id,
      subject: subject.text.trim(),
      sender: sender?.text.trim() ?? '',
      unread: /\bbold\b/i.test(row.getAttribute('style') ?? ''),
    });
  }
  return [...messages.values()];
};

export const parseMessage = (html: string): MailMessage => {
  const page = parse(html);
  const body = page.querySelector('div.bdy') ?? page.querySelector('td.bdy');
  if (!body) throw new Error('Unrecognized message');
  for (const node of body.querySelectorAll('script, style, iframe')) node.remove();
  return {
    subject: page.querySelector('.sub')?.text.trim() ?? '',
    sender: page.querySelector('.rwRRO')?.text.trim() ?? '',
    text: body.structuredText.trim(),
    attachments: page.querySelectorAll('#divAtt a[href*="attachment.ashx"]')
      .map(node => node.text.trim()).filter(Boolean),
  };
};
