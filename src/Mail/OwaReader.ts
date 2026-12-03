import {parse} from 'node-html-parser';
import {URL, URLSearchParams} from 'react-native-url-polyfill';
import {URLS} from '../Common/Constants';

export type MailSummary = {
  id: string;
  subject: string;
  sender: string;
  unread: boolean;
  hasAttachments?: boolean;
  received?: string;
};

export type MailMessage = Pick<MailSummary, 'subject' | 'sender'> & {
  text: string;
  attachments: MailAttachment[];
};

export type MailAttachmentKind = 'image' | 'pdf' | 'text';
export type MailAttachment = {
  name: string;
  preview?: {path: string; kind: MailAttachmentKind; encoding?: string};
  downloadPath?: string;
};

// For the inbox this is the server's unread count, and for drafts it is the total.
export type MailFolder = {id: string; name: string; path?: string; count?: number};
export type MailListing = {
  messages: MailSummary[];
  folders: MailFolder[];
  pagination?: {page: number; pages: number[]; path: string};
  unreadForm?: Record<string, string>;
  isDeleted?: boolean;
  junkAction?: 'junk' | 'notjunk';
};

const cleanLabel = (label: string) => label.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu, '').replace(/\s+/gu, ' ').trim();
export const isInboxFolder = (name: string) => /^(входящие|inbox)$/iu.test(name);
export const isDraftsFolder = (name: string) => /^(черновики|drafts)$/iu.test(name);
export const isDeletedFolder = (name: string) => /^(удал[её]нные|deleted items)$/iu.test(name);
export const isJunkFolder = (name: string) => /^(спам|нежелательная почта|нежелательные|junk e-?mail|spam)$/iu.test(name);

export const parseMailCount = (value: string): number | undefined => {
  const digits = cleanLabel(value).replace(/ /g, '');
  const match = /^(?:(\d+)|\((\d+)\)|\[(\d+)\])$/u.exec(digits);
  const number = Number(match?.[1] ?? match?.[2] ?? match?.[3]);
  return Number.isSafeInteger(number) ? number : undefined;
};

const folderPath = (href: string): string | undefined => {
  try {
    const url = new URL(href, URLS.MAIL_MODERN + '/owa/');
    if (url.origin === URLS.MAIL_MODERN && !url.username && !url.password && url.pathname === '/owa/' &&
        url.searchParams.get('ae') === 'Folder' && url.searchParams.get('t') === 'IPF.Note' && url.searchParams.get('id')) {
      return url.pathname + url.search;
    }
  } catch {}
  return undefined;
};

export const mailPagePath = (path: string, page: number) => {
  const base = path.replace(/&pg=\d+(?=&|$)/u, '');
  return `${base}&pg=${page}`;
};

export const parseInbox = (html: string, path = '/owa/'): MailListing => {
  const page = parse(html);
  const links = page.querySelectorAll('a[name="lnkFldr"]');
  if (!page.querySelector('input[name="X-OWA-CANARY"]') ||
      (!links.length && !page.querySelector('input[name="chkmsg"]'))) {
    throw new Error('Unrecognized inbox');
  }
  const folders = new Map<string, MailFolder>();
  for (const link of links) {
    const href = link.getAttribute('href') ?? '';
    const query = href.split('?')[1];
    const id = query ? new URLSearchParams(query).get('id') : null;
    const label = cleanLabel(link.getAttribute('title') || link.text).replace(/\s*(?:\(\d+\)|\[\d+\])$/u, '');
    const name = /^удаленные$/iu.test(label) ? 'Удалённые' : label;
    const safePath = folderPath(href);
    const counterClass = isInboxFolder(name) ? 'unrd' : isDraftsFolder(name) ? 'itm' : undefined;
    const cell = counterClass ? link.closest('td.fld') : null;
    const count = cell ? parseMailCount(cell.querySelector(`span.${counterClass}`)?.text ?? '0') : undefined;
    if (id && name) folders.set(id, {id, name, ...(safePath && {path: safePath}), ...(count !== undefined && {count})});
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
    const hasAttachments = row.querySelectorAll('img[src]').some(img => /\/attch\.(png|gif)(?:\?|$)/i.test(img.getAttribute('src') ?? ''));
    const received = row.querySelectorAll('td.sc').map(cell => cleanLabel(cell.text))
      .find(value => /\d{1,2}:\d{2}|\d{1,2}[./]\d{1,2}/u.test(value));
    messages.set(id, {
      id,
      subject: cleanLabel(subject.getAttribute('title') || subject.text),
      sender: sender ? cleanLabel(sender.getAttribute('title') || sender.text) : '',
      unread: /\bbold\b/i.test(row.getAttribute('style') ?? ''),
      ...(hasAttachments && {hasAttachments}),
      ...(received && {received}),
    });
  }
  const result: MailListing = {messages: [...messages.values()], folders: [...folders.values()]};
  const deletedFlag = /\ba_iIsDlFld\s*=\s*['"]?([01])\b/u.exec(html)?.[1];
  if (deletedFlag !== undefined) result.isDeleted = deletedFlag === '1';
  const junkAction = page.querySelectorAll('[onclick]').map(node =>
    /\bonClkTb\(\s*['"](notjunk|junk)['"]\s*\)/u.exec(node.getAttribute('onclick') ?? '')?.[1],
  ).find(action => action === 'junk' || action === 'notjunk');
  if (junkAction === 'junk' || junkAction === 'notjunk') result.junkAction = junkAction;
  const listPath = folderPath(path) ?? result.folders.find(folder => isInboxFolder(folder.name))?.path;
  const current = Number(/\ba_sPg\s*=\s*["'](\d+)["']/u.exec(html)?.[1]) || 1;
  const pages = [...new Set([current, ...page.querySelectorAll('[onclick]').flatMap(node => {
    const match = /\bonClkPg\(\s*['"]?(\d{1,6})['"]?\s*\)/u.exec(node.getAttribute('onclick') ?? '');
    return match && Number(match[1]) > 0 ? [Number(match[1])] : [];
  })])].sort((a, b) => a - b);
  if (listPath) result.pagination = {page: current, pages, path: listPath};
  const form = page.querySelector('form#frm');
  if (form && listPath) {
    const fields = Object.fromEntries(form.querySelectorAll('input[type=hidden][name]').map(input =>
      [input.getAttribute('name')!, input.getAttribute('value') ?? '']));
    if (fields['X-OWA-CANARY'] && Object.hasOwn(fields, 'hidcmdpst')) result.unreadForm = fields;
  }
  return result;
};

export const mailFileExtension = (name: string) => /\.([a-z0-9]{1,8})(?=\s*(?:\(|$))/i.exec(cleanLabel(name))?.[1]?.toLowerCase();

const attachmentPath = (href: string) => {
  try {
    const url = new URL(href, URLS.MAIL_MODERN + '/owa/');
    const path = url.pathname.toLowerCase();
    if (url.origin !== URLS.MAIL_MODERN || url.username || url.password || url.hash ||
        path !== '/owa/attachment.ashx' || !url.search) return undefined;
    return path + url.search;
  } catch {
    return undefined;
  }
};

const attachmentPreview = (name: string, path: string, body: string): MailAttachment['preview'] => {
  const extension = mailFileExtension(name);
  if (extension === 'pdf') return {path, kind: 'pdf'};
  if (extension === 'txt') return {path, kind: 'text',
    ...(/(?:cp|windows)[\s-]*1251/iu.test(body) && {encoding: 'windows-1251'})};
  if (extension && /^(png|jpe?g)$/.test(extension)) return {path, kind: 'image'};
  return undefined;
};

export const parseMessage = (html: string): MailMessage => {
  const page = parse(html);
  const body = page.querySelector('div.bdy') ?? page.querySelector('td.bdy');
  if (!body) throw new Error('Unrecognized message');
  const bodyLinks = new Set(body.querySelectorAll('a'));
  for (const node of body.querySelectorAll('script, style, iframe')) node.remove();
  const text = body.structuredText.trim();
  return {
    subject: page.querySelector('.sub')?.text.trim() ?? '',
    sender: page.querySelector('.rwRRO')?.text.trim() ?? '',
    text,
    attachments: parseMailAttachments(page, text, bodyLinks),
  };
};

export function parseMailAttachments(page: ReturnType<typeof parse>, text = '', bodyLinks = new Set<ReturnType<typeof parse>>()) {
  return page.querySelectorAll('#divAtt a[href], #divAttt a[href]')
    .filter(node => !bodyLinks.has(node) && /(?:^|\/)attachment\.ashx\?/i.test(node.getAttribute('href') ?? ''))
    .map(node => {
      const title = cleanLabel(node.getAttribute('title') ?? '');
      const name = mailFileExtension(title) ? title : cleanLabel(node.text) || title;
      const path = attachmentPath(node.getAttribute('href') ?? '');
      const preview = path ? attachmentPreview(name, path, text) : undefined;
      return preview ? {name, preview} : {name, preview, ...(path && {downloadPath: path})};
    })
    .filter(attachment => attachment.name);
}
