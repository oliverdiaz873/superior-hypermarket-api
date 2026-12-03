import { Schema, model } from "mongoose";
import { toJSONOptions } from "../../../shared/utils/mongo";

export const INVENTORY_TRANSITION_TYPES = ["reserve", "release", "complete_sale"] as const;
export type InventoryTransitionType = (typeof INVENTORY_TRANSITION_TYPES)[number];
export const INVENTORY_TRANSITION_STATUSES = [
  "pending",
  "applying",
  "applied",
  "manual_intervention",
] as const;
export type InventoryTransitionStatus = (typeof INVENTORY_TRANSITION_STATUSES)[number];

export interface IInventoryTransition {
  id: string;
  transitionId: string;
  operationId: string;
  reservationId?: string;
  productId: string;
  type: InventoryTransitionType;
  status: InventoryTransitionStatus;
  quantity: number;
  attempt: number;
  ownerId?: string;
  fencingToken?: number;
  lastError?: string;
  createdAt: Date;
  updatedAt: Date;
  appliedAt?: Date;
}

const inventoryTransitionSchema = new Schema<IInventoryTransition>(
  {
    transitionId: { type: String, required: true, trim: true },
    operationId: { type: String, required: true, trim: true },
    reservationId: { type: String, ref: "CheckoutReservation" },
    productId: { type: String, ref: "Product", required: true, trim: true },
    type: { type: String, required: true, enum: INVENTORY_TRANSITION_TYPES },
    status: {
      type: String,
      required: true,
      enum: INVENTORY_TRANSITION_STATUSES,
      default: "pending",
    },
    quantity: { type: Number, required: true, min: 1 },
    attempt: { type: Number, required: true, min: 0, default: 0 },
    ownerId: { type: String, trim: true },
    fencingToken: { type: Number, min: 0 },
    lastError: { type: String, trim: true },
    appliedAt: { type: Date },
  },
  { timestamps: true, toJSON: toJSONOptions, collection: "inventory_transitions" },
);

inventoryTransitionSchema.index({ transitionId: 1 }, { unique: true });
inventoryTransitionSchema.index({ operationId: 1, createdAt: -1 });
inventoryTransitionSchema.index({ productId: 1, status: 1, updatedAt: 1 });
inventoryTransitionSchema.index({ status: 1, updatedAt: 1 });

export const InventoryTransitionModel = model<IInventoryTransition>(
  "InventoryTransition",
  inventoryTransitionSchema,
);
