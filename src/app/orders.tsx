import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Linking, ScrollView, Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { Button } from "@/components/StoreUI";
import { Breakdown, Field } from "@/components/OrderUI";
import { useCart } from "@/context/CartContext";
import { useStoreTheme } from "@/store/theme";
import { commerce, errorText, type Options, type Order } from "@/services/orders";

export default function Orders() {
  const {ui}=useStoreTheme();
  const {totalQuantity}=useCart();
  const [options,setOptions]=useState<Options>();
  const [orders,setOrders]=useState<Order[]>([]);
  const [page,setPage]=useState(1);
  const [more,setMore]=useState(false);
  const [expanded,setExpanded]=useState("");
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false);
  const [auth,setAuth]=useState(false);
  const [email,setEmail]=useState("");
  const [password,setPassword]=useState("");
  const lock=useRef(false);
  const scroll=useRef<React.ComponentRef<typeof ScrollView>>(null);
  const load=useCallback(async (number:number)=>{
    const config=await commerce<Options>("options");
    const result=await commerce<{items:Order[];more:boolean}>("list",{page:number});
    setOptions(config);setOrders(result.items);setPage(number);setMore(result.more);
    setExpanded(current=>result.items.some(o=>o.id===current)?current:result.items[0]?.id ?? "");
  },[]);
  const run=useCallback(async (task:()=>Promise<void>)=>{
    if (lock.current) return;
    lock.current=true;setBusy(true);setMessage("");
    try { await task(); }
    catch(e) {
      if(e instanceof Error && e.message.startsWith("Session expired")) {
        setOrders([]);setOptions(undefined);setAuth(true);
      }
      setMessage(errorText(e));
      scroll.current?.scrollTo({y:0});
    } finally {lock.current=false;setBusy(false);}
  },[]);
  useFocusEffect(useCallback(()=>{
    void run(()=>load(1));
  },[load,run]));
  useFocusEffect(useCallback(()=>{
    const timer=setInterval(()=>{
      if(AppState.currentState==="active" && !lock.current && orders.some(o=>!["Delivered","Returned","Expired","Cancelled"].includes(o.status))) {
        void run(()=>load(page));
      }
    },30000);
    return ()=>clearInterval(timer);
  },[load,orders,page,run]));
  useEffect(()=>{
    const sub=AppState.addEventListener("change",s=>{if(s==="active") void run(()=>load(page));});
    return ()=>sub.remove();
  },[load,page,run]);

  function account(action:string) {
    void run(async()=>{
      await commerce(action,{email,password});
      setPassword("");setAuth(false);setOrders([]);setOptions(undefined);
      await load(1);
    });
  }
  return <ScrollView ref={scroll} style={[ui.page,{maxWidth:720}]} contentContainerStyle={ui.content} keyboardShouldPersistTaps="handled">
    {!!message && <Text accessibilityRole="alert" style={ui.heading}>{message}</Text>}
    <View style={ui.panel}>
      <Text accessibilityRole="header" style={ui.heading}>{options?.email || "Guest orders"}</Text>
      {!options?.email && <Text style={ui.body}>Guest history is available in this browser tab or on this device. Sign in before ordering for access across devices.</Text>}
      <View style={ui.row}>
        {options?.email ? <Button text="Sign out" outline disabled={busy} onPress={()=>account("logout")}/> :
          <Button text={auth?"Hide sign in":"Sign in or register"} outline onPress={()=>setAuth(!auth)}/>}
        <Button text="Refresh orders" disabled={busy} outline onPress={()=>run(()=>load(page))}/>
      </View>
      {auth && !options?.email && <>
        <Field label="Account email" keyboardType="email-address" autoCapitalize="none" value={email} onChangeText={setEmail}/>
        <Field label="Password (12+ characters for registration)" secureTextEntry maxLength={256} value={password} onChangeText={setPassword}/>
        <View style={ui.row}>
          <Button text="Sign in" disabled={busy} onPress={()=>account("login")}/>
          <Button text="Register" outline disabled={busy} onPress={()=>account("register")}/>
        </View>
      </>}
      {options?.address && <>
        <Text style={ui.body}>Saved address · {options.address.street}, {options.address.city}, {options.address.postal}</Text>
        <Button text="Remove saved address" outline onPress={()=>run(async()=>{await commerce("address");await load(page);})}/>
      </>}
      {!!totalQuantity && <Button text="Continue to checkout" onPress={()=>router.replace("/checkout")}/>}
    </View>
    {!orders.length && <Text accessibilityLiveRegion="polite" style={ui.body}>{busy?"Loading orders…":"No orders yet."}</Text>}
    {orders.map(o=><View key={o.id} style={ui.panel}>
      <Text style={ui.heading} accessibilityLiveRegion="polite">{o.status} · {o.number}</Text>
      <Text style={ui.body}>{new Date(o.created).toLocaleString()}</Text>
      {expanded===o.id ? <OrderDetails order={o} busy={busy} act={(action,data)=>run(async()=>{
        const updated=await commerce<Order>(action,{...data,id:o.id,version:o.version});
        setOrders(list=>list.map(item=>item.id===o.id?updated:item));
        if(action==="pay" && updated.paymentUrl) {
          if (typeof window!=="undefined" && window.location?.assign) window.location.assign(updated.paymentUrl);
          else await Linking.openURL(updated.paymentUrl);
        }
      })}/> : <Button text="View order" label={"View order "+o.number} outline onPress={()=>setExpanded(o.id)}/>}
    </View>)}
    <View style={ui.row}>
      {page>1 && <Button text="Newer orders" outline onPress={()=>run(()=>load(page-1))}/>}
      {more && <Button text="Older orders" outline onPress={()=>run(()=>load(page+1))}/>}
    </View>
    <Button text="Continue shopping" onPress={()=>router.dismissTo("/")}/>
  </ScrollView>;
}

function OrderDetails({order:o,busy,act}:{order:Order;busy:boolean;act:(action:string,body?:Record<string,unknown>)=>void}) {
  const {ui,store}=useStoreTheme();
  const [reason,setReason]=useState("");
  const [cancel,setCancel]=useState(false);
  const money=(amount:number)=>store.formatPrice(amount/100);
  return <>
    <Text style={ui.heading}>{o.seller} · {o.paid?"Receipt":"Order summary"}</Text>
    <Breakdown quote={o}/>
    <Text style={ui.body}>{o.payment==="cod"?"Cash":o.payment==="test"?"Simulation":"Stripe test"} · Paid {money(o.paid)} · Refunded {money(o.refunded)}</Text>
    {o.credits.map(c=><Text key={c.number} style={ui.body}>Credit {c.number} · {money(c.amount)} · {c.reason}</Text>)}
    <Text style={ui.body}>{o.pickup?"Pickup · "+o.pickup:"Deliver to "+o.customer.street+", "+o.customer.city+" "+o.customer.postal}</Text>
    {o.status==="Awaiting payment" && <>
      <Text style={ui.body}>Reserved until {new Date(o.expires!).toLocaleString()}</Text>
      {o.payment==="test" ? <>
        <Text style={ui.body}>Test only. No money will move.</Text>
        <Button text="Approve test payment" disabled={busy} onPress={()=>act("simulate",{success:true})}/>
        <Button text="Simulate decline" disabled={busy} outline onPress={()=>act("simulate",{success:false})}/>
      </> : <>
        <Button text="Pay with Stripe (test)" disabled={busy} onPress={()=>act("pay")}/>
        {!!o.paymentUrl && <Button text="Check payment" disabled={busy} outline onPress={()=>act("reconcile")}/>}
      </>}
    </>}
    {o.parcels.map(p=><Text key={p.code} selectable style={ui.heading}>{p.carrier} · {p.code} · {p.status} · {p.skus.join(", ")}</Text>)}
    <Text accessibilityRole="header" style={ui.heading}>Order updates</Text>
    <Text accessibilityLiveRegion="polite" style={ui.body}>{o.timeline[o.timeline.length-1].action}</Text>
    {o.timeline.slice(0,-1).reverse().map((event,i)=><Text key={i} style={ui.body}>
      {event.action} · {new Date(event.at).toLocaleString()}</Text>)}
    {!o.exchange && ["Awaiting payment","Confirmed","Processing","Packed","Ready for pickup"].includes(o.status) &&
      <Button text={cancel?"Confirm cancellation":"Cancel order"} disabled={busy} outline onPress={()=>cancel?act("cancel"):setCancel(true)}/>}
    {o.status==="Delivered" && o.refunded<o.paid && <>
      <Field label="Reason for return or exchange" value={reason} onChangeText={setReason}/>
      <Button outline text="Request return" disabled={busy || !reason.trim()} onPress={()=>act("request",{kind:"Return",reason})}/>
      {!o.exchange && !o.refunded && <Button outline text="Request same-item exchange" disabled={busy || !reason.trim()} onPress={()=>act("request",{kind:"Exchange",reason})}/>}
    </>}
  </>;
}
