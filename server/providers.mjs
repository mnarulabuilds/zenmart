import Stripe from "stripe";
import { check, RequestError } from "./errors.mjs";

const setting = (name,shop) => process.env[name + "_" + shop.toUpperCase().replaceAll("-","_")];
export const stripeEnabled = shop => Boolean(setting("STRIPE_KEY",shop)?.startsWith("sk_test_") &&
  setting("STRIPE_WEBHOOK",shop)?.startsWith("whsec_") && process.env.NODE_ENV !== "production");
export const shippingEnabled = shop => Boolean(setting("SHIPPO_TOKEN",shop)?.startsWith("shippo_test_"));

function stripe(shop) {
  check(stripeEnabled(shop),"Stripe test checkout is unavailable.",503);
  return new Stripe(setting("STRIPE_KEY",shop), { timeout: 6000, maxNetworkRetries: 0 });
}

export function signedEvent(shop,payload,signature) {
  const client=stripe(shop);
  try {
    const event=client.webhooks.constructEvent(payload,signature,setting("STRIPE_WEBHOOK",shop));
    if (event.livemode) throw new Error();
    return event;
  } catch { throw new RequestError(400,"Invalid test webhook."); }
}

async function call(fn) {
  try { return await fn(); }
  catch { throw new RequestError(503,"Provider unavailable. Retry this order without placing a new one."); }
}

export async function hosted(order,origin) {
  const client=stripe(order.shop);
  const url=new URL("/orders?shop="+encodeURIComponent(order.shop),origin).toString();
  const session=await call(()=>client.checkout.sessions.create({
    mode:"payment", payment_method_types:["card"], success_url:url, cancel_url:url,
    expires_at:Math.floor(Date.parse(order.expires)/1000),
    metadata:{ shop:order.shop,order:order.id },
    line_items:[{ quantity:1, price_data:{ currency:order.currency.toLowerCase(),unit_amount:order.total,
      product_data:{name:order.seller+" · "+order.number} } }],
  },{ idempotencyKey:"checkout-"+order.id }));
  return { session:session.id, url:session.url };
}

export async function paymentStatus(order,close = false) {
  const client=stripe(order.shop);
  const session=await call(()=>client.checkout.sessions.retrieve(order.gateway.session));
  if (close && session.status==="open") return call(()=>client.checkout.sessions.expire(session.id));
  return session;
}

export async function stripeRefund(order,amount) {
  const client=stripe(order.shop);
  const refund=await call(()=>client.refunds.create({ payment_intent:order.intent,amount },
    {idempotencyKey:"refund-"+order.id+"-"+order.refunded}));
  check(refund.status==="succeeded","Refund has not settled. Reconcile with Stripe before retrying.",409);
  return refund.id;
}

export async function tracking(shop,parcel) {
  check(shippingEnabled(shop),"Shippo test access is not configured.",409);
  const path=[parcel.carrier,parcel.code].map(encodeURIComponent).join("/");
  return call(async ()=>{
    const response=await fetch("https://api.goshippo.com/tracks/"+path,{
      headers:{Authorization:"ShippoToken "+setting("SHIPPO_TOKEN",shop)},signal:AbortSignal.timeout(6000),redirect:"error",
    });
    if (!response.ok) throw new Error();
    const data=await response.json();
    return data.tracking_status?.status || "UNKNOWN";
  });
}
