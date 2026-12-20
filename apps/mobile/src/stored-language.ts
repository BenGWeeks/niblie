import * as SecureStore from "expo-secure-store";
import {
  languageKey,
  languageInfo,
  type Language,
} from "../../web/src/lib/language";
export function storedLanguage(): Language {
  try {
    return languageInfo(SecureStore.getItem(languageKey)).code;
  } catch {
    return "en";
  }
}
