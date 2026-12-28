import { createMongoHandle } from "../lib/db-mongo.mjs";

export function getDb() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error(
      "MONGODB_URI is unavailable. Set MONGODB_URI (and optionally MONGODB_DB) in your environment.",
    );
  }
  return createMongoHandle(uri, process.env.MONGODB_DB || "happycars");
}
