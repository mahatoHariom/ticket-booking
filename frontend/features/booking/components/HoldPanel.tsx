import { clock, usd } from "../../../lib/format";
import { useCountdown } from "../hooks/useCountdown";
import type { Item, Outcome, Reservation, Tier } from "../types";
import { OrderLines, TicketChips } from "./OrderLines";

const HOLD_SECONDS = 5 * 60;

type Props = {
  reservation: Reservation;
  items: Item[];
  tiers: Tier[];
  busy: boolean;
  onPay: (o: Outcome) => void;
  onExpire: () => void;
};

export function HoldPanel({ reservation, items, tiers, busy, onPay, onExpire }: Props) {
  const left = useCountdown(reservation.expiresAt); // only this panel re-renders each second
  const progress = Math.max(0, Math.min(100, (left / HOLD_SECONDS) * 100));
  const priceFor = (tier: Item["tier"]) => tiers.find((t) => t.tier === tier)?.priceCents ?? 0;

  if (!left) {
    return (
      <section className="summary-card hold-expired">
        <span className="pill error">Hold Expired</span>
        <h3>Reservation timed out</h3>
        <p className="muted">Your held tickets were returned to the available pool. Select tickets to try again.</p>
        <button type="button" className="primary full" onClick={onExpire}>Start a new order</button>
      </section>
    );
  }

  return (
    <section className="summary-card hold-active">
      <div className="summary-head">
        <span className="pill warning">Held · Simulated Checkout</span>
        <span className={`timer ${left <= 60 ? "urgent" : ""}`} aria-live="off">{clock(left)}</span>
      </div>

      <div className="timer-bar" aria-hidden="true">
        <div className={`timer-bar-fill ${left <= 60 ? "urgent" : ""}`} style={{ width: `${progress}%` }} />
      </div>

      <h3>Complete your booking</h3>
      <p className="muted small">Ref #{reservation.id.slice(0, 8)} · Locked exclusively for you</p>

      <OrderLines items={items} priceFor={priceFor} />
      <TicketChips ids={reservation.ticketIds} label="Reserved ticket IDs" tone="active" />

      <div className="total-row">
        <span>Total due (USD)</span>
        <strong className="total">{usd(reservation.totalCents)}</strong>
      </div>

      <div className="summary-actions">
        <button type="button" className="primary full" disabled={busy} onClick={() => onPay("success")}>
          {busy ? "Processing…" : `Pay ${usd(reservation.totalCents)} (Simulate Success)`}
        </button>
        <button type="button" className="secondary full" disabled={busy} onClick={() => onPay("failure")}>
          Simulate Failed Payment
        </button>
      </div>
      <p className="hint">No real card is charged. Failed payments release your held tickets immediately.</p>
    </section>
  );
}
