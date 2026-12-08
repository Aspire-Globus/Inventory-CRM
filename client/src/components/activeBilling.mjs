// Keep paid billing evidence even when the coverage date is missing or historical.
// An invoice alone is not proof of payment; renewal reminders are not receipts.
const failure = /\b(?:billing failure|payment fail(?:ed|ure)?|failed (?:payment|charge)|declined|past due|unpaid|payment overdue|update your .*payment method|payment method .*update|cancel(?:led|ed|lation)|subscription (?:expired|ended|terminated)|refund(?:ed)?|unsuccessful|payment required|payment due|action required)\b/i;
const reminder = /\b(?:renewal reminder|will renew|renews? soon|upcoming renewal|upcoming payment|renew your|renewal due|subscription reminder|renewal notice|payment reminder|invoice due)\b/i;
const paidSubject = /\b(?:receipt|payment successful|payment received|payment confirmation|payment completed|payment processed|renewal order.*complete|invoice (?:paid|payment successful)|successfully (?:paid|renewed)|paid invoice)\b/i;
export function activeBillingRows(records) {
  return (Array.isArray(records) ? records : []).filter(r => {
    if (!r || !r.email || !r.name) return false;
    const subject = String(r.subject || '');
    if (failure.test(subject) || reminder.test(subject)) return false;
    if (r.paidReceipt === true || paidSubject.test(subject)) return true;
    return false;
  }).sort((a,b)=>(Date.parse(b.receivedAt)||0)-(Date.parse(a.receivedAt)||0));
}
