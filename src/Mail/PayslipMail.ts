export function isPayslipSender(sender: string, subject = ''): boolean {
  const name = sender.trim().replace(/^от\s*:\s*/iu, '').replace(/\s+/gu, ' ').toLowerCase();
  if (/(?:^|<|\()payslips@mpei\.ru(?:$|>|\))/u.test(name)) return true;
  const fullName = 'автоматизированная система рассылки расчетных листков';
  const normalized = name.replace(/ё/gu, 'е').replace(/\s*<[^<>]+>$/u, '');
  const prefix = normalized.replace(/(?:…|\.{3})$/u, '').trimEnd();
  return normalized === fullName || (prefix.length >= 12 && fullName.startsWith(prefix)
    && /^расч[её]тный листок(?=\s|[.,]|$)/iu.test(subject));
}

function amountInCell(cell: string): number | undefined {
  const matches = cell.matchAll(/(?:^|[\s:])([+\-−]?(?:\d{1,3}(?:[ \u00a0\u202f]\d{3})+|\d+)(?:[.,]\d{2})?)(?=[\s;]|$)/gu);
  const amount = Array.from(matches).pop()?.[1];
  if (!amount) return undefined;
  const [whole, fraction = '00'] = amount.replace(/[ \u00a0\u202f]/gu, '').replace('−', '-').split(/[.,]/u);
  const cents = (Math.abs(Number(whole)) * 100 + Number(fraction)) * (whole?.startsWith('-') ? -1 : 1);
  return Number.isSafeInteger(cents) ? cents : undefined;
}

export function readPayslipAmount(text: string): number | undefined {
  let accrued: number | undefined;
  let withheld: number | undefined;
  for (const cell of text.split(/[\r\n|]/u)) {
    const labels = [...cell.matchAll(/(?:^|\s)(к\s+выдаче|начислено|удержано)(?=\s|:|$)/giu)];
    for (const [index, label] of labels.entries()) {
      const amount = amountInCell(cell.slice(label.index + label[0].length, labels[index + 1]?.index));
      if (amount === undefined) continue;
      const key = label[1]?.toLowerCase();
      if (key === 'начислено') accrued = amount;
      else if (key === 'удержано') withheld = amount;
      else return amount;
    }
  }
  if (accrued !== undefined && withheld !== undefined && Number.isSafeInteger(accrued - withheld)) {
    return accrued - withheld;
  }
  return undefined;
}
