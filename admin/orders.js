export function merchantOrders({byId,node,run,request,endpoint,format}) {
  const form=byId("rules");
  const queue=byId("saleQueue");
  const search=byId("orderSearch");
  const bill=byId("bill");
  let role,page=1;
  const send=(action,data={})=>request(endpoint("orders"),"POST",{action,...data});
  const field=name=>form.elements.namedItem(name);
  const flagKeys=["guest","delivery","pickup","cod","stripe","test"];
  function button(label,click) {
    const btn=node("button",label);
    btn.type="button";
    btn.onclick=click;
    return btn;
  }
  function reset() {
    page=1; role=null;
    form.reset(); search.reset(); bill.close();
    for (const id of ["saleQueue","reportBody","billBody"]) byId(id).replaceChildren();
  }
  function init(next) {
    reset(); role=next;
    for (const name of ["orders","checkout","reports"]) {
      document.querySelector('[data-page="'+name+'"]').hidden=
        name==="orders" ? !["owner","fulfillment","support"].includes(role) : role!=="owner";
    }
  }
  async function settings() {
    const config=await send("options");
    for(const key of flagKeys) field(key).checked=config[key];
    field("stripe").disabled=!config.stripeAvailable;
    field("test").disabled=!config.simulatorAvailable;
    for(const key of ["shipping","tax"]) field(key).value=config[key]/100;
    for(const key of ["postcodes","location","coupon","percent"]) field(key).value=config[key];
    byId("provider").textContent=(config.stripeAvailable?"Stripe test keys configured.":"Stripe test keys are missing.")+
      (config.shippoAvailable?" Shippo test tracking connected.":" Manual carrier tracking enabled.");
  }
  form.onsubmit=run(async()=>{
    const config={};
    for(const key of flagKeys) config[key]=field(key).checked;
    for(const key of ["shipping","tax"]) config[key]=Math.round(Number(field(key).value)*100);
    for(const key of ["postcodes","location","coupon"]) config[key]=field(key).value.trim();
    config.percent=Number(field("percent").value);
    await send("settings",{config});
    await settings();
    return "Checkout settings saved.";
  });

  function invoice(o) {
    const target=byId("billBody");
    const lines=o.lines.map(l=>node("p",l.name+" · "+l.label+" × "+l.quantity+" · "+format(l.price*l.quantity)));
    target.replaceChildren(node("h2",o.seller),node("h3","Invoice "+o.number),
      node("p",new Date(o.created).toLocaleString()+" · "+o.status+" · "+o.payment),
      node("p",[o.customer.name,o.customer.email,o.customer.street,o.customer.city,o.customer.postal].filter(Boolean).join(", ")),
      ...lines,
      node("p","Subtotal "+format(o.subtotal)+" · Discount "+format(o.discount)+" · Tax "+format(o.tax)+" · Shipping "+format(o.shipping)),
      node("h3","Total "+format(o.total)+" · "+o.currency),node("p","Received "+format(o.paid)+" · Refunded "+format(o.refunded)));
    for (const c of o.credits) target.append(node("h3","Credit note "+c.number),
      node("p",new Date(c.at).toLocaleString()+" · "+c.reason+" · "+format(c.amount)+" · "+c.reference));
    bill.showModal();
  }
  byId("closeBill").onclick=()=>bill.close();
  byId("printBill").onclick=()=>window.print();

  function orderCard(o,expanded) {
    const detail=node("details");
    detail.open=expanded;
    const owner=role==="owner", canShip=owner||role==="fulfillment", support=owner||role==="support";
    const status=o.status, customer=o.customer;
    detail.append(node("summary",[o.number,status,customer.name,format(o.total)].join(" · ")),
      node("p",new Date(o.created).toLocaleString()+" · "+customer.email+" · "+customer.phone),
      node("strong",o.pickup?"Pickup at "+o.pickup:[customer.street,customer.city,customer.postal].join(", ")));
    const lines=node("ul");
    for (const l of o.lines) lines.append(node("li",l.sku+" · "+l.name+" · "+l.label+" × "+l.quantity+" · "+format(l.price*l.quantity)));
    const payment=o.payment==="cod"?"Cash":o.payment==="stripe"?"Stripe test":"Simulated payment";
    detail.append(lines,node("p",payment+" · Received "+format(o.paid)+" · Refunded "+format(o.refunded)));
    const actions=node("div",null,"line");
    function act(label,action,input=()=>({})) {
      actions.append(button(label,run(async()=>{
        const values=input();
        if (!values) return;
        await send(action,{...values,id:o.id,version:o.version});
        await orders(page,o.id);
        return "Updated "+o.number;
      })));
    }
    const confirm=text=>()=>window.confirm(text)?{}:null;
    if (!["Awaiting payment","Expired"].includes(status)) actions.append(button("Invoice & credits",()=>invoice(o)));
    if (owner && status==="Awaiting payment" && o.paymentUrl) act("Reconcile payment","reconcile");
    if (support && !o.exchange && ["Awaiting payment","Confirmed","Processing","Packed","Ready for pickup"].includes(status)) {
      act("Cancel order","cancel",confirm("Cancel the order and release stock? Any captured payment will be refunded."));
    }
    if (canShip && status==="Confirmed") act("Start processing","process");
    if (canShip && status==="Processing") act(o.pickup?"Ready for pickup":"Mark packed","pack");
    const due=o.payment==="cod" && !o.paid;
    const received=confirm(due?"Confirm receipt of "+format(o.total)+" in cash and handover?":"Confirm handover?");
    if (canShip && status==="Ready for pickup") act("Confirm collection","collect",received);
    if (canShip && ["Packed","Partially shipped"].includes(status)) act("Dispatch shipment","ship",()=>{
      const remaining=o.lines.map(l=>l.sku).filter(s=>!o.parcels.some(p=>p.skus.includes(s)));
      const selection=window.prompt("SKUs to dispatch, separated by commas",remaining.join(", "));
      if (!selection) return;
      const carrier=window.prompt("Carrier name or Shippo carrier code");
      const code=carrier && window.prompt("Tracking number");
      if(code) return { carrier,code,skus:selection.split(",").map(s=>s.trim()) };
    });
    for(const p of o.parcels) {
      detail.append(node("p",p.carrier+" · "+p.code+" · "+p.status+" · "+p.skus.join(", ")));
      if(!canShip || p.status==="Delivered") continue;
      const args=()=>({code:p.code});
      if(p.status==="Delivery failed") act("Retry "+p.code,"retry",args);
      else {
        act("Delivered "+p.code,"deliver",()=>{
          const final=o.lines.every(l=>o.parcels.some(v=>v.skus.includes(l.sku) && (v===p || v.status==="Delivered")));
          if (!final || received()) return args();
        });
        act("Failed "+p.code,"fail",args);
      }
      if(o.carrierSync) act("Sync "+p.code,"track",args);
    }
    function reference() {
      if(o.payment!=="cod") return "";
      return window.prompt("Return cash manually first. Enter the refund receipt reference.");
    }
    if (owner && status==="Delivered" && o.paid>o.refunded) act("Issue refund","refund",()=>{
      const amount=Number(window.prompt("Refund amount in store currency",String((o.paid-o.refunded)/100)));
      if (!Number.isFinite(amount)||amount<=0 || Math.round(amount*100)>o.paid-o.refunded) return;
      const reason=window.prompt("Reason for refund");
      if (reason && window.confirm("Refund "+format(Math.round(amount*100))+"?")) {
        const ref=reference();
        if (ref!==null) return {amount:Math.round(amount*100),reason,reference:ref};
      }
    });
    if(o.request) {
      detail.append(node("p",o.request.kind+" · "+o.request.reason));
      if(support) act("Decline request","reject",()=>{
        const reason=window.prompt("Reason shown to customer");
        if(reason) return {reason};
      });
      if(owner) act("Receive "+o.request.kind.toLowerCase(),"receive",()=>{
        if(!window.confirm("Have all items arrived? This will finalize the request.")) return;
        const restock=window.confirm("Are all returned goods eligible for resale? Cancel to leave them out of stock.");
        const ref=o.request.kind==="Return"?reference():"";
        if(ref!==null)return {restock,reference:ref};
      });
    }
    const log=node("ol");
    for(const e of o.timeline) log.append(node("li",new Date(e.at).toLocaleString()+" · "+e.action));
    detail.append(actions,log);
    return detail;
  }
  async function orders(number=1,selected) {
    const data=await send("list",{...Object.fromEntries(new FormData(search)),page:number});
    page=number;
    queue.replaceChildren(...data.items.map(o=>orderCard(o,o.id===selected)));
    if (!data.items.length) queue.append(node("p","No orders in this queue."));
    byId("orderPage").textContent="Page "+page;
    byId("previousOrders").disabled=page===1;
    byId("nextOrders").disabled=!data.more;
  }
  search.onsubmit=run(()=>orders());
  byId("previousOrders").onclick=run(()=>orders(page-1));
  byId("nextOrders").onclick=run(()=>orders(page+1));
  byId("syncOrders").onclick=run(()=>orders(page));

  function table(label,headers,rows) {
    const wrap=node("div",null,"scroll");
    wrap.tabIndex=0; wrap.setAttribute("role","region");wrap.setAttribute("aria-label",label);
    const table=node("table");
    const head=table.createTHead().insertRow();
    headers.forEach(h=>head.append(node("th",h)));
    const body=table.createTBody();
    rows.forEach(values=>{
      const row=body.insertRow();
      values.forEach(v=>row.append(node("td",v)));
    });
    wrap.append(table);
    byId("reportBody").append(node("h3",label),wrap);
  }
  async function reports() {
    const report=await send("report",{days:Number(byId("days").value)});
    const stats=node("div",null,"metrics");
    const labels={orders:"Orders",confirmed:"Active and delivered",units:"Units ordered",cancelled:"Closed without sale",
      paid:"Collected",refunds:"Refunded",net:"Net collections",due:"Cash due",cash:"Net cash",simulated:"Net test payments",
      customers:"Unique buyers",repeat:"Repeat buyers"};
    for(const [key,label] of Object.entries(labels)) {
      const card=node("article"),value=report.totals[key];
      card.append(node("small",label),node("strong",["paid","refunds","net","due","cash","simulated"].includes(key)?format(value):value));
      stats.append(card);
    }
    const downloads=node("div",null,"line");
    for(const [key,csv] of Object.entries(report.exports)) {
      downloads.append(button("Export "+key,()=>{
        const link=node("a");
        link.href=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));
        link.download=key+".csv";
        link.click();
        setTimeout(()=>URL.revokeObjectURL(link.href),10000);
      }));
    }
    byId("reportBody").replaceChildren(stats,downloads);
    table("Sales by day",["Day","Orders","Net"],report.daily.map(r=>[r.day,r.orders,format(r.net)]));
    table("Best sellers",["SKU","Product","Units","Gross"],report.products.map(r=>[r.sku,r.name,r.units,format(r.gross)]));
    table("Inventory movements",["Day","Added","Removed"],report.stock.map(r=>[r.day,r.added,r.removed]));
  }
  byId("days").onchange=run(reports);
  byId("updateReport").onclick=run(reports);
  function open(name) {
    if(name==="orders") void run(()=>orders())();
    if(name==="reports") void run(reports)();
    if(name==="checkout") void run(settings)();
  }
  return {reset,init,open};
}
