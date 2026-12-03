import {parse} from 'node-html-parser';
import {URL, URLSearchParams} from 'react-native-url-polyfill';
import {URLS} from '../Common/Constants';
import {parseInbox} from './OwaReader';
import type {OutgoingFile} from './OwaDialogs';

export type MailOutgoing = {subject: string; text: string; files?: OutgoingFile[]} & ({recipient: string} | {replyTo: string});
export type MailSendResponse = {html: string} | {redirect: string};

export const isMailAddress = (address: string) =>
  address.length <= 254 && /^[^\s<>,;:@]+@[a-z\d-]+(?:\.[a-z\d-]+)+$/iu.test(address);

export const addressFromSender = (sender: string) => {
  const match = /(?:<([^<>]+)>|\[([^\[\]]+)\]|\(([^()]+)\))[\s\u200e\u200f]*$/u.exec(sender);
  const address = (match?.[1] ?? match?.[2] ?? match?.[3] ?? sender).trim();
  return isMailAddress(address) ? address : undefined;
};

const directoryTypes: Readonly<Record<string, string>> = {
  '1': 'AD.RecipientType.User', '2': 'ADDistList', '3': 'IPM.Contact', '4': 'IPM.DistList',
};

export function parseMailCorrespondent(html: string, messageId: string) {
  const page = parse(html);
  const sender = page.querySelector('.rwRRO');
  const address = addressFromSender(sender?.text ?? '');
  if (address) return {address};
  const link = sender?.querySelector('a[id][onclick*="onClkRcpt"]');
  const recipientId = link?.getAttribute('id');
  const kind = /\bonClkRcpt\(\s*this\s*,\s*([1-4])\s*\)/u.exec(link?.getAttribute('onclick') ?? '')?.[1];
  if (!recipientId || !kind) return {};
  const mode = /\ba_iNM\s*=\s*(\d{1,2})\b/u.exec(html)?.[1] ?? '0';
  return {path: '/owa/?' + new URLSearchParams({ae: 'Item', t: directoryTypes[kind]!, id: recipientId,
    m: mode, oT: 'IPM.Note', oId: messageId}).toString()};
}

export function parseMailDirectoryAddress(html: string) {
  const candidates = parse(html).querySelectorAll('td.txvl').map(node => addressFromSender(node.text)).filter(Boolean);
  const distinct = new Set(candidates.map(address => address!.toLowerCase()));
  return distinct.size === 1 ? candidates[0] : undefined;
}

export const newMailPath = '/owa/?ae=Item&a=New&t=IPM.Note';

export function mailReplyPath(id: string) {
  return '/owa/?ae=PreFormAction&t=IPM.Note&a=Reply&id=' + encodeURIComponent(id);
}

const composeForm = (html: string) => parse(html, {
  blockTextElements: {script: true, noscript: true, style: true, pre: true, textarea: true},
}).querySelector('form#frm');

export function mailSendForm(html: string, outgoing: MailOutgoing) {
  const form = composeForm(html);
  const body = form?.querySelector('textarea[name="txtbdy"]');
  const subject = form?.querySelector('input[name="txtsbj"]');
  if (!form || !body || !subject || !form.querySelector('input[name="txtto"]') ||
      (!outgoing.text.trim() && !outgoing.files?.length)) {
    throw new Error('Unrecognized mail composer');
  }
  const fields = Object.fromEntries(form.querySelectorAll('input[type="hidden"][name]').map(input =>
    [input.getAttribute('name')!, input.getAttribute('value') ?? '']));
  if (!fields['X-OWA-CANARY'] || fields.hidpid !== 'EditMessage' || !Object.hasOwn(fields, 'hidcmdpst')) {
    throw new Error('Missing OWA composer state');
  }
  const reply = 'replyTo' in outgoing;
  const recipient = reply ? '' : outgoing.recipient.trim();
  if (reply ? !fields.hidid || fields.hidid === outgoing.replyTo || !fields.hidchk || !form.querySelector('#divTo a') : !isMailAddress(recipient)) {
    throw new Error('Mail recipient is missing');
  }
  const quote = reply ? body.text.trim() : '';
  const text = quote ? `${outgoing.text}\n\n${quote}` : outgoing.text;
  const originalSubject = outgoing.subject.trim();
  const replySubject = subject.getAttribute('value')?.trim() ||
    (/^(?:re|ответ):/iu.test(originalSubject) ? originalSubject : `Re: ${originalSubject}`);
  return new URLSearchParams({...fields, hidcmdpst: 'snd',
    txtto: recipient, txtcc: '', txtbcc: '', txtsbj: (reply ? replySubject : originalSubject).slice(0, 255),
    txtbdy: text.replace(/\r\n|\r|\n/g, '\r\n')}).toString();
}

export function mailActionRedirect(location: string, action: 'send' | 'reply') {
  const url = new URL(location, URLS.MAIL_MODERN);
  const validView = action === 'reply' ? url.searchParams.get('ae') === 'Item' && url.searchParams.get('t') === 'IPM.Note'
    : !url.search || url.searchParams.get('ae') === 'Folder';
  if (url.origin !== URLS.MAIL_MODERN || url.username || url.password || url.hash ||
      !/^\/owa\/?$/u.test(url.pathname) || !validView) {
    throw new Error('Unexpected mail action redirect');
  }
  return '/owa/' + url.search;
}

export function confirmMailSent(html: string, path?: string) {
  if (composeForm(html)?.querySelector('textarea[name="txtbdy"]')) {
    throw Object.assign(new Error('OWA returned the composer after sending'), {code: 'MAIL_SEND_REJECTED'});
  }
  return parseInbox(html, path);
}
