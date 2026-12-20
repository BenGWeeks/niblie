import { ServerSetupError } from "./server-url";
import { useTranslate } from "./language";
import { useSubmission } from "./resource";
import { useState } from "react";
import {
  Modal,
  ScrollView,
  Pressable,
  Text,
  TextInput,
  View,
} from "react-native";
import { API_URL, configureServer } from "./api";
import { Action, ui } from "./ui";
import { VersionInfo } from "./VersionInfo";

export function ServerSetup({ onCancel }: { onCancel?: () => void }) {
  const tr = useTranslate();

  const [address, setAddress] = useState(API_URL);
  const { busy, begin, finish } = useSubmission();
  const [error, setError] = useState("");
  async function connect() {
    if (!begin()) return;
    setError("");
    try {
      await configureServer(address);
    } catch (e) {
      setError(
        e instanceof ServerSetupError
          ? tr(e.message)
          : tr("Couldn’t connect. Check your address."),
      );
    } finally {
      finish();
    }
  }
  const form = (
    <View style={ui.card}>
      <Text accessibilityRole="header" style={ui.title}>
        {tr("Your Niblie server")}
      </Text>
      <Text style={ui.muted}>
        {tr(
          "Use the website address from your family invitation. Leave out the part starting with /invite/.",
        )}
      </Text>
      <Text style={ui.link}>{tr("Server address")}</Text>
      <TextInput
        accessibilityLabel={tr("Niblie server address")}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        returnKeyType="go"
        placeholder="https://pets.example.org"
        placeholderTextColor="#596f64"
        editable={!busy}
        value={address}
        onChangeText={(value) => {
          setAddress(value);
          setError("");
        }}
        onSubmitEditing={() => void connect()}
        style={ui.input}
      />
      {!!error && (
        <Text accessibilityRole="alert" style={ui.error}>
          {error}
        </Text>
      )}
      <Action
        primary
        title={busy ? tr("Checking server…") : tr("Connect")}
        disabled={busy || !address.trim()}
        onPress={() => void connect()}
      />
      {onCancel && (
        <Action title={tr("Cancel")} disabled={busy} onPress={onCancel} />
      )}
      <VersionInfo />
    </View>
  );
  if (!onCancel) return form;
  return (
    <Modal
      visible
      transparent
      animationType="fade"
      onRequestClose={() => {
        if (!busy) onCancel();
      }}
    >
      <ScrollView
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        style={{ backgroundColor: "#142d2588" }}
        contentContainerStyle={{
          flexGrow: 1,
          padding: 22,
          justifyContent: "center",
        }}
      >
        {form}
      </ScrollView>
    </Modal>
  );
}

export function ServerSettings() {
  const tr = useTranslate();

  const [open, setOpen] = useState(false);
  function close() {
    setOpen(false);
  }
  return (
    <>
      <Pressable
        accessibilityRole="button"
        style={{ minHeight: 44, justifyContent: "center" }}
        onPress={() => setOpen(true)}
      >
        <Text style={ui.link}>
          {tr("Server ·")} {API_URL.replace(/^https?:\/\//, "")}{" "}
          {tr("· Change")}
        </Text>
      </Pressable>
      {open && <ServerSetup onCancel={close} />}
    </>
  );
}
