import { Schema, model } from "mongoose";
import { toJSONOptions } from "../../../shared/utils/mongo";
import {
  INVENTORY_MOVEMENT_TYPES,
  type InventoryMovementType,
} from "../../inventory/constants/inventory-movement-types";
import {
  INVENTORY_ADJUSTMENT_REASONS,
  type AdjustmentReason,
} from "../../inventory/constants/inventory-adjustment-reasons";

export interface IInventoryMovement {
  id: string;
  inventoryId: string;
  productId: string;
  orderId?: string;
  operationId?: string;
  transitionId?: string;
  type: InventoryMovementType;
  quantity: number;
  previousStock: number;
  newStock: number;
  previousReservedStock: number;
  newReservedStock: number;
  reason: AdjustmentReason;
  createdBy?: string;
  createdAt: Date;
}

const inventoryMovementSchema = new Schema<IInventoryMovement>(
  {
    inventoryId: { type: String, ref: "Inventory", required: true },
    productId: { type: String, ref: "Product", required: true },
    orderId: { type: String, ref: "Order" },
    operationId: { type: String, trim: true },
    transitionId: { type: String, trim: true },
    type: { type: String, required: true, enum: INVENTORY_MOVEMENT_TYPES },
    quantity: { type: Number, required: true, min: 0 },
    previousStock: { type: Number, required: true, min: 0 },
    newStock: { type: Number, required: true, min: 0 },
    previousReservedStock: { type: Number, required: true, min: 0, default: 0 },
    newReservedStock: { type: Number, required: true, min: 0, default: 0 },
    reason: { type: String, required: true, enum: INVENTORY_ADJUSTMENT_REASONS },
    createdBy: { type: String, trim: true },
  },
  { timestamps: true, toJSON: toJSONOptions, collection: "inventory_movements" }
);

inventoryMovementSchema.index({ inventoryId: 1, createdAt: -1 });
inventoryMovementSchema.index({ productId: 1, createdAt: -1 });
inventoryMovementSchema.index({ type: 1 });
inventoryMovementSchema.index({ orderId: 1, createdAt: -1 });
inventoryMovementSchema.index({ operationId: 1, createdAt: -1 });
inventoryMovementSchema.index({ transitionId: 1 }, { unique: true, partialFilterExpression: { transitionId: { $type: "string" } } });

export const InventoryMovementModel = model<IInventoryMovement>(
  "InventoryMovement",
  inventoryMovementSchema
);
