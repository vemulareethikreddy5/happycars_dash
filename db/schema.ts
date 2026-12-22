import {
  integer,
  primaryKey,
  sqliteTable,
  text,
} from "drizzle-orm/sqlite-core";

export const workspaces = sqliteTable("fleet_spaces", {
  id: text("id").primaryKey(),
  revision: integer("revision").notNull(),
});
export const records = sqliteTable(
  "fleet_records",
  {
    space: text("space").notNull(),
    kind: text("kind").notNull(),
    id: text("id").notNull(),
    data: text("data").notNull(),
  },
  (table) => [primaryKey({ columns: [table.space, table.kind, table.id] })],
);
export const commands = sqliteTable(
  "fleet_commands",
  {
    space: text("space").notNull(),
    token: text("token").notNull(),
    result: text("result").notNull(),
    at: text("at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.space, table.token] })],
);
export const staff = sqliteTable("fleet_staff", {
  email: text("email").primaryKey(),
  userId: text("user_id").unique(),
  name: text("name").notNull(),
  role: text("role").notNull(),
});

// Private, short-lived transfer state. Only completed videos are attached to fleet records.
export const videoUploads = sqliteTable(
  "fleet_video_uploads",
  {
    space: text("space").notNull(),
    token: text("token").notNull(),
    uploadId: text("upload_id").notNull(),
    manifest: text("manifest").notNull(),
    parts: text("parts").notNull(),
    started: integer("started").notNull(),
  },
  (table) => [primaryKey({ columns: [table.space, table.token] })],
);
