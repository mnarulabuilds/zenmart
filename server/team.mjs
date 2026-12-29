import { check, RequestError } from "./errors.mjs";
import { normalize, validEmail, secret, digest } from "./identity.mjs";

export async function team(tx, shop, user, patch) {
  if (patch) {
    const email = normalize(patch.email);
    const role = patch.role;
    check(validEmail(email), "Provide a valid email.");
    const audit = () => tx.query("INSERT INTO access_history(shop_id,actor,target_email,operation) VALUES ($1,$2,$3,$4)",
      [shop,user,email,role]);
    if (role === "invite") {
      const known = await tx.query("SELECT id FROM accounts WHERE email=$1", [email]);
      check(!known.rows.length, "Use Add staff for an existing account.", 409);
      const code = secret();
      await tx.query(`INSERT INTO invitations(shop_id,email,digest,creator) VALUES ($1,$2,$3,$4)
        ON CONFLICT(shop_id,email) DO UPDATE SET digest=excluded.digest,creator=excluded.creator,expires_at=excluded.expires_at`,
        [shop,email,digest(code),user]);
      await audit();
      return { code };
    }
    if (role === "revoke") {
      await tx.query("DELETE FROM invitations WHERE shop_id=$1 AND email=$2", [shop,email]);
      await audit();
      return { revoked: true };
    }
    if (!["owner", "catalog", "staff", "fulfillment", "support", "remove"].includes(role)) throw new RequestError(400);
    const { rows: [account] } = await tx.query("SELECT id FROM accounts WHERE email=$1", [email]);
    if (!account) throw new RequestError(404);
    if (account.id === user) throw new RequestError(403);
    const params = [shop, account.id];
    if (role === "remove") {
      await tx.query("DELETE FROM memberships WHERE shop_id=$1 AND account_id=$2", params);
    } else if (patch.add === true && role === "staff") {
      const added = await tx.query("INSERT INTO memberships VALUES ($1,$2,'staff') ON CONFLICT DO NOTHING RETURNING role", params);
      if (!added.rows.length) throw new RequestError(409);
    } else {
      const changed = await tx.query("UPDATE memberships SET role=$3 WHERE shop_id=$1 AND account_id=$2 RETURNING role", [...params, role]);
      if (!changed.rows.length) throw new RequestError(404);
      if (role !== "owner") await tx.query("DELETE FROM shop_drafts WHERE shop_id=$1 AND account_id=$2", params);
    }
    if (role !== "owner") await tx.query("DELETE FROM invitations WHERE shop_id=$1 AND creator=$2", params);
    await audit();
  }
  return (await tx.query(`SELECT email,role,account_id=$2 AS self FROM memberships JOIN accounts ON account_id=id
    WHERE shop_id=$1 ORDER BY email`, [shop, user])).rows;
}
