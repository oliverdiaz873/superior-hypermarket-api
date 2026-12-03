import { CheckoutOperationModel } from "../../../src/modules/checkout/models/checkout-operation.model";
import { CheckoutReservationModel } from "../../../src/modules/checkout/models/checkout-reservation.model";
import { CheckoutIdempotencyModel } from "../../../src/modules/checkout/models/checkout-idempotency.model";
import { InventoryTransitionModel } from "../../../src/modules/inventory/models/inventory-transition.model";
import { OrderModel } from "../../../src/modules/orders/models/order.model";
import { InventoryMovementModel } from "../../../src/modules/inventory-movements/models/inventory-movement.model";

describe("checkout persistence models", () => {
  const userId = "64b0000000000000000000e1";

  it("valida fases y estados de las nuevas estructuras", () => {
    expect(
      new CheckoutOperationModel({
        userId,
        operationId: "op-1",
        idempotencyKey: "key-1",
      }).validateSync(),
    ).toBeUndefined();
    expect(
      new CheckoutReservationModel({
        operationId: "op-1",
        productId: "p-1",
        reservationVersion: 1,
        quantity: 2,
      }).validateSync(),
    ).toBeUndefined();
    expect(
      new CheckoutIdempotencyModel({
        userId,
        idempotencyKey: "key-1",
        operationId: "op-1",
      }).validateSync(),
    ).toBeUndefined();
    expect(
      new InventoryTransitionModel({
        transitionId: "tr-1",
        operationId: "op-1",
        productId: "p-1",
        type: "reserve",
        quantity: 2,
      }).validateSync(),
    ).toBeUndefined();
  });

  it("rechaza estados y tipos no definidos", () => {
    expect(
      new CheckoutOperationModel({
        userId,
        operationId: "op-1",
        idempotencyKey: "key-1",
        phase: "unknown",
      }).validateSync()?.errors.phase,
    ).toBeDefined();
    expect(
      new CheckoutReservationModel({
        operationId: "op-1",
        productId: "p-1",
        reservationVersion: 1,
        quantity: 1,
        status: "unknown",
      }).validateSync()?.errors.status,
    ).toBeDefined();
    expect(
      new InventoryTransitionModel({
        transitionId: "tr-1",
        operationId: "op-1",
        productId: "p-1",
        type: "unknown",
        quantity: 1,
      }).validateSync()?.errors.type,
    ).toBeDefined();
  });

  it("declara unicidad histórica y de reservas activas", () => {
    const indexes = CheckoutReservationModel.schema.indexes();
    expect(indexes).toEqual(
      expect.arrayContaining([
        [{ operationId: 1, productId: 1, reservationVersion: 1 }, { unique: true }],
        [
          { operationId: 1, productId: 1 },
          { unique: true, partialFilterExpression: { status: { $in: ["pending", "reserved"] } } },
        ],
      ]),
    );
  });

  it("mantiene compatibilidad con documentos históricos", () => {
    expect(
      new OrderModel({ userId, items: [], totalItems: 0, subtotal: 0 }).validateSync(),
    ).toBeUndefined();
    expect(
      new InventoryMovementModel({
        inventoryId: "i-1",
        productId: "p-1",
        type: "increase",
        quantity: 1,
        previousStock: 0,
        newStock: 1,
        previousReservedStock: 0,
        newReservedStock: 0,
        reason: "initial_stock",
      }).validateSync(),
    ).toBeUndefined();
  });
});
