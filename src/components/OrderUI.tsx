import { Text, TextInput, View, type TextInputProps } from "react-native";
import { useStoreTheme } from "@/store/theme";
import type { Contact, Quote } from "@/services/orders";

export function Field({label,...props}:TextInputProps & {label:string}) {
  const {colors,ui,store}=useStoreTheme();
  return <View style={{gap:4}}>
    <Text style={ui.body}>{label}</Text>
    <TextInput accessibilityLabel={label} maxLength={120} {...props} style={[ui.body,{
      padding:12, minHeight:48, borderWidth:1, borderColor:colors.muted, borderRadius:store.radius,
    }]} />
  </View>;
}

export function ContactFields({contact,update,delivery,signed}:{
  contact:Contact;update:(contact:Contact)=>void;delivery:boolean;signed:boolean;
}) {
  const labels:Record<keyof Contact,string> = {
    name:"Full name", email:"Email address",phone:"Phone number",street:"Street and building",city:"City and state",postal:"Postal code",
  };
  return <>{(Object.keys(labels) as (keyof Contact)[]).slice(0,delivery?6:3).map(key=>
    <Field key={key} label={labels[key]} value={contact[key]} editable={key!=="email" || !signed}
      autoCapitalize={key==="email"?"none":"words"}
      keyboardType={key==="email"?"email-address":key==="phone"?"phone-pad":"default"}
      onChangeText={text=>update({...contact,[key]:text})} />
  )}</>;
}

export function Breakdown({quote}:{quote:Quote}) {
  const {store,ui}=useStoreTheme();
  const money=(amount:number)=>store.formatPrice(amount/100);
  return <View style={{gap:8}}>
    {quote.lines.map(l=><Text key={l.sku} style={ui.body}>
      {l.name} · {l.label} × {l.quantity} · {money(l.price*l.quantity)}</Text>)}
    <Text style={ui.body}>Subtotal {money(quote.subtotal)}</Text>
    {quote.discount>0 && <Text style={ui.body}>Discount −{money(quote.discount)}</Text>}
    <Text style={ui.body}>Delivery {money(quote.shipping)} · Tax {money(quote.tax)}</Text>
    <Text style={ui.price}>Total {money(quote.total)}</Text>
  </View>;
}
