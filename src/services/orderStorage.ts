import * as Crypto from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import { endpoint } from "./productService";

export function uuid() { return Crypto.randomUUID(); }
export async function storage(name:string,next?:string) {
  const key = "zenmart." + name + "." + await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, endpoint);
  if (next === "") await SecureStore.deleteItemAsync(key);
  else if (next) await SecureStore.setItemAsync(key,next);
  return SecureStore.getItemAsync(key);
}
