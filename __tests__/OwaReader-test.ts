import {parseInbox, parseMessage} from '../src/Mail/OwaReader';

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
});
