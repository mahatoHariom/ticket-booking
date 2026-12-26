import { useState } from "react";
import { usd } from "../../../lib/format";
import { TIER_BADGES, TIER_DESCRIPTIONS, TIER_NAMES, type Tier } from "../types";

type Props = { tier: Tier; quantity: number; disabled: boolean; onChange: (q: number) => void };

export function TierCard({ tier, quantity, disabled, onChange }: Props) {
  const [showTickets, setShowTickets] = useState(false);
  const name = TIER_NAMES[tier.tier];
  const max = Math.min(10, tier.available);
  const soldOut = tier.available === 0;
  const locked = disabled || soldOut;
  const total = tier.total > 0 ? tier.total : Math.max(tier.available, 1);
  const pct = Math.max(0, Math.min(100, Math.round((tier.available / total) * 100)));
  const lowStock = !soldOut && pct <= 25;
  const clamp = (raw: number) => (Number.isFinite(raw) ? Math.max(0, Math.min(max, Math.floor(raw))) : 0);

  return (
    <article className={`tier-card tier-${tier.tier.toLowerCase()} ${soldOut ? "sold-out" : ""} ${quantity > 0 ? "selected" : ""}`}>
      <div className="tier-accent" aria-hidden="true" />
      <div className="tier-content">
        <div className="tier-top">
          <div>
            <div className="tier-heading">
              <h2>{name}</h2>
              <span className="tier-badge">{TIER_BADGES[tier.tier]}</span>
            </div>
            <p className="muted">{TIER_DESCRIPTIONS[tier.tier]}</p>
          </div>
          <div className="tier-price-block">
            <span className="price">{usd(tier.priceCents)}</span>
            <span className="muted small">per ticket</span>
          </div>
        </div>

        <div className="meter-row">
          <div className="meter" aria-hidden="true">
            <div className={`meter-fill ${soldOut ? "none" : lowStock ? "low" : ""}`} style={{ width: `${pct}%` }} />
          </div>
          <span className={`availability ${soldOut ? "none" : lowStock ? "low" : ""}`}>
            {soldOut ? "Sold out" : `${tier.available} / ${total} available`}
          </span>
        </div>

        <div className="tier-bottom">
          {soldOut ? (
            <span className="muted small">No tickets remaining in this tier</span>
          ) : (
            <button
              type="button"
              className="link-btn"
              aria-expanded={showTickets}
              onClick={() => setShowTickets((v) => !v)}
            >
              {showTickets ? "Hide ticket IDs" : `View ${tier.available} available ticket IDs`}
            </button>
          )}

          <div className="stepper" aria-label={`${name} quantity selector`}>
            <button
              type="button"
              className="step-btn"
              disabled={locked || quantity <= 0}
              aria-label={`Decrease ${name} quantity`}
              onClick={() => onChange(clamp(quantity - 1))}
            >
              −
            </button>
            <input
              type="number"
              min={0}
              max={max}
              value={quantity}
              disabled={locked}
              aria-label={`${name} quantity`}
              onChange={(e) => onChange(clamp(e.target.valueAsNumber))}
            />
            <button
              type="button"
              className="step-btn"
              disabled={locked || quantity >= max}
              aria-label={`Increase ${name} quantity`}
              onClick={() => onChange(clamp(quantity + 1))}
            >
              +
            </button>
          </div>
        </div>

        {showTickets && !soldOut && (
          <div className="ticket-grid" aria-label={`Available ${name} ticket IDs`}>
            {tier.ticketIds.map((id) => (
              <span key={id} className="ticket-chip">#{id}</span>
            ))}
          </div>
        )}
      </div>
    </article>
  );
}
