const styles = {
  active: ['Active','#E7F5EC','#18794E','More than five days remaining, or lifetime membership.'],
  expiring: ['Expiring soon','#FFF3DC','#A56809','One to five days remaining.'],
  due: ['Due today','#FDE8E7','#B42318','Recorded renewal date is today.'],
  expired: ['Expired','#FDE8E7','#B42318','Recorded renewal or expiry date has passed.'],
  history: ['Paid','#E7F0FC','#2459A6','Historical successful payment receipt.'],
  review: ['Not verified','#F0F1F3','#64748B','No reliable renewal date is available.'],
  cancelled: ['Cancelled','#F0F1F3','#64748B','Membership marked cancelled.'],
};
export default function SubscriptionBadge({state,estimated=false}) {
  const [label,background,color,meaning]=styles[state]||styles.review;
  const title=meaning+(estimated&&state!=='history'?' Based on email evidence; current provider status is not confirmed.':'');
  return <span title={title} aria-label={`${label}. ${title}`} className="inline-block rounded-md px-2 py-1 text-xs font-medium whitespace-nowrap" style={{background,color}}>{label}</span>;
}
