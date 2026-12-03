import { Schema, model } from "mongoose";
import { toJSONOptions } from "../../../shared/utils/mongo";

export const CHECKOUT_RESERVATION_STATUSES = [
  "pending",
  "reserved",
  "released",
  "completed",
] as const;
export type CheckoutReservationStatus = (typeof CHECKOUT_RESERVATION_STATUSES)[number];

export interface ICheckoutReservation {
  id: string;
  operationId: string;
  productId: string;
  reservationVersion: number;
  quantity: number;
  status: CheckoutReservationStatus;
  transitionIds: string[];
  createdAt: Date;
  updatedAt: Date;
  releasedAt?: Date;
  completedAt?: Date;
}

const checkoutReservationSchema = new Schema<ICheckoutReservation>(
  {
    operationId: { type: String, required: true, trim: true },
    productId: { type: String, ref: "Product", required: true, trim: true },
    reservationVersion: { type: Number, required: true, min: 1 },
    quantity: { type: Number, required: true, min: 1 },
    status: {
      type: String,
      required: true,
      enum: CHECKOUT_RESERVATION_STATUSES,
      default: "pending",
    },
    transitionIds: { type: [String], required: true, default: [] },
    releasedAt: { type: Date },
    completedAt: { type: Date },
  },
  { timestamps: true, toJSON: toJSONOptions, collection: "checkout_reservations" },
);

checkoutReservationSchema.index(
  { operationId: 1, productId: 1, reservationVersion: 1 },
  { unique: true },
);
checkoutReservationSchema.index(
  { operationId: 1, productId: 1 },
  { unique: true, partialFilterExpression: { status: { $in: ["pending", "reserved"] } } },
);
checkoutReservationSchema.index({ operationId: 1, productId: 1, createdAt: -1 });

export const CheckoutReservationModel = model<ICheckoutReservation>(
  "CheckoutReservation",
  checkoutReservationSchema,
);
