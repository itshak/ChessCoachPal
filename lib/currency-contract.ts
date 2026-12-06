import exponents from "./currency-exponents.json";

/** Pinned supported ISO-style minor-unit contract, version 1.
 * Never infer a currency's denomination from locale display defaults. */
export function currencyExponent(currency:string):0|2|3|null{
 if(!Object.hasOwn(exponents,currency))return null;
 return exponents[currency as keyof typeof exponents] as 0|2|3;
}
export const isSupportedCurrency=(value:unknown):value is string=>
 typeof value==="string"&&currencyExponent(value)!==null;
