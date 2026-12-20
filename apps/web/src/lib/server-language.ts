import { cookies } from "next/headers";
import { languageInfo, languageKey, translator } from "./language";

export async function requestLanguage() {
  return languageInfo((await cookies()).get(languageKey)?.value).code;
}

export async function serverTranslator() {
  return translator(await requestLanguage());
}
