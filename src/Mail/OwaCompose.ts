import {parse} from 'node-html-parser';
import {URL, URLSearchParams} from 'react-native-url-polyfill';
import {URLS} from '../Common/Constants';
import {parseInbox, parseMailAttachments, type MailAttachment, type MailSummary} from './OwaReader';
import {isPayslipSender} from './PayslipMail';
import {isPrometheusSender} from './PrometheusMail';
import type {OutgoingFile} from './OwaDialogs';

export type MailOutgoing = {subject: string; text: string; files?: OutgoingFile[]} & (
  {recipient: string; draftId?: string} | {replyTo: string}
);
export type MailDraft = {
  id: string;
  subject: string;
  text: string;
  recipient: string;
  recipients: string[];
  attachments: MailAttachment[];
};
export type MailSendResponse = {html: string} | {redirect: string};

export const isMailAddress = (address: string) =>
  address.length <= 254 && /^[^\s<>,;:@]+@[a-z\d-]+(?:\.[a-z\d-]+)+$/iu.test(address);

export const addressFromSender = (sender: string) => {
  const label = sender.replace(/^от\s*:\s*/iu, '').replace(/[\s\u200e\u200f]+$/u, '');
  const match = /(?:<([^<>]+)>|\[([^\[\]]+)\]|\(([^()]+)\))$/u.exec(label);
  const address = (match?.[1] ?? match?.[2] ?? match?.[3] ?? label).trim();
  return isMailAddress(address) ? address : undefined;
};

export function inboxRecipients(rows: readonly MailSummary[]) {
  const candidates = rows.flatMap(row => {
    const sender = row.sender.trim().replace(/^от\s*:\s*/iu, '').replace(/[\s\u200e\u200f]+$/u, '');
    if (!sender) return [];
    const address = addressFromSender(sender)?.toLowerCase();
    const name = sender.replace(/\s*(?:<[^<>]+>|\[[^\[\]]+\]|\([^()\s]+@[^()\s]+\))$/u, '')
      .replace(/^["«](.*)["»]$/u, '$1').replace(/\s+/gu, ' ').trim().toLowerCase();
    const automated = isPrometheusSender(name) || isPayslipSender(name, row.subject) || isPayslipSender(address ?? '');
    return [{row, address, name, automated}];
  });
  const automatedAddresses = new Set(candidates.flatMap(({automated, address}) => automated && address ? [address] : []));
  const knownNames = new Set(candidates.filter(candidate => candidate.address && !candidate.automated).map(candidate => candidate.name));
  const seen = new Set<string>();
  return candidates.flatMap(({row, address, name, automated}) => {
    const key = address ?? name;
    if (automated || !key || (address ? automatedAddresses.has(address) : knownNames.has(name)) || seen.has(key)) return [];
    seen.add(key);
    return [row];
  });
}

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

export const openDraftPath = (id: string) => '/owa/?ae=Item&t=IPM.Note&a=Open&s=Draft&id=' + encodeURIComponent(id);

export const saveDraftPath = (draft: boolean) => '/owa/?ae=Item&t=IPM.Note&' + (draft ? 's=Draft&a=Open' : 'a=New');

const composePage = (html: string) => parse(html, {
  blockTextElements: {script: true, noscript: true, style: true, pre: true, textarea: true},
});

const composeInput = (page: ReturnType<typeof parse>, form: ReturnType<typeof parse>, name: string) =>
  page.querySelector(`input#${name}ldr`)?.getAttribute('value') ?? form.querySelector(`input[name="${name}"]`)?.getAttribute('value') ?? '';

const composeText = (page: ReturnType<typeof parse>, body: ReturnType<typeof parse>) =>
  page.querySelector('textarea#txtbdyldr')?.text ?? body.text;

const resolvedRecipients = (form: ReturnType<typeof parse>) =>
  form.querySelectorAll('#divTo a[id], #divCc a[id], #divBcc a[id]').map(node => node.text.trim()).filter(Boolean);

export function parseMailDraft(html: string, requestedId?: string): MailDraft {
  const page = composePage(html);
  const form = page.querySelector('form#frm');
  const id = form?.querySelector('input[name="hidid"]')?.getAttribute('value');
  const changeKey = form?.querySelector('input[name="hidchk"]')?.getAttribute('value');
  const subject = form?.querySelector('input[name="txtsbj"]');
  const text = form?.querySelector('textarea[name="txtbdy"]');
  const recipient = form?.querySelector('input[name="txtto"]');
  if (!form || !id || !changeKey || (requestedId && id !== requestedId) || !subject || !text || !recipient) {
    throw new Error('Unrecognized mail draft');
  }
  return {id, subject: composeInput(page, form, 'txtsbj').trim(), text: composeText(page, text),
    recipient: composeInput(page, form, 'txtto').trim(), recipients: [...new Set(resolvedRecipients(form))],
    attachments: parseMailAttachments(form)};
}

export function mailSendForm(html: string, outgoing: MailOutgoing, action: 'send' | 'save' = 'send', preparedText?: string) {
  const page = composePage(html);
  const form = page.querySelector('form#frm');
  const body = form?.querySelector('textarea[name="txtbdy"]');
  const subject = form?.querySelector('input[name="txtsbj"]');
  if (!form || !body || !subject || !form.querySelector('input[name="txtto"]') ||
      (action === 'send' && !outgoing.text.trim() && !outgoing.files?.length && !parseMailAttachments(form).length)) {
    throw new Error('Unrecognized mail composer');
  }
  const fields = Object.fromEntries(form.querySelectorAll('input[type="hidden"][name]').map(input =>
    [input.getAttribute('name')!, input.getAttribute('value') ?? '']));
  if (!fields['X-OWA-CANARY'] || fields.hidpid !== 'EditMessage' || !Object.hasOwn(fields, 'hidcmdpst')) {
    throw new Error('Missing OWA composer state');
  }
  const reply = 'replyTo' in outgoing;
  const draftId = 'draftId' in outgoing ? outgoing.draftId : undefined;
  const recipientField = reply ? '' : (preparedText === undefined ? outgoing.recipient : composeInput(page, form, 'txtto')).trim();
  const resolved = !!form.querySelector('#divTo a, #divCc a, #divBcc a');
  if ((reply && (!fields.hidid || fields.hidid === outgoing.replyTo || !fields.hidchk || !resolved)) ||
      (draftId && (fields.hidid !== draftId || !fields.hidchk)) ||
      (action === 'send' && !reply && !(isMailAddress(recipientField) || (resolved && !recipientField)))) {
    throw new Error('Mail recipient is missing');
  }
  const quote = reply && preparedText === undefined ? composeText(page, body).trim() : '';
  const text = preparedText ?? (quote ? `${outgoing.text}\n\n${quote}` : outgoing.text);
  const originalSubject = outgoing.subject.trim();
  const replySubject = composeInput(page, form, 'txtsbj').trim() ||
    (/^(?:re|ответ):/iu.test(originalSubject) ? originalSubject : `Re: ${originalSubject}`);
  return new URLSearchParams({...fields, hidcmdpst: action === 'save' ? 'sv' : 'snd',
    txtto: recipientField, txtcc: draftId ? composeInput(page, form, 'txtcc') : '', txtbcc: draftId ? composeInput(page, form, 'txtbcc') : '',
    txtsbj: (reply ? replySubject : originalSubject).slice(0, 255),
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
  if (composePage(html).querySelector('form#frm textarea[name="txtbdy"]')) {
    throw Object.assign(new Error('OWA returned the composer after sending'), {code: 'MAIL_SEND_REJECTED'});
  }
  return parseInbox(html, path);
}
