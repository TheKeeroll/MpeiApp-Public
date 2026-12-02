import {mailPagePath, parseInbox, parseMessage} from '../src/Mail/OwaReader';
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
      {name: 'other.docx'},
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
