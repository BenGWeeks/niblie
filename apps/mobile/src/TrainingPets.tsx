import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { CheckCircle2, Circle } from "lucide-react-native";
import { AnimalPhoto } from "./AnimalPhoto";
import type { Pet } from "./api";
import { Action, ui } from "./ui";

function PetLabel({ pet }: { pet: Pet }) {
  const [failed, setFailed] = useState(false);
  const avatar = { width: 48, height: 48, borderRadius: 24 };
  return (
    <>
      {pet.photoFilename && !failed ? (
        <AnimalPhoto
          compact
          label={pet.name}
          path={"/api/v1/pets/" + pet.id + "/photo"}
          style={avatar}
          onFailure={() => setFailed(true)}
        />
      ) : (
        <View
          style={[
            avatar,
            {
              backgroundColor: "#e4ecde",
              alignItems: "center",
              justifyContent: "center",
            },
          ]}
        >
          <Text style={ui.title}>
            {Array.from(pet.name.trim())[0]?.toUpperCase() || "?"}
          </Text>
        </View>
      )}
      <Text style={[ui.title, { flex: 1, fontWeight: "700" }]}>{pet.name}</Text>
    </>
  );
}
export function SuggestedPets({ pets }: { pets: Pet[] }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={ui.link}>AI suggests</Text>
      {pets.map((p) => (
        <View key={p.id} style={[ui.row, { flexWrap: "nowrap" }]}>
          <PetLabel pet={p} />
        </View>
      ))}
    </View>
  );
}

export function PetChoices({
  pets,
  initial,
  busy,
  onSave,
  cancel,
}: {
  pets: Pet[];
  initial: string[];
  busy: boolean;
  onSave: (ids: string[]) => void;
  cancel: () => void;
}) {
  const [selected, setSelected] = useState(initial);
  return (
    <>
      <Text style={ui.title}>Who’s in this moment?</Text>
      <Text style={ui.muted}>
        Select everyone you see. Clear every choice if there are no animals.
      </Text>
      {pets.map((p) => {
        const checked = selected.includes(p.id);
        return (
          <Pressable
            key={p.id}
            accessibilityRole="checkbox"
            accessibilityLabel={p.name}
            accessibilityState={{ checked, disabled: busy }}
            disabled={busy}
            style={[
              ui.row,
              {
                flexWrap: "nowrap",
                padding: 8,
                borderRadius: 12,
                borderWidth: 2,
                borderColor: checked ? "#346550" : "#dce3d9",
                backgroundColor: checked ? "#eef6e9" : "white",
              },
            ]}
            onPress={() =>
              setSelected((ids) =>
                ids.includes(p.id)
                  ? ids.filter((id) => id !== p.id)
                  : [...ids, p.id],
              )
            }
          >
            <PetLabel pet={p} />
            {checked ? (
              <CheckCircle2 size={24} color="#346550" />
            ) : (
              <Circle size={24} color="#728675" />
            )}
          </Pressable>
        );
      })}
      <Action
        primary
        title={
          busy
            ? "Saving…"
            : selected.length
              ? "Save labels"
              : "Confirm no animals"
        }
        disabled={busy}
        onPress={() => onSave(selected)}
      />
      <Action title="Cancel" disabled={busy} onPress={cancel} />
    </>
  );
}
export function ReviewActions({
  busy,
  confirmable,
  save,
  skip,
}: {
  busy: boolean;
  confirmable: boolean;
  save: (action: "reject" | "confirm") => void;
  skip: () => void;
}) {
  return (
    <View style={{ flexDirection: "row", gap: 8, width: "100%" }}>
      {(
        [
          ["Nope", "Dismiss this suggestion", "#a53632", () => save("reject")],
          ["Skip", "Skip this suggestion", "#e4ecde", skip],
          ["Yep", "Confirm these animals", "#346550", () => save("confirm")],
        ] as const
      ).map(([title, label, backgroundColor, onPress]) => {
        const disabled = busy || (title === "Yep" && !confirmable);
        return (
          <Pressable
            key={title}
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityState={{ disabled }}
            disabled={disabled}
            onPress={onPress}
            style={({ pressed }) => [
              ui.action,
              {
                flex: 1,
                minHeight: 50,
                paddingHorizontal: 4,
                backgroundColor,
                opacity: disabled ? 0.5 : pressed ? 0.75 : 1,
              },
            ]}
          >
            <Text
              style={[
                ui.actionText,
                { fontSize: 17, color: title === "Skip" ? "#224839" : "white" },
              ]}
            >
              {title}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
