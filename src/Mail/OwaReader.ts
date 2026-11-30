import {parse} from 'node-html-parser';
import {URL, URLSearchParams} from 'react-native-url-polyfill';
import {URLS} from '../Common/Constants';

export type MailSummary = {
  id: string;
  subject: string;
  sender: string;
  unread: boolean;
};

export type MailMessage = Pick<MailSummary, 'subject' | 'sender'> & {
  text: string;
  attachments: MailAttachment[];
};

export type MailAttachmentKind = 'image' | 'pdf' | 'text';
export type MailAttachment = {
  name: string;
  preview?: {path: string; kind: MailAttachmentKind};
};

export type MailFolder = {id: string; name: string};
export type MailListing = {messages: MailSummary[]; folders: MailFolder[]};

export const parseInbox = (html: string): MailListing => {
  const page = parse(html);
  const links = page.querySelectorAll('a[name="lnkFldr"]');
  if (!page.querySelector('input[name="X-OWA-CANARY"]') ||
      (!links.length && !page.querySelector('input[name="chkmsg"]'))) {
    throw new Error('Unrecognized inbox');
  }
  const folders = new Map<string, MailFolder>();
  for (const link of links) {
    const query = link.getAttribute('href')?.split('?')[1];
    const id = query ? new URLSearchParams(query).get('id') : null;
    const name = (link.getAttribute('title') || link.text).trim();
    if (id && name) folders.set(id, {id, name});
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
      !/^\d/.test(cell.text.trim()),
    );
    messages.set(id, {
      id,
      subject: subject.text.trim(),
      sender: sender?.text.trim() ?? '',
      unread: /\bbold\b/i.test(row.getAttribute('style') ?? ''),
    });
  }
  return {messages: [...messages.values()], folders: [...folders.values()]};
};

const attachmentPreview = (name: string, href: string): MailAttachment['preview'] => {
  const extension = /\.(png|jpe?g|pdf|txt)(?:\s*\([^)]*\))?$/i.exec(name)?.[1].toLowerCase();
  if (!extension) return undefined;

  try {
    const url = new URL(href, URLS.MAIL_MODERN + '/owa/');
    const path = url.pathname.toLowerCase();
    if (url.origin !== URLS.MAIL_MODERN || url.username || url.password || url.hash ||
        path !== '/owa/attachment.ashx' || !url.search) return undefined;
    const kind = extension === 'pdf' ? 'pdf' : extension === 'txt' ? 'text' : 'image';
    return {path: path + url.search, kind};
  } catch {
    return undefined;
  }
};

export const parseMessage = (html: string): MailMessage => {
  const page = parse(html);
  const body = page.querySelector('div.bdy') ?? page.querySelector('td.bdy');
  if (!body) throw new Error('Unrecognized message');
  const bodyLinks = new Set(body.querySelectorAll('a'));
  for (const node of body.querySelectorAll('script, style, iframe')) node.remove();
  return {
    subject: page.querySelector('.sub')?.text.trim() ?? '',
    sender: page.querySelector('.rwRRO')?.text.trim() ?? '',
    text: body.structuredText.trim(),
    attachments: page.querySelectorAll('#divAtt a[href*="attachment.ashx"]')
      .filter(node => !bodyLinks.has(node))
      .map(node => {
        const name = node.text.trim();
        return {name, preview: attachmentPreview(name, node.getAttribute('href') ?? '')};
      })
      .filter(attachment => attachment.name),
  };
};
