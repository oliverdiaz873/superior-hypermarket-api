import { Types } from "mongoose";
import { CheckoutOperationModel } from "../../../src/modules/checkout/models/checkout-operation.model";
import { CheckoutReservationModel } from "../../../src/modules/checkout/models/checkout-reservation.model";
import { CheckoutIdempotencyModel } from "../../../src/modules/checkout/models/checkout-idempotency.model";
import { InventoryTransitionModel } from "../../../src/modules/inventory/models/inventory-transition.model";
import { InventoryMovementModel } from "../../../src/modules/inventory-movements/models/inventory-movement.model";
import { OrderModel } from "../../../src/modules/orders/models/order.model";

const userId = new Types.ObjectId();
const orderData = (operationId?: string) => ({
  userId,
  ...(operationId === undefined ? {} : { operationId }),
  items: [],
  totalItems: 0,
  subtotal: 0,
});

const expectDuplicate = async (operation: Promise<unknown>) => {
  await expect(operation).rejects.toMatchObject({ code: 11000 });
};

describe("checkout persistence indexes (MongoDB temporal)", () => {
  beforeAll(async () => {
    await Promise.all([
      CheckoutOperationModel.init(),
      CheckoutReservationModel.init(),
      CheckoutIdempotencyModel.init(),
      InventoryTransitionModel.init(),
      InventoryMovementModel.init(),
      OrderModel.init(),
    ]);
  });

  it("rechaza operationId duplicado en CheckoutOperation", async () => {
    await CheckoutOperationModel.create({
      userId,
      operationId: "op-duplicate",
      idempotencyKey: "key-1",
    });
    await expectDuplicate(
      CheckoutOperationModel.create({
        userId,
        operationId: "op-duplicate",
        idempotencyKey: "key-2",
      }),
    );
  });

  it("rechaza userId e idempotencyKey duplicados", async () => {
    await CheckoutIdempotencyModel.create({
      userId,
      idempotencyKey: "key-duplicate",
      operationId: "op-1",
    });
    await expectDuplicate(
      CheckoutIdempotencyModel.create({
        userId,
        idempotencyKey: "key-duplicate",
        operationId: "op-2",
      }),
    );
  });

  it("rechaza la misma versión y dos reservas activas, pero permite versiones históricas", async () => {
    await CheckoutReservationModel.create({
      operationId: "op-r",
      productId: "p-1",
      reservationVersion: 1,
      quantity: 1,
      status: "reserved",
    });
    await CheckoutReservationModel.updateOne(
      { operationId: "op-r", productId: "p-1", reservationVersion: 1 },
      { $set: { status: "released" } },
    );

    await CheckoutReservationModel.create({
      operationId: "op-r",
      productId: "p-1",
      reservationVersion: 2,
      quantity: 1,
      status: "reserved",
    });
    await CheckoutReservationModel.updateOne(
      { operationId: "op-r", productId: "p-1", reservationVersion: 2 },
      { $set: { status: "completed" } },
    );

    await CheckoutReservationModel.create({
      operationId: "op-r",
      productId: "p-1",
      reservationVersion: 3,
      quantity: 1,
      status: "reserved",
    });
    await expectDuplicate(
      CheckoutReservationModel.create({
        operationId: "op-r",
        productId: "p-1",
        reservationVersion: 4,
        quantity: 1,
        status: "pending",
      }),
    );

    const history = await CheckoutReservationModel.find({ operationId: "op-r", productId: "p-1" })
      .sort({ reservationVersion: 1 })
      .lean();
    expect(
      history.map((reservation) => [reservation.reservationVersion, reservation.status]),
    ).toEqual([
      [1, "released"],
      [2, "completed"],
      [3, "reserved"],
    ]);
  });

  it("rechaza transitionId duplicado y acepta movimiento histórico sin transitionId", async () => {
    const movement = {
      inventoryId: "i-1",
      productId: "p-1",
      type: "reserve",
      quantity: 1,
      previousStock: 10,
      newStock: 10,
      previousReservedStock: 0,
      newReservedStock: 1,
      reason: "order_reserved",
      transitionId: "tr-1",
    } as const;
    await InventoryMovementModel.create(movement);
    await expectDuplicate(InventoryMovementModel.create(movement));
    await expect(
      InventoryMovementModel.create({ ...movement, transitionId: undefined }),
    ).resolves.toBeDefined();
  });

  it("rechaza transitionId duplicado en InventoryTransition", async () => {
    const transition = {
      transitionId: "tr-duplicate",
      operationId: "op-t",
      productId: "p-1",
      type: "reserve",
      quantity: 1,
    } as const;
    await InventoryTransitionModel.create(transition);
    await expectDuplicate(InventoryTransitionModel.create(transition));
  });

  it("aplica unicidad de operationId en Order y conserva pedidos sin ese campo", async () => {
    await OrderModel.create(orderData("order-op-1"));
    await expectDuplicate(OrderModel.create(orderData("order-op-1")));
    await expect(OrderModel.create(orderData())).resolves.toBeDefined();
    await expect(OrderModel.create(orderData())).resolves.toBeDefined();
  });

  it("rechaza operationId vacío cuando se proporciona", async () => {
    await expect(OrderModel.create(orderData("   "))).rejects.toMatchObject({
      name: "ValidationError",
    });
  });
});
