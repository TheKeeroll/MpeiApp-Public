import {mailPagePath, parseInbox, parseMessage} from '../src/Mail/OwaReader';
import {addressFromSender, confirmMailSent, inboxRecipients, mailActionRedirect, mailReplyPath, mailSendForm,
  parseMailCorrespondent, parseMailDirectoryAddress} from '../src/Mail/OwaCompose';
import {isPayslipSender, readPayslipAmount} from '../src/Mail/PayslipMail';

describe('OWA Light reader', () => {
  const mailbox = '<input name="X-OWA-CANARY" value="fixture">' +
    '<a name="lnkFldr" href="?ae=Folder&amp;id=folder%2B1" title="Входящие">Входящие (1)</a>';

  it('distinguishes an empty inbox from an error page', () => {
    expect(parseInbox(mailbox)).toEqual({messages: [], folders: [{id: 'folder+1', name: 'Входящие'}]});
    expect(() => parseInbox('<html>Server error</html>')).toThrow('Unrecognized inbox');
  });

  it('reads identity and unread state from an inbox row', () => {
    expect(parseInbox(mailbox + '<table><tr style="font-weight:bold">' +
      '<td><input name="chkmsg" value="mock&amp;id"></td><td>Test Sender</td>' +
      '<td><a onclick="onClkRdMsg()">Тестовое &amp; письмо</a></td></tr></table>').messages).toEqual([
      {id: 'mock&id', subject: 'Тестовое & письмо', sender: 'Test Sender', unread: true},
    ]);
  });

  it('uses the server folder path and reads the available page numbers', () => {
    const listing = parseInbox('<form id="frm"><input type="hidden" name="X-OWA-CANARY" value="fixture">' +
      '<input type="hidden" name="hidcmdpst" value="">' +
      '<a name="lnkFldr" href="?ae=Folder&amp;t=IPF.Note&amp;id=folder%2B1&amp;slUsng=0" title="Входящие (2)">Входящие</a>' +
      '<a onclick="return onClkPg(\'1\');">1</a><a onclick="return onClkPg(\'3\');">3</a>' +
      '<script>var a_sPg = "2";</script></form>');
    expect(listing.folders).toEqual([{id: 'folder+1', name: 'Входящие', path: '/owa/?ae=Folder&t=IPF.Note&id=folder%2B1&slUsng=0'}]);
    expect(listing.pagination).toEqual({page: 2, pages: [1, 2, 3], path: listing.folders[0]?.path});
    expect(mailPagePath(listing.pagination!.path + '&pg=2', 3)).toBe(listing.pagination!.path + '&pg=3');
    expect(listing.unreadForm?.['X-OWA-CANARY']).toBe('fixture');
  });

  it('uses the sidebar unread and total draft counts from OWA even when there are no rows', () => {
    const listing = parseInbox('<input name="X-OWA-CANARY" value="fixture">' +
      '<table><tr><td class="fld sl bld"><a name="lnkFldr" href="?id=inbox">Входящие</a>' +
      '<span class="unrd">(23)</span></td></tr>' +
      '<tr><td class="fld bld"><a name="lnkFldr" href="?id=drafts">Черновики</a>' +
      '<span class="itm">[6]</span></td></tr></table>');
    expect(listing.messages).toEqual([]);
    expect(listing.folders).toEqual([{id: 'inbox', name: 'Входящие', count: 23}, {id: 'drafts', name: 'Черновики', count: 6}]);
    const emptyDrafts = parseInbox('<input name="X-OWA-CANARY" value="fixture">' +
      '<table><tr><td class="fld"><a name="lnkFldr" href="?id=drafts">Drafts</a></td></tr></table>');
    expect(emptyDrafts.folders[0]?.count).toBe(0);
  });

  it('shows plain text and attachment names without executing mail markup', () => {
    expect(parseMessage('<div class="sub">Тест</div><div class="rwRRO">Отправитель</div>' +
      '<div class="bdy">Текст письма<script>secret()</script><iframe>hidden</iframe></div>' +
      '<div id="divAtt"><a href="/owa/attachment.ashx?id=test">test.pdf</a></div>')).toEqual({
      subject: 'Тест', sender: 'Отправитель', text: 'Текст письма',
      attachments: [{name: 'test.pdf', preview: {kind: 'pdf', path: '/owa/attachment.ashx?id=test'}}],
    });
  });

  it('offers previews only for supported same-origin links in the attachment area', () => {
    const message = parseMessage(
      '<div class="bdy"><div id="divAtt"><a href="attachment.ashx?id=fake">fake.pdf</a></div></div>' +
      '<div id="divAtt">' +
      '<a href="attachment.ashx?id=good%2B1&amp;att=2">Экран.PNG (100 КБ)</a>' +
      '<a href="//example.test/owa/attachment.ashx?id=external">external.pdf</a>' +
      '<a href="attachment.ashx?id=unsupported">other.docx</a></div>',
    );
    expect(message.attachments).toEqual([
      {name: 'Экран.PNG (100 КБ)', preview: {kind: 'image', path: '/owa/attachment.ashx?id=good%2B1&att=2'}},
      {name: 'external.pdf'},
      {name: 'other.docx', downloadPath: '/owa/attachment.ashx?id=unsupported'},
    ]);
  });

  it('recognizes Exchange attachment labels with direction marks and the stated TXT encoding', () => {
    const message = parseMessage('<div class="bdy">Файл представлен в кодировке CP 1251.</div>' +
      '<div id="divAttt"><span id="spnAtmt">' +
      '<a href="attachment.ashx?attach=11&amp;attcnt=1" title="Расчётный листок.txt&#8206;">Расчёт...txt&#8206; (15 КБ)</a>' +
      '<a href="attachment.ashx?attach=12">Документ.pdf&#8206; (12 КБ)</a></span></div>');
    expect(message.attachments).toEqual([
      {name: 'Расчётный листок.txt', preview: {kind: 'text', path: '/owa/attachment.ashx?attach=11&attcnt=1', encoding: 'windows-1251'}},
      {name: 'Документ.pdf (12 КБ)', preview: {kind: 'pdf', path: '/owa/attachment.ashx?attach=12'}},
    ]);
  });

  it('submits the OWA composition state and preserves the server recipient and quote on replies', () => {
    const composer = '<form id="frm"><input type="hidden" name="hidpid" value="EditMessage">' +
      '<input type="hidden" name="hidcanary" value="fixture-context"><input type="hidden" name="hidcmdpst">' +
      '<input type="hidden" name="X-OWA-CANARY" value="fixture-token">' +
      '<input name="txtto"><input name="txtsbj" value="RE: Тема">' +
      '<textarea name="txtbdy">\n&lt;Строка &amp; цитата&gt;</textarea>';
    const outgoing = {recipient: 'student@example.test', subject: 'Тест & тема', text: 'Одна\nДве'};
    expect(Object.fromEntries(new URLSearchParams(mailSendForm(composer + '</form>', outgoing)))).toMatchObject({
      'X-OWA-CANARY': 'fixture-token', hidcanary: 'fixture-context', hidcmdpst: 'snd', txtto: outgoing.recipient,
      txtcc: '', txtbcc: '', txtsbj: outgoing.subject, txtbdy: 'Одна\r\nДве',
    });
    const reply = {replyTo: 'id+&test', subject: 'Исходная тема', text: 'Ответ'};
    const replyHtml = composer + '<input type="hidden" name="hidid" value="draft-id">' +
      '<input type="hidden" name="hidchk" value="draft-check"><div id="divTo"><a>Известный адресат</a></div></form>';
    expect(mailReplyPath(reply.replyTo)).toBe('/owa/?ae=PreFormAction&t=IPM.Note&a=Reply&id=id%2B%26test');
    expect(Object.fromEntries(new URLSearchParams(mailSendForm(replyHtml, reply)))).toMatchObject({
      hidid: 'draft-id', hidchk: 'draft-check', txtto: '', txtsbj: 'RE: Тема', txtbdy: 'Ответ\r\n\r\n<Строка & цитата>',
    });
    expect(new URLSearchParams(mailSendForm(replyHtml.replace(' value="RE: Тема"', ''), reply)).get('txtsbj')).toBe('Re: Исходная тема');
    expect(() => mailSendForm(composer + '</form>', reply)).toThrow('Mail recipient is missing');
    expect(() => mailSendForm(replyHtml, {...reply, replyTo: 'draft-id'})).toThrow('Mail recipient is missing');
    expect(() => confirmMailSent(replyHtml)).toThrow('OWA returned the composer');
    expect(confirmMailSent(mailbox).folders[0]?.name).toBe('Входящие');
    expect(mailActionRedirect('https://mail.mpei.ru/owa/?ae=Folder&t=IPF.Note&id=fixture', 'send')).toBe('/owa/?ae=Folder&t=IPF.Note&id=fixture');
    expect(() => mailActionRedirect('https://external.test/owa/', 'send')).toThrow('Unexpected mail action redirect');
    expect(addressFromSender('Студент [student@example.test]')).toBe(outgoing.recipient);
  });

  it('resolves directory senders from the original message and an unambiguous directory card', () => {
    const correspondent = parseMailCorrespondent('<script>var a_iNM=0;</script>' +
      '<span class="rwRRO"><a id="directory+user" onclick="return onClkRcpt(this,1);">Студент</a></span>', 'original+note');
    expect(correspondent.path).toBe('/owa/?ae=Item&t=AD.RecipientType.User&id=directory%2Buser&m=0&oT=IPM.Note&oId=original%2Bnote');
    const cells = '<table><tr><td class="txvl">student@example.test</td><td>different@example.test</td></tr></table>';
    expect(parseMailDirectoryAddress(cells)).toBe('student@example.test');
    expect(parseMailDirectoryAddress(cells.replace('<td>different', '<td class="txvl">different'))).toBeUndefined();
  });

  it('lists unique people and omits the Prometheus and payslip mailing systems', () => {
    const inbox = [
      {id: 'name', sender: 'Студент  Первый'},
      {id: 'email', sender: 'От: «Студент Первый» <Student@example.test>'},
      {id: 'same-email', sender: 'Другой формат [student@example.test]'},
      {id: 'namesake', sender: 'Студент Первый (other@example.test)'},
      {id: 'directory', sender: 'Сотрудник'},
      {id: 'directory-repeat', sender: '  СОТРУДНИК '},
      {id: 'prometheus', sender: 'СДО  Прометей [bot@example.test]'},
      {id: 'prometheus-address', sender: 'BOT@example.test'},
      {id: 'payslips', sender: 'Автоматизированная система рассылки расчётных листков'},
      {id: 'payslips-address', sender: 'payslips@mpei.ru'},
      {id: 'payslips-short', sender: 'Автоматизированн…', subject: 'Расчетный листок за 09 месяц'},
    ].map(row => ({subject: 'Письмо', unread: false, ...row}));
    expect(inboxRecipients(inbox).map(row => row.id)).toEqual(['email', 'namesake', 'directory']);
  });
});

describe('MPEI payslips', () => {
  it('recognizes the mailing address, full name and truncated OWA name', () => {
    expect(isPayslipSender('Автоматизированная система рассылки расчётных листков')).toBe(true);
    expect(isPayslipSender('МЭИ <payslips@mpei.ru>')).toBe(true);
    expect(isPayslipSender('Автоматизированн…', 'Расчетный листок за 09 месяц')).toBe(true);
    expect(isPayslipSender('Студент', 'Расчетный листок за 09 месяц')).toBe(false);
  });

  it('prefers the bank payout and can subtract accruals and withholdings in cents', () => {
    const balance = '|Начислено 1 980.20        Удержано 980,30|';
    expect(readPayslipAmount(balance + '\r\n|К выдаче в банк СТИП 1\u00a0234,56|')).toBe(123456);
    expect(readPayslipAmount(balance)).toBe(99990);
    expect(readPayslipAmount('|К выдаче      0.00|')).toBe(0);
    expect(readPayslipAmount('|Начислено    15.00|')).toBeUndefined();
  });
});
