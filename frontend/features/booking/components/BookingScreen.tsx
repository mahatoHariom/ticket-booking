"use client";
import { useEffect, useState } from "react";
import { usd } from "../../../lib/format";
import { useTickets } from "../hooks/queries";
import { useBooking } from "../hooks/useBooking";
import { HoldPanel } from "./HoldPanel";
import { OrderLines, TicketChips } from "./OrderLines";
import { TierCard } from "./TierCard";

// Fixed event instant in UTC so every global visitor sees the exact local + UTC time.
const EVENT_ISO = "2027-01-15T19:00:00Z";

function useEventTimeLabel() {
  const [label, setLabel] = useState("Jan 15, 2027 · 19:00 UTC");
  useEffect(() => {
    const d = new Date(EVENT_ISO);
    const local = new Intl.DateTimeFormat(undefined, {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(d);
    const utc = new Intl.DateTimeFormat("en-US", {
      timeStyle: "short",
      timeZone: "UTC",
      hour12: false,
    }).format(d);
    setLabel(`${local} (${utc} UTC)`);
  }, []);
  return label;
}

export function BookingScreen() {
  const { data: tiers = [], isPending, isError, isFetching } = useTickets();
  const booking = useBooking();
  const eventTime = useEventTimeLabel();

  const selectedCount = booking.items.reduce((n, i) => n + i.quantity, 0);
  const totalCents = tiers.reduce((n, t) => n + (booking.cart[t.tier] ?? 0) * t.priceCents, 0);
  const totalAvailable = tiers.reduce((n, t) => n + t.available, 0);
  const totalCapacity = tiers.reduce((n, t) => n + (t.total || t.available), 0);
  const hasOverSelection = tiers.some((t) => (booking.cart[t.tier] ?? 0) > t.available);
  const priceFor = (tier: (typeof tiers)[number]["tier"]) => tiers.find((t) => t.tier === tier)?.priceCents ?? 0;

  return (
    <div className="page-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand">
            <span className="brand-mark" aria-hidden="true">♪</span>
            <span className="brand-name">StagePass</span>
          </div>
          <div className="topbar-meta">
            <span className="live-pill">
              <span className={`live-dot ${isError ? "offline" : isFetching ? "sync" : ""}`} aria-hidden="true" />
              {isError ? "Reconnecting" : "Live Availability"}
            </span>
            <span className="currency-pill">USD</span>
          </div>
        </div>
      </header>

      <main className="container">
        <section className="hero">
          <div>
            <span className="eyebrow">World Tour 2027 · Guest Checkout</span>
            <h1>Midnight Echoes Live</h1>
            <p className="hero-meta">
              <span>{eventTime}</span>
              <span aria-hidden="true">·</span>
              <span>Global Arena</span>
              {totalCapacity > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <strong>{totalAvailable} / {totalCapacity} tickets left</strong>
                </>
              )}
            </p>
          </div>
        </section>

        {booking.message && (
          <div role="status" aria-live="polite" className={`banner ${booking.tone}`}>
            <span>{booking.message}</span>
            {booking.tone !== "error" && (
              <button type="button" className="banner-close" aria-label="Dismiss message" onClick={() => booking.reset("", "info", booking.confirmed)}>
                ×
              </button>
            )}
          </div>
        )}

        {isError && (
          <div role="alert" className="banner error">
            Can’t reach the booking API right now. Retrying automatically…
          </div>
        )}

        {hasOverSelection && !booking.held && (
          <div role="alert" className="banner error">
            Live availability changed. Please reduce your selected quantities to match remaining tickets.
          </div>
        )}

        <div className="layout">
          <section className="tiers-column" aria-label="Ticket tiers">
            <div className="section-head">
              <h2>Select tickets</h2>
              <span className="muted small">Up to 10 per tier · Auto-refreshes every 5s</span>
            </div>

            {isPending && (
              <div className="loading-stack" aria-label="Loading ticket availability">
                <div className="skeleton" />
                <div className="skeleton" />
                <div className="skeleton" />
              </div>
            )}

            <div className="tiers">
              {tiers.map((t) => (
                <TierCard
                  key={t.tier}
                  tier={t}
                  quantity={booking.cart[t.tier] ?? 0}
                  disabled={booking.busy || !!booking.held}
                  onChange={(q) => booking.setQuantity(t.tier, q)}
                />
              ))}
            </div>
          </section>

          <aside className="summary-column" aria-label="Order summary">
            {booking.held ? (
              <HoldPanel
                reservation={booking.held.reservation}
                items={booking.held.items}
                tiers={tiers}
                busy={booking.busy}
                onPay={booking.pay}
                onExpire={booking.expireHold}
              />
            ) : booking.confirmed ? (
              <section className="summary-card receipt-card">
                <span className="pill success">Booking Confirmed</span>
                <h3>You’re going!</h3>
                <p className="muted small">Confirmation #{booking.confirmed.reservation.id.slice(0, 8)}</p>

                <OrderLines items={booking.confirmed.items} priceFor={priceFor} />
                <TicketChips ids={booking.confirmed.reservation.ticketIds} label="Assigned ticket IDs" tone="confirmed" />

                <div className="total-row">
                  <span>Total paid (USD)</span>
                  <strong className="total">{usd(booking.confirmed.reservation.totalCents)}</strong>
                </div>

                <button type="button" className="primary full" onClick={() => booking.reset()}>
                  Book more tickets
                </button>
              </section>
            ) : (
              <section className="summary-card">
                <div className="summary-head">
                  <h3>Order summary</h3>
                  {selectedCount > 0 && (
                    <button type="button" className="link-btn" onClick={booking.clearCart}>
                      Clear
                    </button>
                  )}
                </div>

                {selectedCount === 0 ? (
                  <p className="empty-summary">
                    Choose one or more ticket tiers on the left to reserve your seats.
                  </p>
                ) : (
                  <OrderLines items={booking.items} priceFor={priceFor} />
                )}

                <div className="total-row">
                  <span>Total (USD)</span>
                  <strong className="total">{usd(totalCents)}</strong>
                </div>

                <button
                  type="button"
                  className="primary full"
                  disabled={booking.busy || !selectedCount || hasOverSelection}
                  onClick={booking.reserve}
                >
                  {booking.busy
                    ? "Holding tickets…"
                    : selectedCount
                      ? `Hold ${selectedCount} ${selectedCount === 1 ? "ticket" : "tickets"}`
                      : "Select tickets to continue"}
                </button>
                <p className="hint">Selected tickets are held for 5 minutes so nobody else can take them.</p>
              </section>
            )}
          </aside>
        </div>

        <footer className="footer">
          All prices displayed in USD · Simulated checkout (no real payments) · Protected against concurrent double-booking
        </footer>
      </main>
    </div>
  );
}
