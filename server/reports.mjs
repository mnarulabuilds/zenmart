import { stringify } from "csv-stringify/sync";
import { check } from "./errors.mjs";

export async function report(tx,shop,days=30) {
  check([7,30,90,365].includes(days),"Choose a report range.");
  const since=new Date(Date.now()-days*86400000).toISOString();
  const orders=(await tx.query("SELECT data FROM orders WHERE shop_id=$1 AND created_at >= $2 ORDER BY created_at DESC",[shop,since])).rows.map(r=>r.data);
  const totals={orders:orders.length,simulated:0,cash:0,confirmed:0,paid:0,refunds:0,net:0,due:0,customers:0,repeat:0,units:0,cancelled:0};
  const buyers=new Map(), skus=new Map(), daily=new Map();
  const ledger=[];
  for (const o of orders) {
    const day=o.created.slice(0,10);
    const d=daily.get(day) ?? {day,orders:0,net:0};
    daily.set(day,d);
    d.orders++;
    totals[o.payment==="cod"?"cash":"simulated"]+=o.paid-o.refunded;
    totals.paid+=o.paid;
    totals.refunds+=o.refunded;
    d.net+=o.paid-o.refunded;
    ledger.push([o.number,day,o.status,o.payment,o.currency,o.total,o.paid,o.refunded,o.paid-o.refunded]);
    if (["Cancelled","Expired","Returned"].includes(o.status)) { totals.cancelled++; continue; }
    if (o.status==="Awaiting payment") continue;
    totals.confirmed++;
    totals.due+=o.total-o.paid;
    buyers.set(o.customer.email,(buyers.get(o.customer.email) ?? 0)+1);
    for (const line of o.lines) {
      const sku=skus.get(line.sku) ?? { sku:line.sku,name:line.name,units:0,gross:0 };
      sku.units+=line.quantity;
      sku.gross+=line.price*line.quantity;
      totals.units+=line.quantity;
      skus.set(line.sku,sku);
    }
  }
  totals.net=totals.paid-totals.refunds;
  totals.customers=buyers.size;
  totals.repeat=[...buyers.values()].filter(n=>n>1).length;
  const stock=(await tx.query(`SELECT to_char(happened_at AT TIME ZONE 'UTC','YYYY-MM-DD') AS day,
    sum(greatest(delta,0))::int AS added, sum(greatest(-delta,0))::int AS removed
    FROM inventory_events WHERE shop_id=$1 AND happened_at >= $2 GROUP BY 1 ORDER BY 1 DESC`,[shop,since])).rows;
  const products=[...skus.values()].sort((a,b)=>b.units-a.units);
  const csv = records=>stringify(records,{escape_formulas:true,record_delimiter:"windows"});
  return {totals,products,stock,daily:[...daily.values()],exports:{
    sales:csv([["Order","Created UTC","Status","Method","Currency","Total minor","Collected minor","Refunded minor","Net minor"],...ledger]),
    products:csv([["SKU","Name","Units","Gross minor"],...products.map(p=>[p.sku,p.name,p.units,p.gross])]),
    stock:csv([["Day UTC","Added","Removed"],...stock.map(d=>[d.day,d.added,d.removed])]),
    customers:csv([["Unique customers","Repeat customers","Orders","Confirmed orders"],[totals.customers,totals.repeat,totals.orders,totals.confirmed]]),
  }};
}
