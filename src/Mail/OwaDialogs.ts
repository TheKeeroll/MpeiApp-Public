import {parse, type HTMLElement} from 'node-html-parser';
import {URLSearchParams} from 'react-native-url-polyfill';

export type OutgoingFile = {id: string; name: string; size: number};
export const openAttachmentDialog = '/owa/?ae=PreFormAction&t=IPM.Note&a=Attach';

function hiddenFields(form?: HTMLElement | null) {
  const fields = Object.fromEntries((form?.querySelectorAll('input[type=hidden][name]') ?? []).map(input =>
    [input.getAttribute('name')!, input.getAttribute('value') ?? '']));
  if (!fields['X-OWA-CANARY']) throw new Error('Unrecognized OWA dialog');
  return fields;
}

export function attachmentDialog(html: string) {
  const page = parse(html);
  const form = page.querySelector('form[name=addFrm]') ?? page.querySelector('form[enctype="multipart/form-data"]');
  const fields = hiddenFields(form);
  const draft = page.querySelector('input[name=hid64bitmsgid]')?.getAttribute('value');
  if (!fields.hidid || !fields.hidchk || !draft || !form?.querySelector('input[name=attach]')) {
    throw new Error('Invalid attachment draft');
  }
  // The dialog supplies an already escaped ID for the browser's Done link.
  const id = encodeURIComponent(decodeURIComponent(draft));
  return {form: new URLSearchParams(fields).toString(), id: fields.hidid,
    count: page.querySelectorAll('input[name=dLst]').length,
    draftPath: '/owa/?ae=Item&t=IPM.Note&a=Open&s=Draft&id=' + id};
}

export function moveDialogForm(html: string, id: string, destination: string) {
  const form = parse(html).querySelector('form#frm');
  const fields = hiddenFields(form);
  const target = form?.querySelectorAll('select[name=tfId] option').find(option =>
    option.getAttribute('value') === destination && option.getAttribute('disabled') === undefined);
  if (fields.hidid !== id || !target) throw new Error('OWA did not offer the original folder');
  return new URLSearchParams({...fields, tfId: destination}).toString();
}
