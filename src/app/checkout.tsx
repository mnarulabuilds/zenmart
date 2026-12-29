import { useEffect, useRef, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { router } from "expo-router";
import { Button } from "@/components/StoreUI";
import { Breakdown, ContactFields, Field } from "@/components/OrderUI";
import { commerce, emptyContact, errorText, placeOrder, type Options, type Quote } from "@/services/orders";
import { useCart, useCartDispatch } from "@/context/CartContext";
import { useStoreTheme } from "@/store/theme";

export default function Checkout() {
  const {ui,store}=useStoreTheme();
  const {items}=useCart();
  const dispatch=useCartDispatch();
  const [config,setConfig]=useState<Options>();
  const [contact,setContact]=useState(emptyContact);
  const [method,setMethod]=useState("");
  const [payment,setPayment]=useState("");
  const [coupon,setCoupon]=useState("");
  const [save,setSave]=useState(false);
  const [review,setReview]=useState<Quote>();
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const locked=useRef(false);
  const scroll=useRef<React.ComponentRef<typeof ScrollView>>(null);

  useEffect(()=>{
    let active=true;
    commerce<Options>("options").then(options=>{
      if (!active) return;
      setConfig(options);
      setContact(options.address ?? {...emptyContact,email:options.email ?? ""});
      setMethod(options.delivery?"delivery":"pickup");
      setPayment(options.cod?"cod":options.stripe?"stripe":"test");
    }).catch(e=>{ if (active) setError(errorText(e)); });
    return ()=>{active=false;};
  },[]);

  async function submit() {
    if (locked.current) return;
    locked.current=true; setBusy(true);setError("");
    const data={ method,payment,customer:contact,coupon,saveAddress:save,
      items:items.map(({product,quantity})=>({id:product.sourceId ?? product.id,sku:product.selectedSku,quantity})) };
    try {
      if (!review) {
        setReview(await commerce<Quote>("quote",data));
        scroll.current?.scrollTo({y:0});
      } else {
        await placeOrder(review.confirmation,data);
        dispatch({type:"CLEAR_CART"});
        router.replace("/orders");
      }
    } catch (e) {
      setError(errorText(e));
      if (!(e instanceof TypeError) && !(e instanceof Error && e.name==="AbortError")) setReview(undefined);
      scroll.current?.scrollTo({y:0});
    } finally {locked.current=false;setBusy(false);}
  }
  const choices=[["cod",method==="delivery"?"Cash on delivery":"Pay at pickup"],["stripe","Stripe · test mode"],["test","Simulated payment"]];
  return <ScrollView ref={scroll} style={[ui.page,{maxWidth:690}]} contentContainerStyle={ui.content} keyboardShouldPersistTaps="handled">
    {error!=="" && <Text accessibilityRole="alert" style={ui.heading}>{error}</Text>}
    {!config ? <Text style={ui.body}>{error?"Reopen checkout to retry.":"Loading checkout…"}</Text> :
    !config.cod && !config.stripe && !config.test ? <Text accessibilityRole="alert" style={ui.body}>Payment methods are temporarily unavailable. Your cart is saved.</Text> :
    !config.guest && !config.email ? <Button text="Sign in to continue" onPress={()=>router.replace("/orders")} /> :
    !items.length ? <Button text="Continue shopping" onPress={()=>router.dismissTo("/")} /> :
    review ? <View style={ui.panel}>
      <Text accessibilityRole="header" style={ui.title}>Review your order</Text>
      <Text style={ui.body}>{contact.name} · {contact.email} · {contact.phone}</Text>
      <Text style={ui.body}>{method==="delivery"?[contact.street,contact.city,contact.postal].join(", "):"Pickup · "+config.location}</Text>
      <Text style={ui.heading}>{choices.find(c=>c[0]===payment)?.[1]}</Text>
      <Breakdown quote={review}/>
      {review.lines.some((l,i)=>l.price!==Math.round(items[i]?.product.price*100)) &&
        <Text accessibilityRole="alert" style={ui.heading}>A price changed. Check the updated total before placing your order.</Text>}
      <Button text={"Place order · "+store.formatPrice(review.total/100)} disabled={busy} onPress={submit}/>
      <Button text="Edit details" outline disabled={busy} onPress={()=>setReview(undefined)}/>
    </View> : <View style={ui.panel} pointerEvents={busy?"none":"auto"}>
      <Text accessibilityRole="header" style={ui.heading}>{config.email?"Your details":"Guest checkout"}</Text>
      {!config.email && <Button outline text="Sign in or register" onPress={()=>router.replace("/orders")} />}
      <View style={ui.row}>{(["delivery","pickup"] as const).filter(m=>config[m]).map(m=>
        <Button key={m} text={m==="delivery"?"Delivery":"Pickup"} selected={method===m} outline={method!==m} onPress={()=>setMethod(m)}/>)}</View>
      {method==="pickup" && <Text style={ui.body}>Collect from {config.location}</Text>}
      <ContactFields contact={contact} update={setContact} signed={!!config.email} delivery={method==="delivery"} />
      {!!config.email && method==="delivery" && <Button text={save?"Address will be saved":"Save this address"} selected={save}
        outline={!save} onPress={()=>setSave(!save)} />}
      <Field label="Coupon (optional)" autoCapitalize="characters" value={coupon} onChangeText={setCoupon}/>
      <Text accessibilityRole="header" style={ui.heading}>Payment</Text>
      {choices.filter(([key])=>config[key as keyof Options]).map(([key,label])=>
        <Button key={key} text={label} selected={key===payment} outline={payment!==key} onPress={()=>setPayment(key)} />)}
      <Button text={busy?"Calculating…":"Review order"} disabled={busy} onPress={submit}/>
    </View>}
  </ScrollView>;
}
