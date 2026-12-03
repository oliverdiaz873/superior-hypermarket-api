import { Schema, model, Types } from "mongoose";
import { toJSONOptions } from "../../../shared/utils/mongo";

export const CHECKOUT_OPERATION_PHASES = [
  "pending",
  "reserving",
  "reserved",
  "ordering",
  "completed",
  "failed",
  "recovering",
  "manual_intervention",
  "cancelled",
] as const;

export type CheckoutOperationPhase = (typeof CHECKOUT_OPERATION_PHASES)[number];

export interface ICheckoutOperation {
  id: string;
  userId: Types.ObjectId;
  operationId: string;
  idempotencyKey: string;
  phase: CheckoutOperationPhase;
  orderId?: string;
  failureCode?: string;
  failureMessage?: string;
  recoveryRequired?: boolean;
  createdAt: Date;
  updatedAt: Date;
  completedAt?: Date;
}

const checkoutOperationSchema = new Schema<ICheckoutOperation>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    operationId: { type: String, required: true, trim: true },
    idempotencyKey: { type: String, required: true, trim: true },
    phase: { type: String, required: true, enum: CHECKOUT_OPERATION_PHASES, default: "pending" },
    orderId: { type: String, ref: "Order" },
    failureCode: { type: String, trim: true },
    failureMessage: { type: String, trim: true },
    recoveryRequired: { type: Boolean, default: false },
    completedAt: { type: Date },
  },
  { timestamps: true, toJSON: toJSONOptions, collection: "checkout_operations" },
);

checkoutOperationSchema.index({ operationId: 1 }, { unique: true });
checkoutOperationSchema.index({ userId: 1, createdAt: -1 });
checkoutOperationSchema.index({ phase: 1, updatedAt: 1 });

export const CheckoutOperationModel = model<ICheckoutOperation>(
  "CheckoutOperation",
  checkoutOperationSchema,
);
