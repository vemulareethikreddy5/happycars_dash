// Local, isolated tests only. Build records through the same operations as the desk.
import { apply } from "../lib/commands.mjs";
import { initialState } from "../lib/seed.mjs";
import { DAY, ITEMS } from "../lib/fleet.mjs";

export async function registerCars(state, post, ...ids) {
  for (const id of ids) {
    const car = state.cars.find((c) => c.id === id);
    await post("car", { ...car, carId: id, plate: "QA " + id, odo: 12000 });
    await post("rate", { ...car.rates[0], carId: id, rateId: "r24", activate: true });
  }
}

export function order(now = Date.now()) {
  return {
    carId: "innova", rateId: "r24", start: new Date(now).toISOString(),
    end: new Date(now + DAY).toISOString(), newCustomer: { name: "QA renter" },
    advance: 1000, method: "UPI",
  };
}

export function completedTrip() {
  const state = initialState(), now = Date.now();
  const user = { name: "QA", email: "qa@example.invalid", role: "Owner" };
  const run = (op, payload) => apply(state, op, payload, user, "live", now);
  const car = state.cars.find((c) => c.id === "innova");
  car.plate = "QA INNOVA";
  car.rates[0].active = true;
  const { id: bookingId } = run("reserve", order(now));
  run("handover", {
    bookingId, checked: true, items: ITEMS, bike: "QA Security", bikeYear: 2022,
    parking: "Test bay", odo: 12000, fuelRangeKm: 450, agreement: "QA file 1", ack: "QA renter",
  });
  run("return", {
    bookingId, odo: 12365, fuelRangeKm: 85, ack: "QA renter", charges: {}, disposition: "Available",
  });
  run("release", { bookingId, items: ITEMS, to: "QA renter" });
  return state;
}
