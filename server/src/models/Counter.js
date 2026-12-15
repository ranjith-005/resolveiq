import mongoose from "mongoose";

// One document per named sequence, e.g. { _id: "ticket", seq: 7 }.
const counterSchema = new mongoose.Schema(
  {
    _id: { type: String, required: true },
    seq: { type: Number, default: 0 },
  },
  { versionKey: false }
);

export const Counter = mongoose.model("Counter", counterSchema);

// Atomically increments and returns the next value. The $inc runs on the database
// server as a single operation, so concurrent callers always get different numbers.
export async function getNextSequence(name) {
  const counter = await Counter.findOneAndUpdate(
    { _id: name },
    { $inc: { seq: 1 } },
    { upsert: true, returnDocument: "after" }
  );
  return counter.seq;
}
