import { uuid, storage } from "./orderStorage";
import { endpoint, remote } from "./productService";

export type Contact = { name:string; email:string; phone:string; street:string; city:string; postal:string };
export const emptyContact: Contact = { name:"", email:"", phone:"", street:"", city:"", postal:"" };
export type Options = {
  email?: string; address?: Contact; pickup:boolean; location:string; delivery:boolean;
  cod:boolean; test:boolean; stripe:boolean; guest:boolean;
};
export type Quote = {
  method:string; payment:string; customer:Contact; pickup:string;
  lines:{ id:string; name:string; label:string; sku:string; price:number; quantity:number }[];
  subtotal:number; shipping:number; tax:number; discount:number; total:number; confirmation:string;
};
export type Order = Quote & {
  id:string; version:number; number:string; created:string; seller:string; status:string;
  paid:number; refunded:number; paymentUrl?:string; expires?:string; exchange?:unknown;
  timeline:{at:string;action:string}[];
  parcels:{carrier:string;code:string;status:string;skus:string[]}[];
  credits:{number:string;amount:number;reason:string}[];
};

let identity: Promise<string> | undefined;
async function guestKey() {
  const previous = await storage("guest");
  if (previous) return previous;
  const id = uuid()+uuid();
  await storage("guest",id);
  return id;
}

export async function commerce<T>(action:string, data:Record<string,unknown> = {}):Promise<T> {
  if (!remote) throw new Error("Connect to a store to place orders.");
  const auth = action==="login" || action==="register";
  const token = await storage("session");
  const guest = await (identity ??= guestKey());
  const controller = new AbortController();
  const timeout = setTimeout(()=>controller.abort(),20000);
  try {
    const response = await fetch(endpoint+(auth?"/shopper":"/commerce"),{
      method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({ ...data,action,...(!auth && { token,guest }) }),signal:controller.signal,
    });
    const result = await response.json();
    if (!response.ok) {
      if (!auth && response.status===401) await storage("session","");
      throw new Error(result.message || "Please retry your request.");
    }
    if (auth) await storage("session",result.token);
    if (action==="logout") await storage("session","");
    return result;
  } finally { clearTimeout(timeout); }
}

export async function placeOrder(confirmation:string, data:Record<string,unknown>) {
  const previous = await storage("attempt");
  const attempt = previous?.startsWith(confirmation+".") ? previous.slice(confirmation.length+1) : uuid();
  await storage("attempt",confirmation+"."+attempt);
  const result = await commerce<Order>("place",{...data,confirmation,attempt});
  await storage("attempt","");
  return result;
}
export function errorText(error:unknown) {
  if(error instanceof TypeError || (error instanceof Error && error.name==="AbortError")) {
    return "Connection interrupted. Check My orders before retrying a purchase.";
  }
  return error instanceof Error ? error.message : "Unable to complete this action.";
}
