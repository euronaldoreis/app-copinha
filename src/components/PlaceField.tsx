"use client";

import { useState } from "react";
import { PLACE_MAX, suggestPlaces } from "@/lib/places";
import { Combobox } from "./Combobox";
import { StadiumIcon } from "./icons";

const MAX = 8;

/** Campo do local da edição, com os locais já usados como sugestão. */
export function PlaceField({
  places,
  defaultValue = "",
  onChange,
}: {
  /** Locais já usados, do mais recente para o mais antigo. */
  places: string[];
  defaultValue?: string;
  onChange?: (value: string) => void;
}) {
  const [value, setValue] = useState(defaultValue);
  return (
    <div>
      <span className="label">Local</span>
      <Combobox
        name="place"
        ariaLabel="Local"
        placeholder="Onde vai ser?"
        maxLength={PLACE_MAX}
        value={value}
        onChange={(v) => {
          setValue(v);
          onChange?.(v);
        }}
        items={suggestPlaces(places, value)
          .slice(0, MAX)
          .map((p) => ({
            value: p,
            content: (
              <>
                <StadiumIcon width={18} height={18} className="shrink-0 text-accent" />
                <span className="min-w-0 flex-1 truncate">{p}</span>
              </>
            ),
          }))}
      />
    </div>
  );
}
