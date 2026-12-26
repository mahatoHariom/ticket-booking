import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import type { Cart, Item, Outcome, Reservation, TierName } from "../types";
import { usePay, useReserve } from "./queries";

const RESULT = {
  CONFIRMED: "Your tickets are confirmed. See your receipt in the summary panel.",
  FAILED: "Simulated payment failed. Held tickets have been released.",
  EXPIRED: "Your 5-minute hold expired. Tickets were released.",
  PENDING: "",
} as const;

export function useBooking() {
  const [cart, setCart] = useState<Cart>({});
  const [held, setHeld] = useState<{ reservation: Reservation; items: Item[] } | null>(null);
  const [confirmed, setConfirmed] = useState<{ reservation: Reservation; items: Item[] } | null>(null);
  const [notice, setNotice] = useState("");
  const [noticeTone, setNoticeTone] = useState<"info" | "success" | "error">("info");
  const key = useRef<string | null>(null); // same key on retry, new key for a new order
  const queryClient = useQueryClient();
  const reserveMutation = useReserve();
  const payMutation = usePay();

  const items: Item[] = (Object.entries(cart) as [TierName, number | undefined][])
    .filter((entry): entry is [TierName, number] => (entry[1] ?? 0) > 0)
    .map(([tier, quantity]) => ({ tier, quantity }));

  const reset = (
    message = "",
    tone: "info" | "success" | "error" = "info",
    nextConfirmed: { reservation: Reservation; items: Item[] } | null = null,
  ) => {
    setHeld(null);
    setCart({});
    setConfirmed(nextConfirmed);
    setNotice(message);
    setNoticeTone(tone);
    key.current = null;
    reserveMutation.reset();
    payMutation.reset();
    void queryClient.invalidateQueries({ queryKey: ["tickets"] });
  };

  const errorMessage = reserveMutation.error?.message ?? payMutation.error?.message;

  return {
    cart,
    held,
    confirmed,
    items,
    reset,
    busy: reserveMutation.isPending || payMutation.isPending,
    message: errorMessage ?? notice,
    tone: errorMessage ? ("error" as const) : noticeTone,
    setQuantity(tier: TierName, quantity: number) {
      key.current = null;
      setNotice("");
      setConfirmed(null);
      reserveMutation.reset();
      setCart((c) => ({ ...c, [tier]: quantity }));
    },
    clearCart() {
      key.current = null;
      setCart({});
      setNotice("");
      reserveMutation.reset();
    },
    reserve() {
      if (!items.length) return;
      const snapshot = [...items];
      key.current ??= crypto.randomUUID();
      setConfirmed(null);
      reserveMutation.mutate(
        { items: snapshot, key: key.current },
        {
          onSuccess: (r) => {
            if (r.status === "PENDING") {
              setNotice("");
              setHeld({ reservation: r, items: snapshot });
            } else if (r.status === "CONFIRMED") {
              reset(RESULT.CONFIRMED, "success", { reservation: r, items: snapshot });
            } else {
              reset(RESULT[r.status] || "Please try your order again.", "error");
            }
          },
        },
      );
    },
    pay(outcome: Outcome) {
      if (!held) return;
      const snapshot = held.items;
      payMutation.mutate(
        { id: held.reservation.id, outcome },
        {
          onSuccess: (r) => {
            reset(
              RESULT[r.status],
              r.status === "CONFIRMED" ? "success" : "error",
              r.status === "CONFIRMED" ? { reservation: r, items: snapshot } : null,
            );
          },
        },
      );
    },
    expireHold() {
      reset(RESULT.EXPIRED, "error");
    },
  };
}
