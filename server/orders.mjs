import { randomUUID } from "node:crypto";
import { check, RequestError } from "./errors.mjs";
import { digest } from "./identity.mjs";
import { contact, inventory, one, quote, rules, shopper, value } from "./checkout.mjs";
import { hosted, paymentStatus, shippingEnabled, stripeEnabled, stripeRefund, tracking } from "./providers.mjs";
import { report } from "./reports.mjs";

const now=()=>new Date().toISOString();
const operators=["owner","support","fulfillment"];
const uuid = id => typeof id==="string" && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id);

function view(order) {
  const { gateway, intent, ...data }=order;
  return { ...data, carrierSync:shippingEnabled(order.shop), paymentUrl:order.status==="Awaiting payment" ? gateway?.url : undefined };
}
async function record(tx,o,actor,action) {
  o.version++;
  o.timeline.push({at:now(),action});
  await tx.query("UPDATE orders SET data=$1 WHERE shop_id=$2 AND id=$3",[JSON.stringify(o),o.shop,o.id]);
  await tx.query("INSERT INTO order_activity(shop_id,order_id,version,actor,action) VALUES($1,$2,$3,$4,$5)",
    [o.shop,o.id,o.version,actor,action]);
  return view(o);
}

async function place(tx,store,user,body) {
  const { attempt,confirmation }=body;
  check(uuid(attempt),"Invalid checkout attempt.");
  const fingerprint=digest(JSON.stringify([confirmation,body.method,body.payment,body.items,body.customer,body.coupon]));
  const existing=await one(tx,"SELECT data,fingerprint FROM orders WHERE shop_id=$1 AND buyer=$2 AND attempt=$3",
    [store.id,user.buyer,attempt]);
  if (existing) {
    check(existing.fingerprint===fingerprint,"This checkout attempt already created a different order.",409);
    return view(existing.data);
  }
  const { count } = await one(tx,`SELECT count(*)::int AS count FROM orders WHERE shop_id=$1 AND buyer=$2
    AND data->>'status'='Awaiting payment' AND created_at>now()-interval '45 minutes'`,[store.id,user.buyer]);
  check(count < 5,"Finish or cancel your previous pending payments first.",429);
  const q=await quote(tx,store,body,user);
  check(confirmation===q.confirmation,"Prices, stock or checkout terms changed. Review the new total.",409);
  const id=randomUUID();
  const cod=q.payment==="cod";
  const o={ ...q,id,number:"ZM-"+id.slice(0,8).toUpperCase()+id.slice(-6).toUpperCase(),created:now(),
    version:0,paid:0,refunded:0,credits:[],parcels:[],timeline:[],status:cod?"Confirmed":"Awaiting payment",
    expires:cod?null:new Date(Date.now()+45*60000).toISOString() };
  await inventory(tx,o,o.lines,-1,"Reserved");
  await tx.query("INSERT INTO orders(shop_id,id,buyer,attempt,fingerprint,data) VALUES($1,$2,$3,$4,$5,$6)",
    [store.id,id,user.buyer,attempt,fingerprint,JSON.stringify(o)]);
  if (body.saveAddress && user.id && q.method==="delivery") await tx.query("UPDATE shoppers SET address=$1 WHERE shop_id=$2 AND id=$3",
    [JSON.stringify(q.customer),store.id,user.id]);
  return record(tx,o,user.buyer,cod?"Order confirmed · payment due on receipt":"Stock reserved · awaiting payment");
}

function confirm(o) {
  o.paid=o.total;
  o.status="Confirmed";
  o.expires=null;
}
function verifySession(o,session) {
  check(session.id===o.gateway?.session && session.metadata?.order===o.id && session.metadata?.shop===o.shop &&
    session.amount_total===o.total && session.currency===o.currency.toLowerCase() && !session.livemode,
    "Payment details do not match.",409);
  if (session.payment_status==="paid") {
    check(typeof session.payment_intent==="string","Missing payment intent.",409);
    o.intent=session.payment_intent;
    confirm(o);
    return true;
  }
  return false;
}

async function release(tx,o,status) {
  await inventory(tx,o,o.lines,1,status);
  o.status=status;
  o.expires=null;
}
async function expire(tx,o) {
  if (o.status!=="Awaiting payment" || Date.parse(o.expires)>Date.now()) return false;
  if (o.gateway) {
    const session=await paymentStatus(o,true);
    if (verifySession(o,session)) {
      await record(tx,o,"system","Payment reconciled · confirmed");
      return true;
    }
    if (session.status!=="expired") return false;
  }
  await release(tx,o,"Expired");
  await record(tx,o,"system","Payment window expired · stock released");
  return true;
}
export async function expireOrders(db) {
  const due=await db.query(`SELECT shop_id,id FROM orders WHERE data->>'status'='Awaiting payment'
    AND (data->>'expires')::timestamptz<=now() ORDER BY created_at LIMIT 100`);
  for (const row of due.rows) {
    try {
      await db.transaction(async tx=>{
        await one(tx,"SELECT id FROM shops WHERE id=$1 FOR UPDATE",[row.shop_id]);
        const order=await one(tx,"SELECT data FROM orders WHERE shop_id=$1 AND id=$2",[row.shop_id,row.id]);
        await expire(tx,order.data);
      });
    } catch { console.error("Order reconciliation pending",row.id); }
  }
}

export async function paymentEvent(db,shop,event) {
  if (!["checkout.session.completed","checkout.session.async_payment_succeeded","checkout.session.expired"].includes(event.type)) return;
  const session=event.data.object;
  const id=session.metadata?.order;
  if (!uuid(id) || session.metadata.shop!==shop) return;
  await db.transaction(async tx=>{
    await one(tx,"SELECT id FROM shops WHERE id=$1 FOR UPDATE",[shop]);
    const row=await one(tx,"SELECT data FROM orders WHERE shop_id=$1 AND id=$2",[shop,id]);
    check(row && row.data.payment==="stripe","Unknown order.",404);
    const first=await one(tx,"INSERT INTO payment_events VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING event_id",[shop,event.id,id]);
    if (!first || row.data.status!=="Awaiting payment") return;
    if (verifySession(row.data,session)) await record(tx,row.data,"stripe","Payment received · confirmed");
    else if (session.status==="expired") {
      await release(tx,row.data,"Expired");
      await record(tx,row.data,"stripe","Checkout expired · stock released");
    }
  });
}

async function refund(o,amount,reason,reference) {
  check(Number.isSafeInteger(amount) && amount>0 && amount<=o.paid-o.refunded,"Refund exceeds remaining payment.");
  const ref=o.payment==="stripe" ? await stripeRefund(o,amount) :
    o.payment==="cod" ? value(reference,"manual refund reference") : "Simulation";
  o.refunded+=amount;
  o.credits.push({number:o.number+"-CN"+(o.credits.length+1),at:now(),amount,reason,reference:ref});
}

function fulfilled(o) {
  if (o.payment==="cod" && !o.paid) o.paid=o.total;
  o.status="Delivered";
  o.delivered=now();
}

function ship(o,body) {
  const carrier=value(body.carrier,"carrier",60),code=value(body.code,"tracking number",100);
  check(/^[\w -]+$/.test(carrier) && /^[\w-]+$/.test(code),"Check carrier and tracking number.");
  check(!o.parcels.some(p=>p.code===code),"Tracking number already used.");
  const remaining=o.lines.filter(l=>!o.parcels.some(p=>p.skus.includes(l.sku)));
  const skus=body.skus ?? remaining.map(l=>l.sku);
  check(Array.isArray(skus) && skus.length && new Set(skus).size===skus.length &&
    skus.every(s=>remaining.some(l=>l.sku===s)),"Choose unshipped order lines.");
  o.parcels.push({carrier,code,skus,status:"In transit",at:now()});
  o.status=remaining.length===skus.length?"Shipped":"Partially shipped";
}

async function change(tx,o,b,actor,role,origin) {
  const { action }=b;
  const buyer=!role;
  const owner=role==="owner";
  const fulfillment=owner || role==="fulfillment";
  const pending=o.status==="Awaiting payment";
  const submitted=["Confirmed","Processing","Packed","Ready for pickup"].includes(o.status);
  const allowed=(yes)=>check(yes,"Action unavailable for this role or order state.",409);
  if (await expire(tx,o)) return view(o);
  check(o.version===b.version,"Order changed. Refresh and try again.",409);
  let note;
  switch(action) {
    case "simulate":
      allowed(buyer && pending && o.payment==="test" && process.env.NODE_ENV!=="production");
      if (b.success===true) { confirm(o); note="Test payment approved · confirmed"; }
      else note="Test payment declined · retry available";
      break;
    case "pay":
      allowed(buyer && pending && o.payment==="stripe");
      if (o.gateway) return view(o);
      check(Date.parse(o.expires)-Date.now()>31*60000,"Payment link window closed. Cancel and start again.",409);
      o.gateway=await hosted(o,origin);
      note="Secure payment link created";
      break;
    case "reconcile": {
      allowed((buyer || owner) && pending && o.gateway);
      const session=await paymentStatus(o);
      if (verifySession(o,session)) note="Payment verified · confirmed";
      else if (session.status==="expired") { await release(tx,o,"Expired"); note="Payment expired"; }
      else return view(o);
      break;
    }
    case "cancel":
      allowed((buyer || owner || role==="support") && (pending || submitted) && !o.exchange);
      if (pending && o.gateway) {
        const session=await paymentStatus(o,true);
        if (verifySession(o,session)) return record(tx,o,actor,"Payment received · review cancellation");
        allowed(session.status==="expired");
      }
      if (o.paid>o.refunded) await refund(o,o.paid-o.refunded,"Cancellation",b.reference);
      await release(tx,o,"Cancelled");
      note="Order cancelled · stock released";
      break;
    case "process":
      allowed(fulfillment && o.status==="Confirmed");
      o.status="Processing"; note="Preparing your order"; break;
    case "pack":
      allowed(fulfillment && o.status==="Processing");
      o.status=o.method==="delivery"?"Packed":"Ready for pickup"; note=o.status; break;
    case "collect":
      allowed(fulfillment && o.status==="Ready for pickup");
      fulfilled(o); note="Collected by customer"; break;
    case "ship":
      allowed(fulfillment && ["Packed","Partially shipped"].includes(o.status));
      ship(o,b); note="Dispatched with "+b.carrier+" · "+b.code; break;
    case "deliver": case "fail": case "retry": case "track": {
      allowed(fulfillment && ["Shipped","Partially shipped","Delivery failed"].includes(o.status));
      const parcel=o.parcels.find(p=>p.code===b.code);
      allowed(parcel && parcel.status!=="Delivered");
      if (action==="track") {
        const result=await tracking(o.shop,parcel);
        check(result!=="DELIVERED" || o.payment!=="cod" || o.paid>0,"Confirm the cash collection manually.",409);
        parcel.status=result==="DELIVERED"?"Delivered":result==="FAILURE"?"Delivery failed":"In transit";
      } else {
        allowed(action==="retry"?parcel.status==="Delivery failed":parcel.status==="In transit");
        parcel.status={deliver:"Delivered",fail:"Delivery failed",retry:"In transit"}[action];
      }
      note=parcel.code+" · "+parcel.status;
      if (o.parcels.flatMap(p=>p.skus).length<o.lines.length) o.status="Partially shipped";
      else if (o.parcels.every(p=>p.status==="Delivered")) fulfilled(o);
      else o.status=o.parcels.some(p=>p.status==="Delivery failed")?"Delivery failed":"Shipped";
      break;
    }
    case "refund":
      allowed(owner && o.status==="Delivered");
      await refund(o,b.amount,value(b.reason,"refund reason"),b.reference);
      note="Credit note issued"; break;
    case "request":
      allowed((buyer || owner || role==="support") && o.status==="Delivered" && o.paid>o.refunded);
      check((b.kind==="Return" || (b.kind==="Exchange" && !o.exchange && !o.refunded)),"Choose a return or exchange.");
      o.request={kind:b.kind,reason:value(b.reason,"request reason",300)};
      o.status=b.kind+" requested"; note=o.status; break;
    case "reject":
      allowed((owner || role==="support") && ["Return requested","Exchange requested"].includes(o.status));
      o.status="Delivered";note="Request declined · "+value(b.reason,"reason");delete o.request;break;
    case "receive": {
      allowed(owner && ["Return requested","Exchange requested"].includes(o.status));
      if (b.restock===true) await inventory(tx,o,o.lines,1,"Returned");
      if (o.status==="Return requested") {
        await refund(o,o.paid-o.refunded,"Returned goods",b.reference);
        o.status="Returned";note="Return received · credit note issued";
      } else {
        allowed(!o.exchange);
        await inventory(tx,o,o.lines,-1,"Replacement");
        o.exchange={at:now(),parcels:o.parcels};
        o.parcels=[];o.status="Confirmed";note="Exchange approved · replacement queued";
      }
      delete o.request;
      break;
    }
    default: throw new RequestError(400,"Unknown order action.");
  }
  return record(tx,o,actor,note);
}

export async function commerce(db,shop,body,admin,origin) {
  const {action}=body;
  const customer=admin ? null : await shopper(db,shop,body);
  return db.transaction(async tx=>{
    const readOnly=["options","list","detail","report","quote"].includes(action);
    const store=await one(tx,"SELECT id,settings,checkout FROM shops WHERE id=$1 "+(readOnly?"FOR SHARE":"FOR UPDATE"),[shop]);
    check(store,"Unknown shop.",404);
    const role=admin && (await one(tx,"SELECT role FROM memberships WHERE shop_id=$1 AND account_id=$2",[shop,admin]))?.role;
    if (admin) check(operators.includes(role),"Order access required.",403);
    if (action==="options") {
      const config=rules(store.checkout,shop,false);
      if (!admin) return { ...config,coupon:undefined,percent:undefined,email:customer.email,address:customer.address };
      check(role==="owner","Owner access required.",403);
      return { ...config, simulatorAvailable:process.env.NODE_ENV!=="production", stripeAvailable:stripeEnabled(shop),shippoAvailable:shippingEnabled(shop) };
    }
    if (action==="settings") {
      check(role==="owner","Owner access required.",403);
      check(body.config && typeof body.config==="object" && !Array.isArray(body.config),"Missing checkout settings.");
      check(!body.config.stripe || stripeEnabled(shop),"Stripe test keys required.");
      const config=rules(body.config,shop);
      await tx.query("UPDATE shops SET checkout=$2 WHERE id=$1",[shop,JSON.stringify(config)]);
      return config;
    }
    if (action==="report") {
      check(role==="owner","Owner access required.",403);
      return report(tx,shop,body.days);
    }
    if (!admin) {
      if (action==="logout") {
        if (customer.id) await tx.query("DELETE FROM shopper_sessions WHERE digest=$1",[digest(body.token)]);
        return {};
      }
      if (action==="address") {
        check(customer.id,"Sign in to save an address.",401);
        const address=body.customer ? contact(body.customer,true,customer.email) : null;
        await tx.query("UPDATE shoppers SET address=$1 WHERE shop_id=$2 AND id=$3",[JSON.stringify(address),shop,customer.id]);
        return { address };
      }
      if (action==="quote") return quote(tx,store,body,customer);
      if (action==="place") return place(tx,store,customer,body);
    }
    if (action==="list") {
      const page=body.page ?? 1;
      check(Number.isSafeInteger(page) && page>0 && page<=100000,"Invalid page.");
      const {rows}=await tx.query(`SELECT data FROM orders WHERE shop_id=$1 AND ($2::text IS NULL OR buyer=$2)
        AND ($4='' OR data->>'status'=$4) AND ($5='' OR strpos(lower(data->>'number'),lower($5))>0
          OR strpos(lower(data->'customer'->>'email'),lower($5))>0)
        ORDER BY created_at DESC,id LIMIT 21 OFFSET $3`,[shop,customer?.buyer ?? null,(page-1)*20,
          String(body.queue ?? "").slice(0,50),String(body.search ?? "").trim().slice(0,100)]);
      return {items:rows.slice(0,20).map(r=>view(r.data)),more:rows.length>20};
    }
    check(uuid(body.id),"Invalid order ID.");
    const row=await one(tx,"SELECT data,buyer FROM orders WHERE shop_id=$1 AND id=$2",[shop,body.id]);
    check(row && (admin || row.buyer===customer.buyer),"Order not found.",404);
    if (action==="detail") return view(row.data);
    return change(tx,row.data,body,admin || customer.buyer,role,origin);
  });
}
