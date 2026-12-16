import mongoose from "mongoose";
import { PAYMENT_METHODS, PAYMENT_STATUSES, DELIVERY_STATUSES, values } from "../utils/constants.js";

// A customer's order, as the store's order system knows it. ResolveIQ does not take orders; this
// is the copy support agents see inside a ticket, kept up to date by order events
// (POST /api/v1/inbound/order-events) from the order system / courier.
const itemSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 200 },
    quantity: { type: Number, required: true, min: 1 },
    price: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

// One entry per delivery status update, oldest first.
const trackingEventSchema = new mongoose.Schema(
  {
    status: { type: String, enum: values(DELIVERY_STATUSES), required: true },
    location: { type: String, trim: true, maxlength: 200 },
    note: { type: String, trim: true, maxlength: 500 },
    at: { type: Date, required: true },
  },
  { _id: false }
);

const orderSchema = new mongoose.Schema(
  {
    orderNumber: {
      type: String,
      required: [true, "Order number is required"],
      unique: true,
      uppercase: true,
      trim: true,
      match: [/^ORD-\d+$/, "Order number must look like ORD-1234"],
    },
    customerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: [true, "Customer is required"],
    },
    items: { type: [itemSchema], default: [] },
    totalAmount: { type: Number, required: true, min: 0 },
    currency: { type: String, default: "INR", uppercase: true, trim: true },
    paymentMethod: { type: String, enum: values(PAYMENT_METHODS), required: true },
    paymentStatus: { type: String, enum: values(PAYMENT_STATUSES), default: PAYMENT_STATUSES.PENDING },
    // Bank / gateway reference (UPI RRN, card transaction id). Agents need it for payment disputes.
    paymentReference: { type: String, trim: true, maxlength: 100 },
    deliveryStatus: { type: String, enum: values(DELIVERY_STATUSES), default: DELIVERY_STATUSES.PROCESSING },
    courier: { type: String, trim: true, maxlength: 100 },
    trackingNumber: { type: String, trim: true, maxlength: 100 },
    expectedDeliveryAt: { type: Date },
    trackingEvents: { type: [trackingEventSchema], default: [] },
  },
  { timestamps: true }
);

orderSchema.index({ customerId: 1, createdAt: -1 });

export const Order = mongoose.model("Order", orderSchema);
