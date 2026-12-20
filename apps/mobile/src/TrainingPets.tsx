import { useTranslate } from "./language";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { CheckCircle2, Circle } from "lucide-react-native";
import { AnimalPhoto } from "./AnimalPhoto";
import type { Pet } from "./api";
import { Action, ui } from "./ui";

function PetLabel({ pet, heading }: { pet: Pet; heading?: string }) {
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
      <View style={{ flex: 1 }}>
        {!!heading && (
          <Text style={[ui.link, { fontSize: 13 }]}>{heading}</Text>
        )}
        <Text style={[ui.title, { fontWeight: "700" }]}>{pet.name}</Text>
      </View>
    </>
  );
}
export function SuggestedPets({
  pets,
  retry,
}: {
  pets: Pet[];
  retry?: boolean;
}) {
  const tr = useTranslate();

  return (
    <View style={{ gap: 6 }}>
      {pets.length !== 1 && <Text style={ui.link}>{tr("AI suggests")}</Text>}
      {pets.map((p) => (
        <View key={p.id} style={[ui.row, { flexWrap: "nowrap" }]}>
          <PetLabel
            pet={p}
            heading={
              pets.length === 1
                ? retry
                  ? tr("Another suggestion")
                  : tr("AI suggests")
                : undefined
            }
          />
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
  still = false,
}: {
  pets: Pet[];
  initial: string[];
  busy: boolean;
  onSave: (ids: string[]) => void;
  cancel: () => void;
  still?: boolean;
}) {
  const tr = useTranslate();

  const [selected, setSelected] = useState(initial);
  return (
    <>
      <Text style={ui.title}>
        {still ? tr("Which pet is this?") : tr("Who’s in this moment?")}
      </Text>
      <Text style={ui.muted}>
        {still
          ? tr("Choose the animal shown in the photo only.")
          : tr(
              "Select everyone you see. Clear every choice if there are no animals.",
            )}
      </Text>
      {pets.map((p) => {
        const checked = selected.includes(p.id);
        return (
          <Pressable
            key={p.id}
            accessibilityRole={still ? "radio" : "checkbox"}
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
                still
                  ? [p.id]
                  : ids.includes(p.id)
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
            ? tr("Saving…")
            : still
              ? tr("Save this photo")
              : selected.length
                ? tr("Save labels")
                : tr("Confirm no animals")
        }
        disabled={busy || (still && selected.length !== 1)}
        onPress={() => onSave(selected)}
      />
      <Action title={tr("Cancel")} disabled={busy} onPress={cancel} />
    </>
  );
}
