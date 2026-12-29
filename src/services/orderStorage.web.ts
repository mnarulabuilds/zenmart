import { endpoint } from "./productService";

export function uuid() { return crypto.randomUUID(); }
export async function storage(name:string,next?:string) {
  const key = "zenmart." + name + "." + endpoint;
  if (next === "") sessionStorage.removeItem(key);
  else if (next) sessionStorage.setItem(key,next);
  return sessionStorage.getItem(key);
}
