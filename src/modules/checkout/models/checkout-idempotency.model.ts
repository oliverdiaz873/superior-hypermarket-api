import { Schema, model, Types } from "mongoose";
import { toJSONOptions } from "../../../shared/utils/mongo";

export const CHECKOUT_IDEMPOTENCY_STATUSES = ["pending", "completed", "failed"] as const;
export type CheckoutIdempotencyStatus = (typeof CHECKOUT_IDEMPOTENCY_STATUSES)[number];

export interface ICheckoutIdempotency {
  id: string;
  userId: Types.ObjectId;
  idempotencyKey: string;
  operationId: string;
  status: CheckoutIdempotencyStatus;
  orderId?: string;
  failureCode?: string;
  createdAt: Date;
  updatedAt: Date;
}

const checkoutIdempotencySchema = new Schema<ICheckoutIdempotency>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    idempotencyKey: { type: String, required: true, trim: true },
    operationId: { type: String, required: true, trim: true },
    status: {
      type: String,
      required: true,
      enum: CHECKOUT_IDEMPOTENCY_STATUSES,
      default: "pending",
    },
    orderId: { type: String, ref: "Order" },
    failureCode: { type: String, trim: true },
  },
  { timestamps: true, toJSON: toJSONOptions, collection: "checkout_idempotency" },
);

checkoutIdempotencySchema.index({ userId: 1, idempotencyKey: 1 }, { unique: true });
checkoutIdempotencySchema.index({ operationId: 1 });

export const CheckoutIdempotencyModel = model<ICheckoutIdempotency>(
  "CheckoutIdempotency",
  checkoutIdempotencySchema,
);
