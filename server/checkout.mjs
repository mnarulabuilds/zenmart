import { randomUUID } from "node:crypto";
import { check } from "./errors.mjs";
import { normalize, validEmail, secret, digest, passwordHash, matchesPassword } from "./identity.mjs";
import { aggregate, writeProduct } from "./catalog.mjs";
import { stripeEnabled } from "./providers.mjs";

export async function one(tx, sql, params) {
  return (await tx.query(sql, params)).rows[0];
}

export function value(s, field, max = 120) {
  check(typeof s === "string" && s.trim() && s.trim().length <= max && !s.includes("\0"), "Check " + field + ".");
  return s.trim();
}

export async function customerAuth(db,shop,body) {
  const email = normalize(body.email);
  check(validEmail(email) && typeof body.password === "string" && body.password.length <= 256, "Check email and password.");
  check(await one(db,"SELECT 1 FROM shops WHERE id=$1",[shop]), "Shop not found.",404);
  let user;
  if (body.action === "register") {
    check(body.password.length >= 12,"Use at least 12 characters.");
    user = await one(db,`INSERT INTO shoppers(shop_id,id,email,password_hash) VALUES($1,$2,$3,$4)
      ON CONFLICT DO NOTHING RETURNING id,email,address`,[shop,randomUUID(),email,await passwordHash(body.password)]);
    check(user,"Unable to register. Try signing in.",409);
  } else {
    user = await one(db,"SELECT * FROM shoppers WHERE shop_id=$1 AND email=$2",[shop,email]);
    check(await matchesPassword(user?.password_hash,body.password),"Check email and password.",401);
  }
  const token = secret();
  await db.query("DELETE FROM shopper_sessions WHERE expires_at<=now()");
  await db.query("INSERT INTO shopper_sessions(shop_id,shopper,digest) VALUES($1,$2,$3)",[shop,user.id,digest(token)]);
  return { token,email,address:user.address };
}

export async function shopper(db,shop,body) {
  if (body.token) {
    const user = await one(db,`SELECT id,email,address FROM shopper_sessions JOIN shoppers
      ON shoppers.shop_id=shopper_sessions.shop_id AND shoppers.id=shopper
      WHERE digest=$1 AND shoppers.shop_id=$2 AND expires_at>now()`,[digest(value(body.token,"session")),shop]);
    check(user,"Session expired. Please sign in again.",401);
    return { ...user, buyer: "user:" + user.id };
  }
  check(typeof body.guest === "string" && /^[a-f0-9-]{72}$/.test(body.guest),"Invalid guest session.",401);
  return { buyer: "guest:" + digest(body.guest) };
}

export function rules(config = {},shop, enforcePayment = true) {
  const defaults = { guest:true, delivery:true, pickup:false, location:"", shipping:0, tax:0, postcodes:"",
    cod:true, test:process.env.NODE_ENV !== "production", stripe:false, coupon:"", percent:0 };
  const r = Object.fromEntries(Object.entries(defaults).map(([key,fallback]) => [key,config[key] ?? fallback]));
  for (const key of ["guest","delivery","pickup","cod","test","stripe"]) check(typeof r[key] === "boolean","Invalid checkout option.");
  check(r.delivery || r.pickup,"Enable delivery or pickup.");
  if (r.pickup) r.location = value(r.location,"pickup address",300);
  check(Number.isSafeInteger(r.shipping) && r.shipping>=0 && r.shipping<=100000000,"Check delivery fee.");
  check(Number.isInteger(r.tax) && r.tax>=0 && r.tax<=10000,"Tax must be between 0 and 100%.");
  check(typeof r.postcodes === "string" && /^[a-z0-9, -]{0,300}$/i.test(r.postcodes),"Invalid postal prefixes.");
  check(typeof r.coupon === "string" && /^[a-z0-9_-]{0,30}$/i.test(r.coupon),"Invalid coupon code.");
  r.coupon = r.coupon.toUpperCase();
  check(Number.isInteger(r.percent) && r.percent >= 0 && r.percent < 100 && !!r.coupon === !!r.percent,
    "Enter a coupon with a discount between 1 and 99 percent, or leave both empty.");
  r.test = r.test && process.env.NODE_ENV !== "production";
  r.stripe = r.stripe && stripeEnabled(shop);
  check(!enforcePayment || r.cod || r.test || r.stripe,"Enable at least one available payment method.");
  return r;
}

export function contact(input, delivery, email) {
  const customer = { name:value(input?.name,"full name"), email:email || normalize(input?.email),
    phone:value(input?.phone,"phone",25), street:"",city:"",postal:"" };
  check(validEmail(customer.email) && /^[+0-9() -]+$/.test(customer.phone) && customer.phone.replace(/\D/g,"").length>=7,"Check email and phone.");
  if (delivery) {
    customer.street=value(input.street,"delivery address",300);
    customer.city=value(input.city,"city");
    customer.postal=value(input.postal,"postal code",16).toUpperCase();
  }
  return customer;
}

export async function quote(tx,store,body,user) {
  const r = rules(store.checkout,store.id);
  check(r.guest || user.id,"Sign in to check out.",403);
  const { method, payment, items } = body;
  check(["delivery","pickup"].includes(method) && r[method],"Delivery option unavailable.");
  check(["cod","test","stripe"].includes(payment) && r[payment],"Payment option unavailable.");
  const customer = contact(body.customer,method==="delivery",user.email);
  const zones = r.postcodes.split(",").map(s=>s.trim().toUpperCase()).filter(Boolean);
  if (method==="delivery" && zones.length) check(zones.some(z=>customer.postal.startsWith(z)),"Delivery is unavailable for this postal code.");
  check(Array.isArray(items) && items.length>0 && items.length<=100,"Select 1 to 100 cart items.");
  const unique = new Set(), lines=[];
  for (const item of items) {
    const id=value(item?.id,"product ID"), sku=value(item?.sku,"variant SKU"), quantity=item.quantity;
    check(Number.isSafeInteger(quantity) && quantity>0 && quantity<=999999 && !unique.has(sku),"Invalid quantity or duplicate SKU.");
    unique.add(sku);
    const row=await one(tx,"SELECT product FROM products WHERE shop_id=$1 AND id=$2",[store.id,id]);
    const v=row?.product.variants.find(option=>option.sku===sku);
    check(v && v.stock>=quantity,"Stock changed for " + sku + ". Review your cart.",409);
    lines.push({id,sku,quantity,label:v.label,name:row.product.name,price:Math.round(v.price*100)});
  }
  const subtotal=lines.reduce((n,l)=>n+l.price*l.quantity,0);
  check(Number.isSafeInteger(subtotal) && subtotal>0 && subtotal<=9000000000,"Order total outside supported range.");
  const coupon=typeof body.coupon==="string" ? body.coupon.trim().toUpperCase() : "";
  check(!coupon || coupon===r.coupon,"Invalid coupon.");
  const discount=coupon ? Math.round(subtotal*r.percent/100) : 0;
  const shipping=method==="delivery" ? r.shipping : 0;
  const tax=Math.round((subtotal-discount)*r.tax/10000);
  const total=subtotal-discount+shipping+tax;
  check(total>0 && (payment!=="stripe" || total<=99999999),"Total is outside provider limits.");
  const snapshot={ shop:store.id,seller:store.settings.name,currency:store.settings.currency,method,payment,customer,
    pickup:method==="pickup" ? r.location : "", lines,subtotal,discount,coupon,shipping,tax,total };
  return { ...snapshot, confirmation:digest(JSON.stringify(snapshot)) };
}

export async function inventory(tx,order,lines,direction,reason) {
  for (const line of lines) {
    const row=await one(tx,"SELECT product FROM products WHERE shop_id=$1 AND id=$2",[order.shop,line.id]);
    const option=row?.product.variants.find(v=>v.sku===line.sku);
    check(option && option.stock+direction*line.quantity>=0 && option.stock+direction*line.quantity<=999999,
      "Stock cannot be adjusted for " + line.sku + ". Check inventory.",409);
    option.stock+=direction*line.quantity;
    await writeProduct(tx,order.shop,aggregate(row.product,row.product.variants),reason+" "+order.number);
  }
  await tx.query("UPDATE shops SET catalog_revision=catalog_revision+1 WHERE id=$1",[order.shop]);
}
