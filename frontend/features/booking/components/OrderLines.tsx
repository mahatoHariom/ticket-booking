import { usd } from "../../../lib/format";
import { TIER_NAMES, type Item, type TierName } from "../types";

export function OrderLines({ items, priceFor }: { items: Item[]; priceFor: (tier: TierName) => number }) {
  return (
    <ul className="line-items">
      {items.map((item) => (
        <li key={item.tier}>
          <span>{item.quantity} × {TIER_NAMES[item.tier]}</span>
          <strong>{usd(item.quantity * priceFor(item.tier))}</strong>
        </li>
      ))}
    </ul>
  );
}

export function TicketChips({ ids, label, tone }: { ids: number[]; label: string; tone: "active" | "confirmed" }) {
  if (!ids.length) return null;
  return (
    <div className="held-ids">
      <span className="muted small">{label}</span>
      <div className="ticket-chips-inline">
        {ids.map((id) => (
          <span key={id} className={`ticket-chip ${tone}`}>#{id}</span>
        ))}
      </div>
    </div>
  );
}
