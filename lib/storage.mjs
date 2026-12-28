import {commandKey as keyFor} from "./receipts.mjs";
import {canonical,digest} from "./fingerprint.mjs";
import { initialState } from "./seed.mjs";
import { KINDS } from "./fleet.mjs";
import { apply, FleetError } from "./commands.mjs";
import { mongoReadState, mongoCommitCommand } from "./db-mongo-client.mjs";

function rowsOf(state) {
  return KINDS.flatMap((kind) =>
    state[kind].map((r) => ({ kind, id: r.id, data: JSON.stringify(r) })),
  );
}
export async function readState(db, space) {
  if (db?.isMongo) return mongoReadState(db, space);
  if (space !== "live")
    throw new FleetError("Unknown workspace.");
  const read = () =>
    db.batch([
      db.prepare("SELECT revision FROM fleet_spaces WHERE id=?").bind(space),
      db
        .prepare(
          "SELECT kind,data FROM fleet_records WHERE space=? ORDER BY rowid",
        )
        .bind(space),
    ]);
  let [version, records] = await read();
  if (!version.results.length) {
    const rows = rowsOf(initialState(space));
    await db.batch([
      db
        .prepare(
          "INSERT OR IGNORE INTO fleet_records(space,kind,id,data) SELECT ?1,json_extract(value,'$.kind'),json_extract(value,'$.id'),json_extract(value,'$.data') FROM json_each(?2) WHERE NOT EXISTS (SELECT 1 FROM fleet_spaces WHERE id=?1)",
        )
        .bind(space, JSON.stringify(rows)),
      db
        .prepare("INSERT OR IGNORE INTO fleet_spaces(id,revision) VALUES(?,1)")
        .bind(space),
    ]);
    [version, records] = await read();
  }
  const state = Object.fromEntries(KINDS.map((k) => [k, []]));
  records.results.forEach((r) => {
    if (state[r.kind]) state[r.kind].push(JSON.parse(r.data));
  });
  return { state, revision: version.results[0].revision, space };
}
export async function commitCommand(db, space, op, payload, user, token) {
  const commandKey = keyFor(space,user,token);
  if (db?.isMongo) return mongoCommitCommand(db, space, op, payload, user, commandKey);
  const fingerprint = await digest(JSON.stringify(canonical([op,payload])));
  const readDuplicate = () => db.prepare("SELECT result FROM fleet_commands WHERE space=? AND token=?").bind(space,commandKey).first();
  async function replay(row) {
    const {fingerprint:original,...result}=JSON.parse(row.result);
    if(result.discarded)throw new FleetError("This pending request was discarded. Start a new change.",409);
    if(result.operation!==op || (original && original!==fingerprint))throw new FleetError("This reference belongs to a different change.",409);
    return {...(await readState(db,space)),result};
  }
  for(let attempt=0;attempt<4;attempt++) {
    const snap=await readState(db,space);
    const duplicate=await readDuplicate();
    if(duplicate)return replay(duplicate);
    const before = new Map(
      rowsOf(snap.state).map((row) => [row.kind + "/" + row.id, row.data]),
    );
    const result = {
      ...apply(snap.state, op, payload, user, space),
      operation: op,
      by: user.name,
    };
    const changes = rowsOf(snap.state).filter(
      (row) => before.get(row.kind + "/" + row.id) !== row.data,
    );
    // The snapshot version guards every write in this atomic D1 batch. A competing
    // reservation must re-run all availability checks against the winner's state.
    const query =
      "INSERT INTO fleet_records(space,kind,id,data) SELECT ?1,json_extract(value,'$.kind'),json_extract(value,'$.id'),json_extract(value,'$.data') FROM json_each(?2) WHERE (SELECT revision FROM fleet_spaces WHERE id=?1)=?3 ON CONFLICT(space,kind,id) DO UPDATE SET data=excluded.data";
    let batch;
    try { batch = await db.batch([
      db.prepare(query).bind(space, JSON.stringify(changes), snap.revision),
      db
        .prepare(
          "INSERT INTO fleet_commands(space,token,result,at) SELECT ?1,?2,?3,?4 WHERE (SELECT revision FROM fleet_spaces WHERE id=?1)=?5",
        )
        .bind(
          space,
          commandKey,
          JSON.stringify({...result,fingerprint}),
          new Date().toISOString(),
          snap.revision,
        ),
      db
        .prepare(
          "UPDATE fleet_spaces SET revision=revision+1 WHERE id=? AND revision=? RETURNING revision",
        )
        .bind(space, snap.revision),
    ]);
    } catch(error) {
      const concurrent=await readDuplicate();
      if(concurrent)return replay(concurrent);
      throw error;
    }
    if (batch[2].results?.length)
      return { ...snap, revision: batch[2].results[0].revision, result };
  }
  throw new FleetError(
    "The desk changed while saving. Refresh and try again.",
    409,
  );
}
