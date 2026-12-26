import { Router } from "express";
import { holdTickets, listTickets, payForTickets } from "./booking.controller";

export function bookingRoutes() {
  return Router()
    .get("/tickets", listTickets)
    .post("/reservations", holdTickets)
    .post("/reservations/:id/pay", payForTickets);
}
