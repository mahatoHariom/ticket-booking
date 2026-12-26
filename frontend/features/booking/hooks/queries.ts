import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "../../../lib/api-client";
import { bookingApi } from "../api";

const ticketsKey = ["tickets"] as const;
// Retry network and server errors only. Both writes are idempotent.
const retry = (count: number, e: Error) => count < 2 && !(e instanceof ApiError && e.status < 500);

export const useTickets = () =>
  useQuery({ queryKey: ticketsKey, queryFn: bookingApi.tickets, refetchInterval: 5000, staleTime: 2000 });

function useBookingMutation<V, R>(mutationFn: (v: V) => Promise<R>) {
  const client = useQueryClient();
  return useMutation({ mutationFn, retry, onSettled: () => client.invalidateQueries({ queryKey: ticketsKey }) });
}
export const useReserve = () => useBookingMutation(bookingApi.reserve);
export const usePay = () => useBookingMutation(bookingApi.pay);
