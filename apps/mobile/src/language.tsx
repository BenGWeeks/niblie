import {
  createContext,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Check, ChevronDown, Languages } from "lucide-react-native";
import * as SecureStore from "expo-secure-store";
import {
  languageInfo,
  languageKey,
  languages,
  translator,
  type Language,
  type LanguageState,
} from "../../web/src/lib/language";

const LanguageContext = createContext<LanguageState | null>(null);
function useLanguageState() {
  const state = useContext(LanguageContext);
  if (!state) throw new Error("Missing language provider");
  return state;
}

function storedLanguage(): Language {
  try {
    return languageInfo(SecureStore.getItem(languageKey)).code;
  } catch {
    return "en";
  }
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState(storedLanguage);
  const [saved, setSaved] = useState(true);
  const value = useMemo(
    () => ({
      language,
      tr: translator(language),
      saved,
      change(next: Language) {
        setLanguage(next);
        try {
          SecureStore.setItem(languageKey, next);
          setSaved(true);
        } catch {
          setSaved(false);
        }
      },
    }),
    [language, saved],
  );
  return (
    <LanguageContext.Provider value={value}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useTranslate() {
  return useLanguageState().tr;
}
export function useLanguage() {
  return useLanguageState().language;
}

export function LanguagePicker({ compact = false }: { compact?: boolean }) {
  const { language, change, tr, saved } = useLanguageState();
  const [expanded, setExpanded] = useState(false);
  const current = languageInfo(language);
  return (
    <View style={compact ? styles.compact : undefined}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        accessibilityLabel={tr("Language") + ", " + current.name}
        onPress={() => setExpanded(!expanded)}
        style={styles.control}
      >
        <Languages size={18} color="#32644f" />
        {!compact && (
          <Text style={styles.label}>{tr("Language on this device")}</Text>
        )}
        <Text style={styles.name}>{current.name}</Text>
        <ChevronDown color="#32644f" size={16} />
      </Pressable>
      {expanded && (
        <View accessibilityRole="radiogroup" style={styles.options}>
          {languages.map(({ code, name, locale }) => (
            <Pressable
              key={code}
              accessibilityRole="radio"
              accessibilityLanguage={locale}
              accessibilityState={{ checked: code === language }}
              onPress={() => {
                change(code);
                setExpanded(false);
              }}
              style={[
                styles.control,
                styles.option,
                code === language && styles.selected,
              ]}
            >
              <Text style={styles.name}>{name}</Text>
              {code === language && <Check size={17} color="#245643" />}
            </Pressable>
          ))}
        </View>
      )}
      {!saved && (
        <Text accessibilityRole="alert" style={styles.warning}>
          {tr("Couldn’t save this language for next time.")}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  compact: { alignSelf: "flex-start", maxWidth: "100%" },
  control: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  label: { flex: 1, color: "#304d40", fontSize: 15, fontWeight: "500" },
  name: { fontSize: 15, fontWeight: "600", color: "#255541", flexShrink: 1 },
  options: {
    backgroundColor: "#fff",
    padding: 4,
    borderColor: "#dbe5d8",
    borderWidth: 1,
    borderRadius: 14,
  },
  option: {
    minWidth: 142,
    paddingHorizontal: 12,
    borderRadius: 10,
    justifyContent: "space-between",
  },
  selected: { backgroundColor: "#e7efdf" },
  warning: { fontSize: 14, color: "#984224" },
});
